// The bill poster: the durable run that takes one meeting from a recording to flyers on its city's pole.
//
// It is a workflow, so it survives restarts, retries what fails, and can wait for days. It listens,
// reads, writes, checks, waits for the audio to be cut, and posts. Plain code reads the votes; a
// model only writes headlines and picks out quotes; the rules in flyers.ts decide what goes up.
import type { AppCtx } from "@convex-dev/state-machines";
import { getStatus, listSteps, start, vWorkflowId, WorkflowManager, type WorkflowId } from "@convex-dev/workflow";
import { vResultValidator } from "@convex-dev/workpool";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { findQuote, motionBehind, numbersAreSourced, quoteIsPlayable, saysNothingAboutVotes, tally, voteWasTo, type Vote } from "./checks";
import { flyer } from "./flyers";
import { internalMutation, internalQuery } from "./functions";
import { disputeInWords, heardAgain, secondOpinions, withUnsure, type Dispute, type SecondListen } from "./hearing";
import { findTurns, readMeeting, toExport, type Decision, type MemberVote, type Reading, type Word } from "./reader";
import { everyMember, seatedAt } from "./seated";
import { torn } from "./counts";
import { clipPlan, clipsCut } from "./tabs";
import { bump } from "./totals";
import type { Paper } from "./views";
import { loadWords } from "./words";

export const workflow = new WorkflowManager(components.workflow, { workpoolOptions: { maxParallelism: 8 } });

export const post = workflow
  .define({
    args: { meetingId: v.id("meetings") },
    returns: v.object({ posted: v.number(), held: v.number() }),
  })
  .handler(async (step, { meetingId }): Promise<{ posted: number; held: number }> => {
    const steps = internal.billposter;
    // 1. Listen. Each ten minutes of audio is transcribed with the moment every word is spoken.
    const unheard = await step.runMutation(steps.stage, { meetingId, status: "listening" });
    await Promise.all(unheard.map((chunk) => step.runAction(internal.assemblyai.transcribeChunk, chunk, { retry: true })));
    // 2. Read. Plain code finds every roll call and ties it to the agenda. Two more speech models hear
    //    each roll call again, and an answer they hear differently is not taken as heard (hearing.ts).
    //    No model is asked how anyone voted.
    await step.runMutation(steps.stage, { meetingId, status: "reading" });
    const flyerIds = await step.runAction(steps.read, { meetingId });
    // 3. Write. A model writes each headline and picks out each member's own words.
    await step.runMutation(steps.stage, { meetingId, status: "writing" });
    await Promise.all(flyerIds.map((flyerId) => step.runAction(internal.extract.write, { flyerId }, { retry: true })));
    // 4. Check. The rules decide which flyers may go up.
    await Promise.all(flyerIds.map((flyerId) => step.runMutation(steps.check, { flyerId })));
    const { toCut, inStorage } = await step.runMutation(steps.awaitAudio, { meetingId });
    // 5. Cut. Each tab's clip is copied out of the stored recording, frame by frame (cutter.ts). Each
    //    flyer goes up as its last clip arrives. A recording that is not in storage is cut by a person
    //    with the recording, and the run waits for that, for as long as it takes.
    if (toCut > 0 && inStorage) {
      await Promise.all(flyerIds.map((flyerId) => step.runAction(internal.cutter.cutFlyer, { flyerId }, { retry: true })));
    } else if (toCut > 0) {
      await step.awaitEvent(clipsCut);
    }
    // 6. Post. Posting also sets a second speech model to hear each quote on the flyers that went up
    //    (assemblyai.ts: listenAgainToQuotes). That is scheduled, not a step here: a listener that
    //    cannot be reached must never fail a run whose flyers are already up.
    return await step.runMutation(steps.staple, { meetingId });
  });

/** Starts the run for a meeting whose recording has been brought in. */
export const begin = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }): Promise<WorkflowId> => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!meeting) throw new Error(`No meeting ${key}. Save it first.`);
    const workflowId: WorkflowId = await start(
      ctx,
      internal.billposter.post,
      { meetingId: meeting._id },
      { onComplete: internal.billposter.finished, context: { meetingId: meeting._id } },
    );
    // One trace id for the whole run, so every step lands in the same Sentry trace.
    const hex = (length: number) => Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    await ctx.db.patch("meetings", meeting._id, { workflowId, trace: `${hex(32)}-${hex(16)}-1` });
    return workflowId;
  },
});

/** Called once when a run ends, however it ends. A run that failed leaves the meeting marked so, with the reason in its log. */
export const finished = internalMutation({
  args: { workflowId: vWorkflowId, result: vResultValidator, context: v.object({ meetingId: v.id("meetings") }) },
  handler: async (ctx, { result, context: { meetingId } }) => {
    if (result.kind === "success") return null;
    const last = await ctx.db
      .query("runs")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
      .order("desc")
      .first();
    const why = result.kind === "failed" ? result.error.slice(0, 400) : "The run was stopped.";
    if (last?.status === "running") await ctx.db.patch("runs", last._id, { status: "failed", ms: Date.now() - last.startedAt, detail: why });
    await ctx.db.patch("meetings", meetingId, { status: "failed" });
    return null;
  },
});

/** Moves a meeting to its next stage and keeps the public log of the run. Returns the audio still to be heard. */
export const stage = internalMutation({
  args: {
    meetingId: v.id("meetings"),
    status: v.union(v.literal("listening"), v.literal("reading"), v.literal("writing"), v.literal("cutting"), v.literal("posted")),
  },
  handler: async (ctx, { meetingId, status }): Promise<Unheard[]> => {
    const meeting = await ctx.db.get("meetings", meetingId);
    if (!meeting) throw new Error("The meeting is gone.");
    const runId = await logStage(ctx, meetingId, status);
    await ctx.db.patch("meetings", meetingId, { status });
    if (status !== "listening") return [];
    const audio = await ctx.db
      .query("audioChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meeting.key))
      .take(200);
    const unheard = audio
      .filter((chunk) => !chunk.heard)
      .map(({ meetingKey, index, offsetMs, storageId, format }) => ({ meetingKey, index, offsetMs, storageId, format }));
    await ctx.db.patch("runs", runId, { detail: String(unheard.length) });
    return unheard;
  },
});

type Stage = "listening" | "reading" | "writing" | "cutting" | "posted";
/** Ten minutes of audio that has not been transcribed yet. */
type Unheard = { meetingKey: string; index: number; offsetMs: number; storageId: Id<"_storage">; format: string };

/** Closes the step that was running and opens the next one, with how long the last one took. */
async function logStage(ctx: Pick<AppCtx<DataModel>, "db">, meetingId: Id<"meetings">, next: Stage) {
  const now = Date.now();
  const last = await ctx.db
    .query("runs")
    .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
    .order("desc")
    .first();
  if (last?.status === "running") await ctx.db.patch("runs", last._id, { status: "done", ms: now - last.startedAt });
  return await ctx.db.insert("runs", { meetingId, step: next, status: next === "posted" ? "done" : "running", startedAt: now, ms: next === "posted" ? 0 : undefined });
}

/** Everything the reader needs, and nothing about what happened: the words, the roster, the public agenda. */
export const material = internalQuery({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, { meetingId }) => {
    const meeting = await ctx.db.get("meetings", meetingId);
    if (!meeting) throw new Error("The meeting is gone.");
    // The reader is handed the members seated on the meeting's own day.
    const members = await seatedAt(ctx.db, meeting);
    const lines = await ctx.db
      .query("agendaLines")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
      .take(500);
    // A meeting runs to tens of thousands of words, and a Convex array holds 8,192 values at most, so
    // the words travel in runs of four thousand.
    const words = await loadWords(ctx.db, meeting.key);
    const runs: (typeof words)[] = [];
    for (let at = 0; at < words.length; at += 4000) runs.push(words.slice(at, at + 4000));
    const audio = await ctx.db
      .query("audioChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meeting.key))
      .take(200);
    return {
      key: meeting.key,
      // True when the recording is stored in pieces that can be cut, so roll calls can be heard again.
      inStorage: audio.length > 0 && audio.every((piece) => piece.standsAlone),
      runs,
      roster: members.map((member) => ({ id: member.slug, name: member.name, lastName: member.lastName })),
      agenda: lines.map(({ lineId, order, agendaNumber, fileNumber, title, matterType }) => ({
        id: lineId,
        order,
        agendaNumber,
        fileNumber,
        title,
        matterType,
      })),
    };
  },
});

/** Reads the meeting: finds the roll calls, ties them to the agenda, and drafts a flyer for each decision. */
export const read = internalAction({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, { meetingId }): Promise<Id<"flyers">[]> => {
    const started = Date.now();
    const { key, inStorage, runs, roster, agenda } = await ctx.runQuery(internal.billposter.material, { meetingId });
    let words: Word[] = runs.flat();
    let reading = readMeeting(words, roster, agenda);
    // A second opinion: two other speech models listen to every roll call, and an answer one of them
    // heard differently is no longer taken as heard (hearing.ts). A dispute has to be repeatable, so
    // the roll calls with one are heard once more. The meeting is then read again, and the clerk's
    // announced count has to settle each disputed answer, or its tab is left blank.
    let disputes: Dispute[] = [];
    const votes = reading.rollCalls.filter((rollCall) => rollCall.kind === "vote");
    if (inStorage && votes.length > 0) {
      const listenTo = async (rollCalls: typeof votes): Promise<SecondListen[]> =>
        await ctx.runAction(internal.assemblyai.listenAgainTo, {
          meetingKey: key,
          stretches: rollCalls.map((rollCall) => ({ startMs: Math.max(0, rollCall.span.startMs - 2000), endMs: rollCall.span.endMs + 2000 })),
        });
      const first = secondOpinions(words, roster, reading.rollCalls, await listenTo(votes));
      if (first.length > 0) {
        const disputed = votes.filter((rollCall) => first.some((dispute) => dispute.rollCallAtMs === rollCall.span.startMs));
        disputes = heardAgain(first, secondOpinions(words, roster, reading.rollCalls, await listenTo(disputed)));
      }
      if (disputes.length > 0) {
        words = withUnsure(words, reading.rollCalls, disputes);
        reading = readMeeting(words, roster, agenda);
      }
    }
    // Who held the floor before each vote, worked out by code from the chair's words. A turn is kept
    // only when the words confirm whose it was: the member opened by answering the chair, or the chair
    // closed it by thanking the member by name. A quote can only ever come from one of these.
    const turns = reading.decisions.map((decision) =>
      findTurns(words, roster, decision.floor)
        .filter((turn) => turn.acknowledged || turn.closedByChair)
        .map((turn) => ({ member: turn.memberId, startMs: turn.span.startMs, endMs: turn.span.endMs })),
    );
    return await ctx.runMutation(internal.billposter.draft, {
      meetingId,
      json: JSON.stringify(reading),
      turns,
      disputes: disputes.map((dispute) => ({ rollCallAtMs: dispute.rollCallAtMs, member: dispute.memberId, note: disputeInWords(dispute) })),
      words: words.length,
      ms: Date.now() - started,
    });
  },
});

/**
 * Turns what the reader found into drafted flyers and their tabs. Votes on procedure stay off the pole,
 * but for one kind: a roll call that was itself the vote to put its item off ("to continue this item
 * to June 16th", 5 to 3) is a decision about that item, and goes up stamped with what it did. An
 * item that a consent motion continues in passing gets no flyer.
 */
export const draft = internalMutation({
  args: {
    meetingId: v.id("meetings"),
    json: v.string(),
    // For each decision in the reading, in order: the turns members took before the vote.
    turns: v.array(v.array(v.object({ member: v.string(), startMs: v.number(), endMs: v.number() }))),
    // Answers the speech models heard two ways, by the roll call's start and the member, in words for the tab.
    disputes: v.array(v.object({ rollCallAtMs: v.number(), member: v.string(), note: v.string() })),
    words: v.number(),
    ms: v.number(),
  },
  handler: async (ctx, { meetingId, json, turns, disputes, words, ms }): Promise<Id<"flyers">[]> => {
    const meeting = await ctx.db.get("meetings", meetingId);
    if (!meeting) throw new Error("The meeting is gone.");
    const reading = JSON.parse(json) as Reading;
    const before = await ctx.db
      .query("readings")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
      .unique();
    if (before) await ctx.db.delete("readings", before._id);
    await ctx.db.insert("readings", { meetingId, json, words, ms });

    // A tab is made for each member seated on the meeting's own day, and for nobody else.
    const members = await seatedAt(ctx.db, meeting);
    const lines = await ctx.db
      .query("agendaLines")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
      .take(500);
    const titleOf = new Map(lines.map((line) => [line.lineId, line.title]));

    // A roll call that was the vote to put its item off: every decision it made is one of those.
    const itsOwnVote = (decision: Decision) => decision.putOff !== undefined && reading.decisions.every((other) => other.rollCall !== decision.rollCall || other.putOff !== undefined);
    // Divided votes lead the pole; items passed together go last.
    const decisions = reading.decisions
      .map((decision, index) => ({ decision, index, floorTurns: turns[index] ?? [] }))
      .filter(({ decision }) => decision.motion !== "procedural" || itsOwnVote(decision))
      .sort((a, b) => interest(b.decision) - interest(a.decision));
    const flyerIds: Id<"flyers">[] = [];
    for (const [order, { decision, index, floorTurns }] of decisions.entries()) {
      const rollCall = reading.rollCalls[decision.rollCall];
      const items = decision.items.map((item) => ({
        lineId: item.lineId,
        fileNumber: item.fileNumber,
        title: titleOf.get(item.lineId) ?? "",
      }));
      const count = tally(decision.votes.map(voteOf));
      const passed = decision.result ? decision.result === "passed" : count.ayes > count.noes;
      const stamp = stampWord(decision, passed);
      // A vote that was not on adopting the item says so under its gist: an aye there is an aye for that motion.
      const behind = motionBehind(stamp);
      const headline = decision.kind === "together" ? togetherHeadline(items.length, stamp) : plainTitle(items[0]?.title ?? decision.motionText);
      const { id } = await flyer.create(
        ctx,
        {
          meetingId,
          order,
          kind: decision.kind,
          motion: decision.motion,
          motionText: decision.motionText,
          items,
          headline,
          gist: "",
          stage: behind === null ? null : voteWasTo(behind),
          outcome: { word: stamp, passed, ayes: count.ayes, noes: count.noes, absent: count.absent, abstain: count.abstain },
          announcedAyes: decision.announcedAyes,
          paper: paperFor(decision, passed, count.noes),
          rollCall: decision.rollCall,
          decision: index,
          voteAtMs: rollCall.span.startMs,
          floor: { startMs: decision.floor.startMs, endMs: decision.floor.endMs },
          turns: floorTurns,
          searchText: [headline, ...items.map((item) => `${item.fileNumber ?? ""} ${item.title}`)].join(" "),
        },
        { type: "DRAFT" },
      );
      flyerIds.push(id);
      for (const [seat, member] of members.entries()) {
        const heard = decision.votes.find((vote) => vote.memberId === member.slug);
        const dispute = disputes.find((candidate) => candidate.member === member.slug && candidate.rollCallAtMs === rollCall.span.startMs);
        await ctx.db.insert("tabs", {
          flyerId: id,
          meetingId,
          memberId: member._id,
          order: heard?.call ?? 100 + seat,
          ...tabOf(heard, reading, decision),
          note: dispute?.note,
        });
      }
    }
    // The public log of the run says how much the reader found.
    const lastRun = await ctx.db
      .query("runs")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
      .order("desc")
      .first();
    if (lastRun?.step === "reading") {
      const some = (count: number, thing: string) => `${count} ${thing}${count === 1 ? "" : "s"}`;
      const heardTwoWays = disputes.length > 0 ? `, ${some(disputes.length, "answer")} heard two ways` : "";
      await ctx.db.patch("runs", lastRun._id, { detail: `${some(reading.rollCalls.length, "roll call")}, ${some(flyerIds.length, "decision")}${heardTwoWays}` });
    }
    return flyerIds;
  },
});

/** A reader's vote as a tab's vote. "Present" answers an attendance call and is not a vote. */
const voteOf = (vote: MemberVote): Vote | null => (vote.vote === "present" ? null : vote.vote);

/** What one tab holds: the vote, why it is blank if it is, and the moment in the recording that shows it. */
function tabOf(heard: MemberVote | undefined, reading: Reading, decision: Decision) {
  const blank = { remark: null, clip: null, clerkVote: null };
  if (!heard) return { ...blank, vote: null, blankReason: "This member is missing from the roll call.", settledBy: null, answer: null };
  const vote = voteOf(heard);
  const evidence = heard.exceptionEvidence;
  const rollCall = reading.rollCalls[decision.rollCall];
  const clerkSaidIt = evidence !== null && rollCall.exceptions.some((exception) => exception.memberId === heard.memberId && exception.evidence.startMs === evidence.startMs);
  // When no answer word was made out (the vote was settled by the clerk's count), the moment to play
  // is still the one after the name: up to the next name the clerk calls, or two and a half seconds.
  const called = heard.call !== null ? rollCall.calls[heard.call] : undefined;
  const nameEndMs = called?.name.endMs ?? heard.nameAtMs ?? 0;
  const nextNameMs = heard.call !== null ? rollCall.calls[heard.call + 1]?.name.startMs : undefined;
  const quietUntilMs = Math.min(nextNameMs ?? Infinity, nameEndMs + 2500);
  const answer = evidence
    ? { heard: heard.heard ?? "", calledAs: heard.calledAs ?? "", saidBy: clerkSaidIt ? ("clerk" as const) : ("member" as const), startMs: evidence.startMs, atMs: evidence.startMs, endMs: evidence.endMs }
    : heard.nameAtMs !== null
      ? {
          heard: heard.heard ?? "",
          calledAs: heard.calledAs ?? "",
          saidBy: "member" as const,
          startMs: heard.nameAtMs,
          atMs: heard.answerAtMs ?? nameEndMs,
          endMs: heard.answerEndMs ?? quietUntilMs,
        }
      : null;
  return {
    ...blank,
    vote,
    blankReason: vote === null ? (heard.blankReason ?? "The answer could not be made out.") : null,
    settledBy: vote === null ? null : heard.settledBy,
    // The reader's own words for a vote it settled by what the clerk did afterwards.
    ...(vote !== null && heard.settledWhy ? { settledWhy: heard.settledWhy } : {}),
    answer,
  };
}

/** How much a decision deserves the top of the pole: the closer the vote, the higher. */
function interest(decision: Decision): number {
  const { ayes, noes } = decision.tally;
  if (decision.kind === "together") return -1000 + decision.items.length;
  // An item that was turned down is news like one that failed, with nobody against turning it down.
  if (noes === 0 && decision.result !== "failed" && decision.turnedDown === undefined) return 0;
  return 100 - Math.abs(ayes - noes) + (decision.motion === "passage" ? 0.5 : 0);
}

/**
 * The word the stamp carries, from the chair's own announcement where there was one. A vote that put
 * the item off or turned it down is stamped with what became of the item, never PASSED: CONTINUED,
 * REJECTED. When that motion lost, the item was not continued or not rejected, and the stamp says that.
 */
function stampWord(decision: Decision, passed: boolean): string {
  const became = decision.putOff ?? decision.turnedDown;
  if (became !== undefined) return `${passed ? "" : "NOT "}${became.toUpperCase()}`;
  const said = (decision.resultWords ?? "").toLowerCase();
  if (!passed) return "FAILED";
  if (said.includes("ordered published")) return "ORDERED PUBLISHED";
  if (said.includes("adopted")) return "ADOPTED";
  if (decision.motion === "amendment") return "AMENDED";
  return "PASSED";
}

/** The headline for items decided in one vote. Code writes it: there is no debate to summarise, and it has to match the stamp. */
function togetherHeadline(items: number, word: string): string {
  // "2 items continued in one vote", "2 items not rejected in one vote".
  if (motionBehind(word) !== null) return `${items} items ${word.toLowerCase()} in one vote`;
  if (word === "FAILED") return `${items} items failed in one vote`;
  // A bill "ordered published" has passed the first of its two votes, not become law.
  if (word === "ORDERED PUBLISHED") return `${items} bills cleared a first vote together`;
  return `${items} items passed in one vote`;
}

/** The paper says the result together with the stamp, never by itself. */
function paperFor(decision: Decision, passed: boolean, noes: number): Paper {
  if (decision.kind === "together") return "white";
  if (!passed) return "pink";
  // Turned down, the item did not go through. Put off, it neither went through nor failed: plain paper.
  if (decision.turnedDown !== undefined) return "pink";
  if (decision.putOff !== undefined) return "white";
  return noes > 0 ? "canary" : "green";
}

/** An agenda title as a stand-in headline until the model writes one: the clerk's own words, cut short. */
function plainTitle(title: string): string {
  const cleaned = title.replace(/\s+/g, " ").trim();
  return cleaned.length <= 90 ? cleaned : `${cleaned.slice(0, 87).replace(/\s+\S*$/, "")}…`;
}

/** What the model is given to write one flyer. */
export type Brief = {
  meetingKey: string;
  trace: string | undefined;
  council: string;
  date: string;
  kind: "decision" | "together";
  motion: "passage" | "amendment" | "procedural";
  motionText: string;
  items: { fileNumber: string | null; title: string }[];
  background: string | null;
  turns: { member: string; lastName: string; text: string }[];
};

/** The agenda's text and the debate, split into turns by code, for the model that writes one flyer. */
export const brief = internalQuery({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }): Promise<Brief | null> => {
    const row = await ctx.db.get("flyers", flyerId);
    const meeting = row ? await ctx.db.get("meetings", row.meetingId) : null;
    const city = meeting ? await ctx.db.get("cities", meeting.cityId) : null;
    if (!row || !meeting || !city) return null;
    const turns = await turnsOf(ctx.db, row, meeting);
    return {
      meetingKey: meeting.key,
      trace: meeting.trace,
      council: `${city.name} ${city.body}`,
      date: meeting.date,
      kind: row.kind,
      motion: row.motion,
      motionText: row.motionText,
      items: row.items.map(({ fileNumber, title }) => ({ fileNumber, title })),
      background: row.background ?? null,
      turns: turns.map((turn) => ({ member: turn.member.slug, lastName: turn.member.lastName, text: turn.text })),
    };
  },
});

/** Who held the floor while this item was debated, worked out by code from the chair's words. */
async function turnsOf(db: Parameters<typeof loadWords>[0], row: Doc<"flyers">, meeting: Doc<"meetings">) {
  // Looked up by id among everyone the council's list holds: a turn names a member the reader was handed.
  const members = await everyMember(db, meeting.cityId);
  const words = await loadWords(db, meeting.key, row.floor.startMs, row.voteAtMs);
  return row.turns.flatMap((turn) => {
    const member = members.find((candidate) => candidate.slug === turn.member);
    if (!member) return [];
    const spoken = words.filter((word) => word.s >= turn.startMs && word.e <= turn.endMs);
    return [{ member, startMs: turn.startMs, endMs: turn.endMs, words: spoken, text: spoken.map((word) => word.w).join(" ") }];
  });
}

/**
 * Saves what the model wrote, after checking it. A quote is kept only if code finds it word for word
 * inside a turn that code attributed to that member. A headline with a number nobody said, or one
 * that talks about the vote, is refused, and the caller may try again or keep the clerk's own title.
 */
export const saveWords = internalMutation({
  args: {
    flyerId: v.id("flyers"),
    headline: v.string(),
    gist: v.string(),
    stage: v.union(v.string(), v.null()),
    quotes: v.array(v.object({ member: v.string(), quote: v.string() })),
    background: v.optional(v.string()),
  },
  handler: async (ctx, { flyerId, headline, gist, stage, quotes, background }): Promise<{ kept: number; refused: string | null }> => {
    const row = await ctx.db.get("flyers", flyerId);
    const meeting = row ? await ctx.db.get("meetings", row.meetingId) : null;
    if (!row || !meeting) throw new Error("The flyer is gone.");
    const turns = await turnsOf(ctx.db, row, meeting);
    const tabs = await ctx.db
      .query("tabs")
      .withIndex("by_flyer", (q) => q.eq("flyerId", flyerId))
      .take(100);

    let kept = 0;
    for (const { member, quote } of quotes) {
      const mine = turns.filter((turn) => turn.member.slug === member);
      const tab = tabs.find((candidate) => mine.some((turn) => turn.member._id === candidate.memberId));
      if (!tab || tab.vote === null) continue;
      for (const turn of mine) {
        const found = findQuote(turn.words, quote, turn.startMs, turn.endMs);
        if (!found || !quoteIsPlayable(found.startMs, found.endMs, found.words.length).ok) continue;
        await ctx.db.patch("tabs", tab._id, {
          remark: {
            startMs: found.startMs,
            endMs: found.endMs,
            // The transcript's own words, not the model's copy of them.
            text: found.words.map((word) => word.w).join(" "),
            words: found.words.map(({ w, s, e }) => ({ w, s, e })),
            turn: { startMs: turn.startMs, endMs: turn.endMs },
          },
        });
        kept++;
        break;
      }
    }

    const written = `${headline} ${gist}`;
    const debate = turns.map((turn) => turn.text).join(" ");
    const sources = [row.motionText, background ?? "", debate, String(row.items.length), ...row.items.flatMap((item) => [item.title, item.fileNumber ?? ""])];
    const refused = [saysNothingAboutVotes(written), numbersAreSourced(written, sources)].find((verdict) => !verdict.ok);
    if (refused || headline.trim() === "") return { kept, refused: refused?.why ?? "The headline is empty." };
    await ctx.db.patch("flyers", flyerId, {
      headline: headline.trim(),
      gist: gist.trim(),
      // On a vote that was not on adopting the item, the line under the gist is code's, and stays.
      stage: motionBehind(row.outcome.word) === null ? stage : row.stage,
      background,
      searchText: [headline, gist, ...row.items.map((item) => `${item.fileNumber ?? ""} ${item.title}`)].join(" "),
    });
    return { kept, refused: null };
  },
});

/** Sends one flyer through its checks. The rules move it to checked or held. One flyer per transaction, because the checks re-read its debate. */
export const check = internalMutation({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }): Promise<string> => {
    const row = await ctx.db.get("flyers", flyerId);
    if (!row || (row.state.kind !== "drafted" && row.state.kind !== "held")) return row?.state.kind ?? "gone";
    // A held flyer goes back to drafted first, so its reasons are worked out afresh.
    if (row.state.kind === "held") await flyer.send(ctx, flyerId, { type: "REDRAFT" });
    const step = await flyer.send(ctx, flyerId, { type: "CHECK" });
    return step.to;
  },
});

/** Moves the meeting on to waiting for its audio, and says how many clips are still to be cut. */
export const awaitAudio = internalMutation({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, { meetingId }): Promise<{ toCut: number; inStorage: boolean }> => {
    const meeting = await ctx.db.get("meetings", meetingId);
    if (!meeting) throw new Error("The meeting is gone.");
    const tabs = await ctx.db
      .query("tabs")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
      .take(1500);
    const audio = await ctx.db
      .query("audioChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meeting.key))
      .take(200);
    const toCut = tabs.filter((tab) => tab.vote !== null && tab.clip === null && clipPlan(tab) !== null).length;
    const runId = await logStage(ctx, meetingId, "cutting");
    await ctx.db.patch("runs", runId, { detail: String(toCut) });
    await ctx.db.patch("meetings", meetingId, { status: "cutting" });
    // The recording can be cut here when every piece of it is stored with frames that stand alone.
    return { toCut, inStorage: audio.length > 0 && audio.every((piece) => piece.standsAlone) };
  },
});

/** Staples every checked flyer to the pole. The rules refuse one whose audio is not all there. */
export const staple = internalMutation({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, { meetingId }): Promise<{ posted: number; held: number }> => {
    const flyers = await ctx.db
      .query("flyers")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
      .take(120);
    const up: Doc<"flyers">[] = [];
    for (const row of flyers) {
      if (row.state.kind === "checked") {
        // The rules refuse this while any tab's audio is missing, and the flyer stays where it is.
        const step = await flyer.trySend(ctx, row._id, { type: "POST" });
        if (step.status === "done") up.push(row);
      } else if (row.state.kind === "posted" || row.state.kind === "flagged") up.push(row);
    }
    const held = flyers.filter((row) => row.state.kind === "held").length;
    // With nothing up yet and flyers still waiting for their audio, the meeting is not up yet.
    const waiting = flyers.some((row) => row.state.kind === "checked" || row.state.kind === "drafted");
    if (up.length === 0 && waiting) return { posted: 0, held };
    const meeting = await ctx.db.get("meetings", meetingId);
    const seats = meeting ? (await seatedAt(ctx.db, meeting)).length : 0;
    const lead = up.find((row) => row.kind === "decision");
    // When every flyer was held, the run is still over: the meeting is up with no flyers, and says what was held and why.
    await logStage(ctx, meetingId, "posted");
    await ctx.db.patch("meetings", meetingId, {
      status: "posted",
      flyers: up.length,
      // Every flyer has one tab for each member seated on the meeting's day.
      tabs: up.length * seats,
      lead: lead ? { headline: lead.headline, outcomeWord: lead.outcome.word, ayes: lead.outcome.ayes, noes: lead.outcome.noes } : undefined,
    });
    // The flyers are up. Now a second speech model hears each quote on them, and the tabs say where it
    // heard another word (assemblyai.ts, quotes.ts). It runs apart from this run on purpose: nothing
    // about posting waits for a second listener, and a listener that cannot be reached holds nothing up.
    if (meeting && up.length > 0) await ctx.scheduler.runAfter(0, internal.assemblyai.listenAgainToQuotes, { meetingKeys: [meeting.key] });
    return { posted: up.length, held };
  },
});

/** What the reader decided for a meeting, in the shape the evaluation scores. */
export const decisions = internalQuery({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    const stored = meeting
      ? await ctx.db
          .query("readings")
          .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
          .unique()
      : null;
    return stored ? toExport(key, JSON.parse(stored.json) as Reading) : null;
  },
});

/** Takes a meeting's flyers and tabs down so it can be read again from the start. */
export const reset = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!meeting) return 0;
    const flyers = await ctx.db
      .query("flyers")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(120);
    for (const row of flyers) {
      const tabs = await ctx.db
        .query("tabs")
        .withIndex("by_flyer", (q) => q.eq("flyerId", row._id))
        .take(100);
      for (const tab of tabs) {
        if (tab.clip) await ctx.storage.delete(tab.clip.storageId);
        await ctx.db.delete("tabs", tab._id);
      }
      await bump(ctx.db, `flyers:${row.state.kind}`, -1);
      await flyer.purge(ctx, row._id, { force: true });
    }
    // The old tabs are gone, so the tears that pointed at them go too, from the table and from the count.
    const tears = await ctx.db
      .query("tears")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(1000);
    for (const tear of tears) {
      await torn.deleteIfExists(ctx, tear);
      await ctx.db.delete("tears", tear._id);
    }
    await ctx.db.patch("meetings", meeting._id, { status: "waiting", flyers: 0, tabs: 0, lead: undefined });
    return flyers.length;
  },
});

/** Where a meeting's run is, as the workflow component sees it: its status and its steps so far. */
export const status = internalQuery({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!meeting?.workflowId) return null;
    const run = await getStatus(ctx, components.workflow, meeting.workflowId);
    const steps = await listSteps(ctx, components.workflow, meeting.workflowId, { paginationOpts: { numItems: 60, cursor: null } });
    // How many of the flyers that were written (not the ones for items passed together) carry what Firecrawl
    // read of their item's document. A run that reads none says so here, and not only in a log.
    const flyers = await ctx.db
      .query("flyers")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(300);
    const written = flyers.filter((flyer) => flyer.kind === "decision");
    const documents = { flyers: written.length, read: written.filter((flyer) => flyer.background).length };
    return { meeting: meeting.status, run, steps: steps.page.map((step) => ({ name: step.name, kind: step.kind, done: step.runResult?.kind ?? "running", error: step.runResult?.kind === "failed" ? step.runResult.error : undefined })), documents };
  },
});
