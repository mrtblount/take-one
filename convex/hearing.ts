// A second opinion on every roll call.
//
// "Aye" and "nay" are one syllable each, and a speech model can hear one as the other. So each roll
// call is heard again by two other speech models (assemblyai.ts), and this file compares what they
// heard, member by member. An answer that another model heard differently is marked unsure: it is no
// longer taken as heard, and the reader lets the clerk's announced count settle it, or leaves the tab
// blank. Nothing here decides a vote. It only withdraws confidence.
//
// Plain code: no Convex imports, no model.
import { answerOf, findRollCalls, voteKind, type Call, type Member, type RollCall, type Word } from "./reader";

/** What one other speech model heard over a stretch of the recording, with times from the start of the recording. */
export type Listen = { model: string; words: { w: string; s: number; e: number }[] };
/** The other models' hearing of one stretch. */
export type SecondListen = { startMs: number; endMs: number; listens: Listen[] };

/** One answer that the speech models did not agree on. */
export type Dispute = {
  /** When the roll call starts, to find it again after the meeting is re-read. */
  rollCallAtMs: number;
  memberId: string;
  /** What the first model heard, and what each model that disagreed heard. */
  heard: string;
  others: { model: string; heard: string }[];
};

/** A word that carries no speech: a speech model's note such as "[laughs]". */
const isNote = (word: string) => /^\[.*\]$/.test(word.trim());

/** The transcript as another model would have it: its own words inside each stretch it listened to. */
function withListen(words: Word[], second: SecondListen[], model: string): Word[] {
  const stretches = second
    .map((stretch) => ({ ...stretch, listen: stretch.listens.find((listen) => listen.model === model) }))
    // A model that returned nothing for a stretch has no opinion there, so the first hearing stays.
    .filter((stretch) => stretch.listen && stretch.listen.words.length > 0);
  const outside = words.filter((word) => !stretches.some((stretch) => word.s >= stretch.startMs && word.s < stretch.endMs));
  // Two roll calls close together are cut with a little of each other at the edges. Where stretches
  // overlap, the earlier one's words are kept, so nothing is in the transcript twice.
  const inside: Word[] = [];
  let heardUntil = -Infinity;
  for (const stretch of stretches.sort((a, b) => a.startMs - b.startMs)) {
    inside.push(...stretch.listen!.words.filter((word) => !isNote(word.w) && word.s >= heardUntil));
    heardUntil = Math.max(heardUntil, stretch.endMs);
  }
  return [...outside, ...inside].sort((a, b) => a.s - b.s);
}

/** The roll call in `others` that covers most of the same time as `rollCall`. */
function sameRollCall(rollCall: RollCall, others: RollCall[]): RollCall | null {
  let best: RollCall | null = null;
  let most = 0;
  for (const other of others) {
    const shared = Math.min(rollCall.span.endMs, other.span.endMs) - Math.max(rollCall.span.startMs, other.span.startMs);
    if (shared > most) {
      most = shared;
      best = other;
    }
  }
  return most >= (rollCall.span.endMs - rollCall.span.startMs) / 2 ? best : null;
}

/**
 * Whether a model heard one plain answer after a name. Two different answers before the next name
 * ("Nay. Aye.") is a model unsure of itself, and counts as no opinion.
 */
function heardOneAnswer(call: Call, next: Call | undefined, words: Word[]): boolean {
  if (!call.answerSpan || call.answer === null) return false;
  const until = next ? next.name.from : call.answerSpan.to + 4;
  const kinds = new Set<string>();
  for (let at = call.name.to; at < until && at < words.length; at++) {
    const answer = answerOf(words[at].w);
    if (answer) kinds.add(voteKind(answer));
  }
  return kinds.size === 1;
}

/**
 * Compares the first hearing of every vote roll call with the other models' hearings. Returns the
 * transcript with each disputed answer word marked `unsure`, and the disputes, for the tabs to show.
 */
export function secondOpinions(
  words: Word[],
  roster: Member[],
  rollCalls: RollCall[],
  second: SecondListen[],
): { words: (Word & { unsure?: boolean })[]; disputes: Dispute[] } {
  const models = [...new Set(second.flatMap((stretch) => stretch.listens.map((listen) => listen.model)))];
  const hearings = models.map((model) => {
    const theirs = withListen(words, second, model);
    return { model, words: theirs, rollCalls: findRollCalls(theirs, roster) };
  });

  const marked: (Word & { unsure?: boolean })[] = words.slice();
  const disputes: Dispute[] = [];
  for (const rollCall of rollCalls) {
    if (rollCall.kind !== "vote") continue;
    for (const call of rollCall.calls) {
      // Only an answer the first model took as plainly heard can be disputed. Unclear ones already wait on the count.
      if (!call.memberId || !call.answerSpan || call.answer === null || call.settledBy !== "heard") continue;
      const others: Dispute["others"] = [];
      for (const hearing of hearings) {
        const theirs = sameRollCall(rollCall, hearing.rollCalls);
        const at = theirs ? theirs.calls.findIndex((other) => other.memberId === call.memberId) : -1;
        if (!theirs || at === -1) continue;
        const their = theirs.calls[at];
        if (their.settledBy !== "heard" || their.answer === null || !heardOneAnswer(their, theirs.calls[at + 1], hearing.words)) continue;
        if (voteKind(their.answer) !== voteKind(call.answer)) others.push({ model: hearing.model, heard: their.heard ?? "" });
      }
      if (others.length === 0) continue;
      marked[call.answerSpan.from] = { ...marked[call.answerSpan.from], unsure: true };
      disputes.push({ rollCallAtMs: rollCall.span.startMs, memberId: call.memberId, heard: call.heard ?? "", others });
    }
  }
  return { words: marked, disputes };
}

/** A dispute in words for a tab: "One speech model heard “Aye” here and another heard “Nay”." */
export function disputeInWords(dispute: Dispute): string {
  const bare = (word: string) => word.trim().replace(/[.?!,]+$/, "");
  const theirs = [...new Set(dispute.others.map((other) => bare(other.heard)).filter(Boolean))];
  return `One speech model heard “${bare(dispute.heard)}” here and another heard “${theirs.join("” or “")}”.`;
}
