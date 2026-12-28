// A roll call in which no name can be read.
//
// rollcalls.ts recognises a roll call by its names: several seated members, each followed at once by an
// answer. When the clerk's microphone is not picked up, the transcript has the chair asking for the
// roll, a few bare answers, and the chair announcing the result: "Would the clerk please take the
// roll? Aye. Aye. Aye. 8 ayes. The bill, having received the legally required number of votes, is
// passed finally." No name, so no roll call was found, and the bills it decided were lost.
//
// The order of business says a vote was taken there: the roll was asked for, and a result was
// announced straight after the answers. This file finds those places. Nothing is stated about any
// member from one, unless the count announced leaves no choice (rollcalls.ts): what it gives is the
// decision and its result, with every vote left blank.

import { answerOf, soundsLike, spokenAnswerOf } from "./answers";
import { countAt, readAnnouncement } from "./announcement";
import { isTitle, type NameIndex } from "./names";
import { sentenceEnd, type Tokens } from "./text";

/** `cue`: the sentence that asks for the roll. `from`..`to`: the bare answers after it (`to` exclusive). */
export type UnnamedRollCall = { cue: number; from: number; to: number; answers: number };

/** The most bare answers one roll call can have: no council in these records seats more. */
const MOST_ANSWERS = 25;

/** Whether the sentence that starts at `at` asks for the roll: "...please take the roll?", "Madam Secretary, roll call." */
export function asksForTheRoll(tok: Tokens, at: number, end: number): boolean {
  if (end - at < 2) return false;
  const last = tok.plain[end - 1];
  const before = tok.plain[end - 2];
  // The roll is what the sentence ends on. "Roll call on Council Bill 26-1762." goes on to names.
  return (before === "the" && last === "roll") || (before === "roll" && last === "call");
}

/**
 * A sentence that is one bare answer to a vote: "Aye.", "No.", "Hi." (how "aye" is sometimes written),
 * "President, aye." Not "Here." or "Present.": those answer the opening roll call, which decides nothing.
 */
function isBareAnswer(tok: Tokens, at: number, end: number): boolean {
  if (end - at < 1 || end - at > 2) return false;
  // Two words: an office and the answer. "Brown, aye." has a name, and is for the reader of names.
  if (end - at === 2 && !isTitle(tok.plain[at])) return false;
  const word = tok.words[end - 1].w;
  const answer = answerOf(word) ?? spokenAnswerOf(word) ?? soundsLike(word);
  return answer !== null && answer !== "present";
}

/**
 * Every place where the roll is asked for, nothing but bare answers follows, and a result is announced
 * straight after them. `taken` are the roll calls already found by their names; a place that touches
 * one of them is theirs. A place with no bare answer at all counts only when a count of votes is
 * announced, which shows the roll was taken. Attendance ("5 members present") announces no result and
 * is not found here.
 */
export function findUnnamedRollCalls(tok: Tokens, names: NameIndex, taken: { start: number; end: number }[]): UnnamedRollCall[] {
  const found: UnnamedRollCall[] = [];
  const count = tok.words.length;
  let s = 0;
  while (s < count) {
    const e = sentenceEnd(tok, s);
    if (!asksForTheRoll(tok, s, e)) {
      s = e;
      continue;
    }
    let to = e;
    let answers = 0;
    while (to < count && answers < MOST_ANSWERS) {
      const next = sentenceEnd(tok, to);
      // "8 ayes." is the count, not an answer.
      if (countAt(tok, to, next) !== null || !isBareAnswer(tok, to, next)) break;
      answers++;
      to = next;
    }
    const limit = Math.min(count, to + 80);
    const announced = to < count ? readAnnouncement(tok, names, to, limit) : null;
    const counted = announced !== null && (announced.announcement.ayes !== null || announced.announcement.noes !== null);
    const ok =
      announced !== null &&
      announced.announcement.result !== null &&
      // "5 members present" is attendance, whatever is announced after it.
      announced.announcement.present === null &&
      // The announcement begins where the answers end: nothing unread stands between them.
      announced.announcement.span.from === to &&
      (answers > 0 || counted) &&
      !taken.some((other) => other.start < announced.announcement.span.to && other.end > s);
    if (ok) found.push({ cue: s, from: e, to, answers });
    s = ok ? to : e;
  }
  return found;
}
