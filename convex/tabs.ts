// Tabs: tearing one, counting the tears, saying one is wrong, and cutting its audio.
import { TableAggregate } from "@convex-dev/aggregate";
import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { defineEvent, sendEvent } from "@convex-dev/workflow";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { flyer } from "./flyers";
import { internalMutation, internalQuery, mutation } from "./functions";
import { tornCounts } from "./views";

// Tears, kept sorted by flyer and then tab inside each meeting. One structure answers "how many tore
// this tab", "this flyer" and "this pole" in a few reads each, however many tears there are.
export const torn = new TableAggregate<{
  Namespace: Id<"meetings">;
  Key: [Id<"flyers">, Id<"tabs">];
  DataModel: DataModel;
  TableName: "tears";
}>(components.tornTabs, {
  namespace: (tear) => tear.meetingId,
  sortKey: (tear) => [tear.flyerId, tear.tabId],
});

// Everything a visitor can write is open to anyone with no sign-in, so each has a limit per visitor.
export const limits = new RateLimiter(components.rateLimiter, {
  tear: { kind: "token bucket", rate: 40, period: MINUTE, capacity: 20 },
  flag: { kind: "token bucket", rate: 6, period: HOUR, capacity: 3 },
  ask: { kind: "token bucket", rate: 4, period: HOUR, capacity: 2 },
});

/** A visitor's browser makes up its own id. It is only ever used to count them once. */
export const visitor = v.string();
const isVisitor = (id: string) => /^[A-Za-z0-9_-]{8,64}$/.test(id);

/** Tear a tab. A visitor is counted once per tab, and a blank tab cannot be torn. */
export const tear = mutation({
  args: { tabId: v.id("tabs"), visitor },
  returns: v.boolean(),
  handler: async (ctx, { tabId, visitor }) => {
    if (!isVisitor(visitor)) return false;
    const tab = await ctx.db.get("tabs", tabId);
    if (!tab || tab.vote === null) return false;
    const before = await ctx.db
      .query("tears")
      .withIndex("by_visitor_tab", (q) => q.eq("visitor", visitor).eq("tabId", tabId))
      .unique();
    if (before) return false;
    // Over the limit, the tab still tears on their screen. It is just not counted.
    const { ok } = await limits.limit(ctx, "tear", { key: visitor });
    if (!ok) return false;
    const tearId = await ctx.db.insert("tears", { tabId, flyerId: tab.flyerId, meetingId: tab.meetingId, visitor });
    const row = await ctx.db.get("tears", tearId);
    if (row) await torn.insert(ctx, row);
    return true;
  },
});

/** Live counts of tabs torn from one pole: in all, per flyer and per tab. */
export const counts = query({
  args: { key: v.string() },
  returns: tornCounts,
  handler: async (ctx, { key }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!meeting) return { total: 0, flyers: {}, tabs: {} };
    const namespace = meeting._id;
    const tabs = await ctx.db
      .query("tabs")
      .withIndex("by_meeting", (q) => q.eq("meetingId", namespace))
      .take(600);
    const flyerIds = [...new Set(tabs.map((tab) => tab.flyerId))];
    const [total, perFlyer, perTab] = await Promise.all([
      torn.count(ctx, { namespace }),
      torn.countBatch(
        ctx,
        flyerIds.map((flyerId) => ({ namespace, bounds: { prefix: [flyerId] as [Id<"flyers">] } })),
      ),
      torn.countBatch(
        ctx,
        tabs.map((tab) => ({ namespace, bounds: { prefix: [tab.flyerId, tab._id] as [Id<"flyers">, Id<"tabs">] } })),
      ),
    ]);
    const some = <T extends string>(ids: T[], numbers: number[]) =>
      Object.fromEntries(ids.map((id, i) => [id, numbers[i]] as const).filter(([, n]) => n > 0));
    return {
      total,
      flyers: some(flyerIds, perFlyer),
      tabs: some(
        tabs.map((tab) => tab._id),
        perTab,
      ),
    };
  },
});

/** A reader says a flyer, or one tab on it, is wrong. The flyer is marked and its checks run again. */
export const flag = mutation({
  args: {
    flyerId: v.id("flyers"),
    tabId: v.optional(v.id("tabs")),
    visitor,
    about: v.union(v.literal("vote"), v.literal("voice"), v.literal("words"), v.literal("headline"), v.literal("other")),
    note: v.string(),
  },
  returns: v.object({ ok: v.boolean(), why: v.union(v.string(), v.null()) }),
  handler: async (ctx, { flyerId, tabId, visitor, about, note }) => {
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
    for (const { tabId, ...clip } of clips) {
      const tab = await ctx.db.get("tabs", tabId);
      if (!tab) continue;
      if (tab.clip) await ctx.storage.delete(tab.clip.storageId);
      await ctx.db.patch("tabs", tabId, { clip });
      meetingId = tab.meetingId;
    }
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
