// Tabs: saying one is wrong, cutting its audio from the recording, and keeping what a second speech
// model made of its words.
import type { AppCtx } from "@convex-dev/state-machines";
import { defineEvent, sendEvent } from "@convex-dev/workflow";
import type { GenericDatabaseReader } from "convex/server";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { isVisitor, limits, visitor } from "./counts";
import { flyer } from "./flyers";
import { internalMutation, internalQuery, mutation } from "./functions";
import { differs, matters, secondHearing } from "./quotes";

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

// ---- A second hearing of the words ----
//
// The words printed on a tab are one speech model's hearing. A second model hears the same seconds
// (assemblyai.ts: listenAgainToQuotes), code compares the two (quotes.ts), and what it finds is kept on
// the tab's remark. Nothing here changes the printed words or takes a flyer down.

/** What the second hearing is called in a meeting's public log (the `runs` table). */
export const HEARING_AGAIN = "hearing again";

/** A tab that prints a member's words: it has a vote, the words, and a clip that plays them. */
type Quoted = Doc<"tabs"> & { remark: NonNullable<Doc<"tabs">["remark"]>; clip: NonNullable<Doc<"tabs">["clip"]> & { remarkOffsetMs: number } };

/** The tabs of a meeting that print a member's words, on flyers that are up. */
async function quotesOf(db: GenericDatabaseReader<DataModel>, meetingId: Id<"meetings">): Promise<Quoted[]> {
  const flyers = await db
    .query("flyers")
    .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
    .take(120);
  const quoted: Quoted[] = [];
  for (const row of flyers) {
    if (row.state.kind !== "posted" && row.state.kind !== "flagged") continue;
    const tabs = await db
      .query("tabs")
      .withIndex("by_flyer", (q) => q.eq("flyerId", row._id))
      .take(100);
    for (const tab of tabs) {
      // The same test a page makes before it prints the words (poles.ts).
      if (tab.vote !== null && tab.remark && tab.clip && tab.clip.remarkOffsetMs !== null) quoted.push(tab as Quoted);
    }
  }
  return quoted;
}

/**
 * The quotes of one meeting that no second speech model has heard yet. For each: its clip, where the
 * words start and end inside the clip, how far into the clip to send, and the printed words. A meeting
 * that is still going up has none: its own run hears them once it is posted.
 */
export const quotesToHear = internalQuery({
  args: { meetingKey: v.string() },
  handler: async (ctx, { meetingKey }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", meetingKey))
      .unique();
    if (!meeting || meeting.status !== "posted") return { trace: undefined, quotes: [] };
    const quoted = await quotesOf(ctx.db, meeting._id);
    return {
      trace: meeting.trace,
      quotes: quoted
        .filter((tab) => tab.remark.heardAgain === undefined)
        .map((tab) => {
          const fromMs = tab.clip.remarkOffsetMs;
          const toMs = fromMs + tab.remark.endMs - tab.remark.startMs;
          return {
            tabId: tab._id,
            storageId: tab.clip.storageId,
            // Which words these are, so a hearing is never kept against words written since.
            of: { startMs: tab.remark.startMs, endMs: tab.remark.endMs },
            fromMs,
            toMs,
            // The clip goes on to the roll call. The words end here, with the same tail they were cut with.
            untilMs: toMs + LEAD_OUT_MS,
            words: tab.remark.words.map((word) => word.w),
          };
        }),
    };
  },
});

/**
 * Keeps what a second speech model wrote for some quotes of one meeting. Code compares it with the
 * printed words here, in the same transaction as the words it is compared with, and stores where they
 * differ, each with whether a tab marks it. A tab that already has a second hearing keeps it, so this
 * is safe to run again. Then the meeting's public log says how many quotes were heard again and in
 * how many a word of substance differs.
 */
export const keepSecondHearings = internalMutation({
  args: {
    meetingKey: v.string(),
    heard: v.array(
      v.object({
        tabId: v.id("tabs"),
        of: v.object({ startMs: v.number(), endMs: v.number() }),
        model: v.string(),
        // What the model wrote each time it listened: once, or twice when the first time differed.
        listens: v.array(v.string()),
      }),
    ),
    // How long the listening took.
    ms: v.number(),
  },
  handler: async (ctx, { meetingKey, heard, ms }): Promise<{ kept: number; differ: number; marked: number; said: string | null }> => {
    let kept = 0;
    // How many differ at all, and in how many of those a tab has something to mark.
    let differ = 0;
    let marked = 0;
    for (const { tabId, of, model, listens } of heard) {
      const tab = await ctx.db.get("tabs", tabId);
      const remark = tab?.remark;
      if (!remark || remark.heardAgain || remark.startMs !== of.startMs || remark.endMs !== of.endMs || listens.length === 0) continue;
      const compared = secondHearing(remark.words.map((word) => word.w), listens);
      await ctx.db.patch("tabs", tabId, { remark: { ...remark, heardAgain: { model, listens, ...compared } } });
      kept++;
      if (differs(compared)) differ++;
      if (matters(compared)) marked++;
    }
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", meetingKey))
      .unique();
    const said = meeting?.status === "posted" ? await logSecondHearings(ctx, meeting._id, ms) : null;
    return { kept, differ, marked, said };
  },
});

/**
 * Says in a meeting's public log how many of its quotes a second model has heard, and in how many of
 * those it heard a different word of substance, which is what a tab marks: "8 quotes, 1 with a
 * different word", or "5 of 8 quotes, 0 with a different word" while some still wait. One line for the
 * run that put the meeting up, counted afresh each time. Returns the line.
 */
async function logSecondHearings({ db }: Pick<AppCtx<DataModel>, "db">, meetingId: Id<"meetings">, ms: number): Promise<string | null> {
  const quoted = await quotesOf(db, meetingId);
  const heard = quoted.filter((tab) => tab.remark.heardAgain);
  // The steps of the run that put this meeting up: every row since it last began to listen.
  const latest = await db
    .query("runs")
    .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
    .order("desc")
    .take(12);
  const line = latest.slice(0, latest.findIndex((run) => run.step === "listening") + 1).find((run) => run.step === HEARING_AGAIN);
  if (heard.length === 0) {
    // No quote has a second hearing (any more), so the log does not speak of one.
    if (line) await db.delete("runs", line._id);
    return null;
  }
  const marked = heard.filter((tab) => matters(tab.remark.heardAgain!)).length;
  const quotes = `${quoted.length} quote${quoted.length === 1 ? "" : "s"}`;
  const detail = `${heard.length === quoted.length ? quotes : `${heard.length} of ${quotes}`}, ${marked} with a different word`;
  if (line) await db.patch("runs", line._id, { detail, ms: (line.ms ?? 0) + ms });
  else await db.insert("runs", { meetingId, step: HEARING_AGAIN, status: "done", startedAt: Date.now(), ms, detail });
  return detail;
}

/**
 * Compares again what a second model already wrote for a meeting's quotes, without asking it for
 * anything: for when the rules in quotes.ts change. What the model wrote is kept on each tab, so the
 * comparison can be made afresh at no cost. A hearing kept before marks were weighed gets them here:
 * until then every difference kept on it counts as marked. Returns how many quotes were compared, how
 * many are kept differently from before, and of the quotes compared how many now differ at all and
 * how many have something a tab marks. The meeting's public log is brought in step.
 */
export const compareAgain = internalMutation({
  args: { meetingKey: v.string() },
  handler: async (ctx, { meetingKey }): Promise<{ compared: number; changed: number; differ: number; marked: number; said: string | null }> => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", meetingKey))
      .unique();
    if (!meeting || meeting.status !== "posted") return { compared: 0, changed: 0, differ: 0, marked: 0, said: null };
    let compared = 0;
    let changed = 0;
    let differ = 0;
    let marked = 0;
    for (const tab of await quotesOf(ctx.db, meeting._id)) {
      const second = tab.remark.heardAgain;
      if (!second) continue;
      compared++;
      const now = secondHearing(tab.remark.words.map((word) => word.w), second.listens);
      if (differs(now)) differ++;
      if (matters(now)) marked++;
      const asBefore =
        now.apart === second.apart &&
        now.differences.length === second.differences.length &&
        now.differences.every((one, i) => {
          const before = second.differences[i];
          // A difference kept before marks were weighed has none, and is never as before.
          return one.at === before.at && one.words === before.words && one.heard === before.heard && one.marked === before.marked;
        });
      if (asBefore) continue;
      await ctx.db.patch("tabs", tab._id, { remark: { ...tab.remark, heardAgain: { ...second, ...now } } });
      changed++;
    }
    return { compared, changed, differ, marked, said: await logSecondHearings(ctx, meeting._id, 0) };
  },
});

/**
 * Forgets the second hearing of a meeting's quotes, so that listenAgainToQuotes hears them afresh:
 * for when a listener turns out to have been the wrong one to ask. Give a tab's id to forget only
 * that one. The printed words are not touched. Returns how many were forgotten.
 */
export const forgetSecondHearings = internalMutation({
  args: { meetingKey: v.string(), tabId: v.optional(v.id("tabs")) },
  handler: async (ctx, { meetingKey, tabId }): Promise<{ forgotten: number; said: string | null }> => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", meetingKey))
      .unique();
    if (!meeting || meeting.status !== "posted") return { forgotten: 0, said: null };
    let forgotten = 0;
    for (const tab of await quotesOf(ctx.db, meeting._id)) {
      if (!tab.remark.heardAgain || (tabId !== undefined && tab._id !== tabId)) continue;
      const { heardAgain: _forgotten, ...remark } = tab.remark;
      await ctx.db.patch("tabs", tab._id, { remark });
      forgotten++;
    }
    return { forgotten, said: await logSecondHearings(ctx, meeting._id, 0) };
  },
});

/**
 * Where the second hearing stands, for whoever runs it by hand: for each meeting that is up and prints
 * anybody's words, how many quotes there are, how many a second model has heard, how many still wait,
 * how many differ at all and how many of those have something a tab marks, and each place where the
 * second model wrote something else, marked or not. Give a meeting's key to look at one meeting.
 * Without one it looks at the forty newest meetings that are up, which is every meeting there is today.
 */
export const secondHearings = internalQuery({
  args: { meetingKey: v.optional(v.string()) },
  handler: async (ctx, { meetingKey }) => {
    const meetings = meetingKey
      ? await ctx.db
          .query("meetings")
          .withIndex("by_key", (q) => q.eq("key", meetingKey))
          .take(1)
      : await ctx.db
          .query("meetings")
          .withIndex("by_status_date", (q) => q.eq("status", "posted"))
          .order("desc")
          .take(40);
    type Found = { tab: Id<"tabs">; member: string; model: string; apart: boolean; differences: { printed: string; heard: string; marked: boolean }[]; printed: string; wrote: string[] };
    const rows: { meeting: string; quotes: number; heardAgain: number; waiting: number; differ: number; marked: number; found: Found[] }[] = [];
    for (const meeting of meetings) {
      const quoted = meeting.status === "posted" ? await quotesOf(ctx.db, meeting._id) : [];
      if (quoted.length === 0) continue;
      const found: Found[] = [];
      for (const tab of quoted) {
        const second = tab.remark.heardAgain;
        if (!second || !differs(second)) continue;
        const member = await ctx.db.get("members", tab.memberId);
        found.push({
          tab: tab._id,
          member: member?.lastName ?? "",
          model: second.model,
          apart: second.apart,
          differences: second.differences.map(({ at, words, heard, marked }) => ({
            printed: tab.remark.words
              .slice(at, at + words)
              .map((word) => word.w)
              .join(" "),
            heard,
            // Whether the tab marks it. One kept before marks were weighed is marked until compareAgain has been run.
            marked: marked !== false,
          })),
          // Both hearings in full, to read side by side: the printed words, and what the second model wrote each time.
          printed: tab.remark.text,
          wrote: second.listens,
        });
      }
      const heardAgain = quoted.filter((tab) => tab.remark.heardAgain).length;
      const marked = quoted.filter((tab) => tab.remark.heardAgain && matters(tab.remark.heardAgain)).length;
      rows.push({ meeting: meeting.key, quotes: quoted.length, heardAgain, waiting: quoted.length - heardAgain, differ: found.length, marked, found });
    }
    const sum = (count: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + count(row), 0);
    return {
      quotes: sum((row) => row.quotes),
      heardAgain: sum((row) => row.heardAgain),
      waiting: sum((row) => row.waiting),
      // Quotes with any difference at all, and those of them with something a tab marks.
      differ: sum((row) => row.differ),
      marked: sum((row) => row.marked),
      meetings: rows,
    };
  },
});
