// Tabs: saying one is wrong, and cutting its audio from the recording.
import { defineEvent, sendEvent } from "@convex-dev/workflow";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { isVisitor, limits, visitor } from "./counts";
import { flyer } from "./flyers";
import { internalMutation, internalQuery, mutation } from "./functions";

/** A reader says a flyer, or one tab on it, is wrong. The flyer is marked and its checks run again. */
export const flag = mutation({
  // The ids arrive from a page, so they are checked rather than trusted.
  args: {
    flyerId: v.string(),
    tabId: v.optional(v.string()),
    visitor,
    about: v.union(v.literal("vote"), v.literal("voice"), v.literal("words"), v.literal("headline"), v.literal("other")),
    note: v.string(),
  },
  returns: v.object({ ok: v.boolean(), why: v.union(v.string(), v.null()) }),
  handler: async (ctx, { flyerId: givenFlyer, tabId: givenTab, visitor, about, note }) => {
    const flyerId = ctx.db.normalizeId("flyers", givenFlyer);
    const tabId = givenTab ? (ctx.db.normalizeId("tabs", givenTab) ?? undefined) : undefined;
    if (!flyerId || !(await ctx.db.get("flyers", flyerId))) return { ok: false, why: "That flyer is no longer on the pole." };
    if (!isVisitor(visitor)) return { ok: false, why: "That did not come from a browser." };
    const { ok } = await limits.limit(ctx, "flag", { key: visitor });
    if (!ok) return { ok: false, why: "That is a lot of flags in an hour. Try again later." };
    const correctionId = await ctx.db.insert("corrections", {
      flyerId,
      tabId,
      visitor,
      about,
      note: note.trim().slice(0, 1000),
      status: "open",
    });
    // The rules decide what a flag does. A flyer that is already flagged simply gains another note.
    const step = await flyer.trySend(ctx, flyerId, { type: "FLAG" });
    if (step.status === "done") await ctx.scheduler.runAfter(0, internal.tabs.recheck, { flyerId });
    await ctx.scheduler.runAfter(0, internal.corrections.file, { correctionId });
    return { ok: true, why: null };
  },
});

/** Runs a flagged flyer's checks again. The rules take it down if one now fails. */
export const recheck = internalMutation({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }) => {
    return await flyer.trySend(ctx, flyerId, { type: "RECHECK" });
  },
});

/** Records where a reader's note was filed. */
export const noteFiled = internalMutation({
  args: { correctionId: v.id("corrections"), sentryId: v.string() },
  handler: async (ctx, { correctionId, sentryId }) => {
    await ctx.db.patch("corrections", correctionId, { sentryId });
    return null;
  },
});

/** A reader's note with what it is about, for filing. */
export const correction = internalQuery({
  args: { correctionId: v.id("corrections") },
  handler: async (ctx, { correctionId }) => {
    const note = await ctx.db.get("corrections", correctionId);
    if (!note) return null;
    const row = await ctx.db.get("flyers", note.flyerId);
    const meeting = row ? await ctx.db.get("meetings", row.meetingId) : null;
    return { note, headline: row?.headline ?? "", meetingKey: meeting?.key ?? "" };
  },
});

// ---- Audio ----

/** Sent to a meeting's run when the last tab's audio has been cut, so it can go on and post. */
export const clipsCut = defineEvent({ name: "clipsCut", validator: v.object({ clips: v.number() }) });

const LEAD_IN_MS = 150;
const LEAD_OUT_MS = 280;
const GAP_MS = 420;

/**
 * Which stretches of the recording make up a tab's audio: the member's remark when there is one, a
 * short silence, then the roll-call moment. Also where the remark and the answer fall inside the clip.
 */
export function clipPlan(tab: Pick<Doc<"tabs">, "answer" | "remark">) {
  if (!tab.answer) return null;
  const parts: { startMs: number; endMs: number }[] = [];
  let remarkOffsetMs: number | null = null;
  let cursor = 0;
  // A remark that runs into the roll call is already part of the answer's stretch.
  if (tab.remark && tab.remark.endMs < tab.answer.startMs - 500) {
    const startMs = Math.max(0, tab.remark.startMs - LEAD_IN_MS);
    const endMs = tab.remark.endMs + LEAD_OUT_MS;
    parts.push({ startMs, endMs });
    remarkOffsetMs = tab.remark.startMs - startMs;
    cursor = endMs - startMs + GAP_MS;
  }
  const startMs = Math.max(0, tab.answer.startMs - LEAD_IN_MS);
  parts.push({ startMs, endMs: tab.answer.endMs + LEAD_OUT_MS });
  return { parts, gapMs: GAP_MS, remarkOffsetMs, answerOffsetMs: cursor + (tab.answer.atMs - startMs) };
}

/** What the cutting room still has to cut for a meeting. */
export const clipsToCut = internalQuery({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!meeting) return [];
    const tabs = await ctx.db
      .query("tabs")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(600);
    return tabs.flatMap((tab) => {
      const plan = tab.vote !== null && tab.clip === null ? clipPlan(tab) : null;
      return plan ? [{ tabId: tab._id, ...plan }] : [];
    });
  },
});

/**
 * What to cut for one flyer when the recording is in file storage: the pieces of the recording, and
 * for each tab still without a clip, the stretches to copy and the moments a page will look for.
 */
export const clipOrders = internalQuery({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }) => {
    const row = await ctx.db.get("flyers", flyerId);
    const meeting = row ? await ctx.db.get("meetings", row.meetingId) : null;
    // A flyer that failed a check is not going up, so nothing is cut for it.
    if (!row || !meeting || row.state.kind !== "checked") return { pieces: [], orders: [] };
    const audio = await ctx.db
      .query("audioChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meeting.key))
      .take(200);
    const tabs = await ctx.db
      .query("tabs")
      .withIndex("by_flyer", (q) => q.eq("flyerId", flyerId))
      .take(100);
    return {
      pieces: audio.map(({ index, offsetMs, storageId }) => ({ index, offsetMs, storageId })),
      orders: tabs.flatMap((tab) => {
        const plan = tab.vote !== null && tab.clip === null ? clipPlan(tab) : null;
        if (!plan || !tab.answer) return [];
        return [{ tabId: tab._id, parts: plan.parts, remarkAtMs: plan.remarkOffsetMs === null ? null : (tab.remark?.startMs ?? null), answerAtMs: tab.answer.atMs }];
      }),
    };
  },
});

/** One-time addresses the cutting room uploads clips to, one per clip. */
export const clipUploadUrls = internalMutation({
  args: { count: v.number() },
  handler: async (ctx, { count }) => {
    const urls: string[] = [];
    for (let i = 0; i < Math.min(count, 100); i++) urls.push(await ctx.storage.generateUploadUrl());
    return urls;
  },
});

/** Attaches cut clips to their tabs. When no tab of the meeting is still waiting, its run is told to go on. */
export const attachClips = internalMutation({
  args: {
    clips: v.array(
      v.object({
        tabId: v.id("tabs"),
        storageId: v.id("_storage"),
        ms: v.number(),
        answerOffsetMs: v.number(),
        remarkOffsetMs: v.union(v.number(), v.null()),
      }),
    ),
  },
  handler: async (ctx, { clips }) => {
    let meetingId: Id<"meetings"> | null = null;
    const flyerIds = new Set<Id<"flyers">>();
    for (const { tabId, ...clip } of clips) {
      const tab = await ctx.db.get("tabs", tabId);
      if (!tab) continue;
      if (tab.clip) await ctx.storage.delete(tab.clip.storageId);
      await ctx.db.patch("tabs", tabId, { clip });
      meetingId = tab.meetingId;
      flyerIds.add(tab.flyerId);
    }
    // A flyer goes up the moment its last clip arrives. The rules refuse it until then.
    for (const flyerId of flyerIds) await flyer.trySend(ctx, flyerId, { type: "POST" });
    if (!meetingId) return { left: 0 };
    const namespace = meetingId;
    const tabs = await ctx.db
      .query("tabs")
      .withIndex("by_meeting", (q) => q.eq("meetingId", namespace))
      .take(600);
    const left = tabs.filter((tab) => tab.vote !== null && tab.clip === null && clipPlan(tab) !== null).length;
    const meeting = await ctx.db.get("meetings", meetingId);
    if (left === 0 && meeting?.workflowId && meeting.status === "cutting") {
      await sendEvent(ctx, components.workflow, { ...clipsCut, workflowId: meeting.workflowId, value: { clips: tabs.length } });
    }
    return { left };
  },
});
