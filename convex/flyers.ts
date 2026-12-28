// The life of a flyer, written as rules. One decision of a council, from the moment code reads it out
// of a recording to the moment it is stapled to the pole, or taken down.
//
// The rules are data: the diagram on the "how it works" page is drawn from them, and a move the rules
// refuse comes back with the sentence that says why. The checks are the guards, so a flyer whose
// quotes are not in the recording, or whose votes do not add up, cannot reach the pole by any path.
import { defineMachine } from "@convex-dev/state-machines";
import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc } from "./_generated/dataModel";
import { countAddsUp, findQuote, numbersAreSourced, saysNothingAboutVotes } from "./checks";
import { seatedAt } from "./seated";
import schema from "./schema";
import { bump } from "./totals";
import { loadWords } from "./words";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const flyer = defineMachine(
  schema,
  {
    name: "flyer",
    table: "flyers",
    description: "One decision of a council, from the roll call heard in a recording to a flyer on the pole.",
    callers: { reader: "Anyone reading the pole can say a flyer is wrong." },
    events: {
      server: { DRAFT: {}, CHECK: {}, REDRAFT: {}, POST: {}, RECHECK: {}, DISMISS: {}, UPHOLD: { reason: v.string() }, CONTRADICTED: { reason: v.string() } },
      reader: { FLAG: {} },
    },
    guards: {
      everyCheckPasses:
        "A check failed: a quote is not in the recording word for word, the votes do not add up to the count the clerk announced, or the headline has a number nobody said.",
      everyTabHasItsAudio: "Not every tab has its audio cut from the recording yet.",
    },
    states: {
      start: {
        on: { DRAFT: { to: "drafted", job: "count", description: "Code finds a roll call in the recording and ties it to an agenda item." } },
      },
      drafted: {
        description: "Read out of the recording. Waiting for its headline, its quotes and its checks.",
        timers: { STALLED: { at: "checkBy", after: 30 * MINUTE, description: "The checks did not finish within half an hour." } },
        on: {
          CHECK: [
            { to: "checked", guard: "everyCheckPasses", job: "count", description: "Every check passed." },
            { to: "held", effect: "hold", job: "count", description: "A check failed, so it stays off the pole with the reasons." },
          ],
          STALLED: { to: "held", effect: "holdStalled", job: "count", description: "Nothing unchecked goes up. It is held until the checks run." },
        },
      },
      held: {
        description: "A check failed. Not on the pole. The reasons are kept and shown.",
        on: {
          REDRAFT: { to: "drafted", job: "count", description: "Its words are written again, and it goes back through every check." },
        },
      },
      checked: {
        description: "Every check passed. Waiting for its audio to be cut from the recording.",
        on: {
          POST: { to: "posted", guard: "everyTabHasItsAudio", effect: "post", job: "count", description: "Stapled to the pole." },
        },
      },
      posted: {
        description: "On the pole.",
        on: {
          FLAG: { to: "flagged", effect: "flag", job: "count", description: "A reader says something on it is wrong. It is marked, and the checks run again." },
          CONTRADICTED: { to: "withdrawn", effect: "withdraw", job: "count", description: "The clerk's own record says something else was decided. It comes down, with what the record says." },
        },
      },
      flagged: {
        description: "A reader says something is wrong. It stays up, marked, while someone looks.",
        timers: { UNREVIEWED: { at: "reviewBy", after: 7 * DAY, description: "Nobody looked within a week." } },
        on: {
          RECHECK: [
            { guard: "everyCheckPasses", description: "The checks pass again. It stays marked until a person has looked." },
            { to: "held", effect: "hold", job: "count", description: "A check now fails. It comes down." },
          ],
          DISMISS: { to: "posted", effect: "post", job: "count", description: "Someone looked, and the flyer stands." },
          UPHOLD: { to: "withdrawn", effect: "withdraw", job: "count", description: "Someone looked, and the reader was right. It comes down." },
          CONTRADICTED: { to: "withdrawn", effect: "withdraw", job: "count", description: "The clerk's own record says something else was decided. It comes down." },
          UNREVIEWED: { to: "posted", effect: "post", job: "count", description: "The mark comes off. The reader's note stays on record." },
        },
      },
      withdrawn: { description: "Taken down. It stays in the record with the reason." },
    },
  },
  {
    callers: { reader: () => true },
    guards: {
      everyCheckPasses: async (ctx, { row }) => (await failedChecks(ctx.db, row)).length === 0,
      everyTabHasItsAudio: async (ctx, { id }) => {
        const tabs = await ctx.db
          .query("tabs")
          .withIndex("by_flyer", (q) => q.eq("flyerId", id))
          .take(100);
        // A member who was not called has no moment in the recording to play.
        return tabs.every((tab) => tab.vote === null || tab.answer === null || tab.clip !== null);
      },
    },
    effects: {
      hold: async (ctx, { row }) => ({ kind: "held" as const, reasons: await failedChecks(ctx.db, row) }),
      holdStalled: async () => ({ kind: "held" as const, reasons: ["The checks did not finish."] }),
      post: async () => ({ kind: "posted" as const, postedAt: Date.now() }),
      flag: async () => ({ kind: "flagged" as const, since: Date.now() }),
      withdraw: async (_ctx, { event }) => ({
        kind: "withdrawn" as const,
        reason: event.type === "UPHOLD" || event.type === "CONTRADICTED" ? event.reason : "Withdrawn.",
      }),
    },
    jobs: {
      // Every move keeps a running total of flyers in each state, so the diagram shows live counts
      // without reading rows. It runs in the same transaction as the move, so the two cannot disagree.
      count: async (ctx, { state, next }) => {
        if (state) await bump(ctx.db, `flyers:${state.kind}`, -1);
        await bump(ctx.db, `flyers:${next.kind}`, 1);
      },
    },
  },
);

/**
 * Runs every check on a flyer against what is stored, and returns the ones that fail, in words a
 * reader can follow. An empty list means the flyer may go up.
 */
export async function failedChecks(db: GenericDatabaseReader<DataModel>, row: Doc<"flyers">): Promise<string[]> {
  const meeting = await db.get("meetings", row.meetingId);
  if (!meeting) return ["The meeting is missing."];
  // The members seated on the meeting's own day. A tab made for anybody else (a member not seated yet
  // when the meeting was read with today's list) is not one of the flyer's tabs.
  const seated = await seatedAt(db, meeting);
  const seatedIds = new Set(seated.map((member) => member._id));
  const tabs = (
    await db
      .query("tabs")
      .withIndex("by_flyer", (q) => q.eq("flyerId", row._id))
      .take(100)
  ).filter((tab) => seatedIds.has(tab.memberId));
  const failed: string[] = [];

  // The count adds up: one tab for each member seated that day.
  const count = countAddsUp(tabs.map((tab) => tab.vote), seated.length, row.announcedAyes);
  if (!count.ok && count.why) failed.push(count.why);

  // The words are there: each quote is in the recording word for word, inside a turn that code gave
  // to that same member when the meeting was read.
  for (const tab of tabs) {
    const remark = tab.remark;
    if (!remark) continue;
    const member = await db.get("members", tab.memberId);
    const ownTurn = row.turns.some(
      (turn) => turn.member === member?.slug && turn.startMs === remark.turn.startMs && turn.endMs === remark.turn.endMs,
    );
    const heard = ownTurn ? await loadWords(db, meeting.key, remark.turn.startMs, remark.turn.endMs) : [];
    const found = findQuote(heard, remark.text, remark.turn.startMs, remark.turn.endMs);
    if (!found || found.startMs !== remark.startMs) {
      failed.push(`The words on ${member?.lastName ?? "a member"}'s tab are not in the recording, in their turn, word for word.`);
    }
  }

  // The headline invents nothing, and says nothing about how anyone voted. The agenda and the item's
  // own documents are looked at first; the debate is only read back if a number is not in those.
  const written = `${row.headline} ${row.gist}`;
  const onPaper = [row.motionText, row.background ?? "", String(row.items.length), ...row.items.flatMap((item) => [item.title, item.fileNumber ?? ""])];
  let sourced = numbersAreSourced(written, onPaper);
  if (!sourced.ok) {
    const debate = await loadWords(db, meeting.key, row.floor.startMs, row.voteAtMs);
    sourced = numbersAreSourced(written, [...onPaper, debate.map((word) => word.w).join(" ")]);
  }
  for (const verdict of [saysNothingAboutVotes(written), sourced]) {
    if (!verdict.ok && verdict.why) failed.push(verdict.why);
  }
  return failed;
}
