// Finding every roll call in a meeting and reading it: who was called, what each member answered,
// and what was announced afterwards.
//
// A roll call is recognised by its shape: several seated members' names, each followed at once by an
// answer. Voice votes ("All in favor say aye. Aye.") have no names, and debate has names without answers.

import type { Answer, Call, Exception, Member, RollCall, Word } from "./types";
import { answerOf, isAyeOrNo, soundsLike } from "./answers";
import { countAt, postponementResult, readAnnouncement, resultIn, type ReadAnnouncement } from "./announcement";
import { acceptable, answerRemark, blankCall, isAnswerSentence, parseCalls, tryCall, type ParsedCall } from "./calls";
import { heardRight, settleAttendance, settleUnderEach, settleVotes, type Counts, type Evidence, type Settled } from "./count";
import { isTitle, nameIndex, type NameIndex } from "./names";
import { readNotes, type NotesRead } from "./noted";
import { clock, fingerprint, plain, sentenceEnd, spanOf, startsSentence, textOf, tokenize, type Tokens } from "./text";
import { asksForTheRoll, findUnnamedRollCalls } from "./unnamed";

/** A name followed at once by an answer, where the spelling alone identifies the member. */
type Pair = { nameAt: number; answerAt: number; memberId: string };

/** Furthest apart two such pairs may be, in words, and still belong to one roll call. */
const MAX_GAP = 45;
/** A roll call needs at least this many clear name-and-answer pairs, for this many different members. */
const MIN_PAIRS = 3;
/** When nothing was announced, how far past the last answer a note on the roll call may still be said: as far as a bare result is looked for. */
const UNANNOUNCED = 30;

const STATED_WORDS = new Set(["excused", "absent", "present", "recused"]);

/** What is noted on a roll call in which no name could be read (unnamed.ts). */
export const NO_NAMES = "No name could be read in this roll call: the roll was asked for and a result was announced, and the answers between them have no names.";

/** Why nothing is stated for a member the clerk never called, in any roll call of the meeting. */
export const NEVER_CALLED = "This member's name was not heard in any roll call of this meeting, so nothing is stated for them.";

function findPairs(tok: Tokens, names: NameIndex): Pair[] {
  const pairs: Pair[] = [];
  const count = tok.words.length;
  for (let i = 1; i < count; i++) {
    if (answerOf(tok.words[i].w) === null) continue;
    if (startsSentence(tok, i)) {
      // "Flynn? Aye." or "Ms. Gross? No on item 2026-1123..."
      if (!tok.end[i] && !(i + 1 < count && tok.plain[i + 1] === "on")) continue;
      const start = tok.sentStart[i - 1];
      const shape = tryCall(tok, names, start, i);
      if (shape && shape.match && shape.match.strong && shape.shape === "bare" && shape.next === i) {
        pairs.push({ nameAt: start, answerAt: i, memberId: shape.match.memberId });
      }
    } else if (tok.end[i] || STATED_WORDS.has(tok.plain[i])) {
      // "Council Member Brown, aye." or "Councilmember Fife is excused."
      const start = tok.sentStart[i];
      const shape = tryCall(tok, names, start, count);
      if (shape && shape.match && shape.match.strong && (shape.shape === "answer" || shape.shape === "stated") && shape.answerAt === i) {
        pairs.push({ nameAt: start, answerAt: i, memberId: shape.match.memberId });
      }
    }
  }
  return pairs;
}

/** Words that open a new roll call or close the one before: a count, a result, "roll call", "motion by". */
function hasBoundary(tok: Tokens, from: number, to: number): boolean {
  for (let i = from; i < to; i++) {
    if (countAt(tok, i, to)) return true;
    const word = tok.plain[i];
    const next = i + 1 < to ? tok.plain[i + 1] : "";
    if ((word === "roll" && next === "call") || (word === "the" && next === "roll")) return true;
    if ((word === "motion" || word === "moved" || word === "seconded") && next === "by") return true;
  }
  // A result counts when it is stated as one ("motion passes", "has been adopted"), not a stray "approved".
  const result = resultIn(tok, from, to);
  return result !== null && result.words.includes(" ");
}

function clusterPairs(tok: Tokens, pairs: Pair[]): Pair[][] {
  const groups: Pair[][] = [];
  let current: Pair[] = [];
  for (const pair of pairs) {
    const last = current[current.length - 1];
    if (last && (pair.nameAt - last.answerAt > MAX_GAP || hasBoundary(tok, last.answerAt + 1, pair.nameAt))) {
      groups.push(current);
      current = [];
    }
    current.push(pair);
  }
  if (current.length > 0) groups.push(current);
  return groups.filter((group) => group.length >= MIN_PAIRS && new Set(group.map((p) => p.memberId)).size >= MIN_PAIRS);
}

/** Walk back from the first clear pair over calls that came before it: names with no answer, unrecognised names. */
function extendBack(tok: Tokens, names: NameIndex, first: number, floor: number): number {
  let start = first;
  while (start > floor) {
    const s = tok.sentStart[start - 1];
    if (s < floor) break;
    const shape = tryCall(tok, names, s, start);
    if (shape && shape.next === start && (shape.shape === "bare" || shape.shape === "dash") && (shape.match !== null || shape.hasTitle)) {
      start = s;
      continue;
    }
    if (s === start - 1 && s > floor) {
      // An answer, or one unclear word in an answer's place, with the name it belongs to before it:
      // "Idris? Aye." or "Flynn. Right."
      const before = tok.sentStart[s - 1];
      const earlier = before >= floor ? tryCall(tok, names, before, s) : null;
      if (earlier && earlier.next === s && earlier.shape === "bare" && (isAnswerSentence(tok, s) || earlier.match !== null)) {
        start = before;
        continue;
      }
    }
    // "Sawyer? Aye, here.": the answer is a short sentence of answer words, with a seated member's name before it.
    if (s > floor && answerRemark(tok, s, start) !== null) {
      const before = tok.sentStart[s - 1];
      const earlier = before >= floor ? tryCall(tok, names, before, s) : null;
      if (earlier && earlier.next === s && earlier.shape === "bare" && earlier.match !== null) {
        start = before;
        continue;
      }
    }
    break;
  }
  return start;
}

/**
 * The first call may end the sentence that states the motion, after a colon or a comma, where no
 * sentence starts: "...seconded by Council Member Houston, on roll for this: Council Member Brown,
 * aye. Fife, aye." or "...To approve this item, Council Member Brown? Aye. Council Member Fife? Aye."
 * `start` is where the calls found so far begin. Returns where that earlier call starts, or `start`
 * when the words before it do not end in one. The name has to be a seated member's, spelled clearly;
 * "Thank you, Council Member Brown." is not a call.
 */
function firstCallInTail(tok: Tokens, names: NameIndex, start: number, floor: number): number {
  // Where the call would end, and where its answer has to be: in the tail itself ("Brown, aye."), or as
  // the one-word sentence after it ("Brown? Aye.").
  let until: number;
  let answerAt: number | null;
  if (start >= 2 && start - 1 > floor && isAnswerSentence(tok, start - 1)) {
    until = start - 1;
    answerAt = null;
  } else if (start >= 1 && start > floor && answerOf(tok.words[start - 1].w) !== null) {
    until = start;
    answerAt = start - 1;
  } else {
    return start;
  }
  const sentence = Math.max(tok.sentStart[until - 1], floor);
  for (let p = until - 1; p > sentence && p >= until - 7; p--) {
    if (!tok.comma[p - 1]) continue;
    if (p >= 2 && tok.plain[p - 1] === "you" && (tok.plain[p - 2] === "thank" || tok.plain[p - 2] === "thanks")) continue;
    const shape = tryCall(tok, names, p, until);
    if (!shape || !shape.match || !shape.match.strong) continue;
    if (answerAt === null ? shape.shape === "bare" && shape.next === until : shape.shape === "answer" && shape.answerAt === answerAt) return p;
  }
  return start;
}

/**
 * The answer to a first call whose name was not heard: "Would the clerk please take the roll? Aye.
 * Mr. Coghill? Aye." One bare answer stands between the sentence that asks for the roll and the first
 * name. `start` is where the calls found so far begin. Returns where that answer is, or `start`. Who
 * it belongs to is for the calling order to say, and only when exactly as many members are due before
 * the next name as there are calls there.
 */
function firstAnswerAfterTheRoll(tok: Tokens, start: number, floor: number): number {
  const at = start - 1;
  if (at <= floor || !isAnswerSentence(tok, at)) return start;
  const asked = tok.sentStart[at - 1];
  return asked >= floor && asksForTheRoll(tok, asked, at) ? at : start;
}

/** Walk forward from the last clear pair over calls that follow it. Returns the position just past the last one. */
function extendForward(tok: Tokens, names: NameIndex, from: number, ceiling: number): number {
  let end = from;
  while (end < ceiling) {
    // "No on 1123 and 1124. Aye on all other bills."
    if (answerOf(tok.words[end].w) !== null && startsSentence(tok, end) && !tok.end[end] && end + 1 < ceiling && tok.plain[end + 1] === "on") {
      end = Math.min(sentenceEnd(tok, end), ceiling);
      continue;
    }
    if (!startsSentence(tok, end)) break;
    const shape = tryCall(tok, names, end, ceiling);
    if (shape && acceptable(tok, shape, ceiling)) {
      if (shape.shape === "address") return shape.next;
      if (shape.shape === "stated" && shape.answerAt !== null) {
        end = Math.min(sentenceEnd(tok, shape.answerAt), ceiling);
        continue;
      }
      if (shape.shape === "answer" && shape.answerAt !== null) {
        end = shape.answerAt + 1;
        continue;
      }
      end = shape.next;
      if (end < ceiling && isAnswerSentence(tok, end)) end++;
      continue;
    }
    if (isAnswerSentence(tok, end)) {
      end++;
      continue;
    }
    break;
  }
  return end;
}

const LEAD_CUES: [string, string][] = [
  ["roll", "call"],
  ["the", "roll"],
  ["motion", "by"],
  ["moved", "by"],
  ["a", "motion"],
  ["the", "motion"],
  ["this", "motion"],
  ["seconded", "by"],
  ["second", "by"],
];

/** Position just past the last roll-call or motion cue between `from` and `to`, or -1 when there is none. */
function lastLeadCue(tok: Tokens, from: number, to: number): number {
  let last = -1;
  for (let i = from; i + 1 < to; i++) {
    for (const [a, b] of LEAD_CUES) if (tok.plain[i] === a && tok.plain[i + 1] === b) last = i + 2;
  }
  return last;
}

/**
 * Where the words that introduce a roll call begin: the nearest sentence before the first name that
 * says "roll call" or states a motion. When that sentence says nothing more ("Madam Secretary, roll
 * call.", "Moved by Gallo, seconded by Councilmember Fife."), the sentences before it are taken too,
 * because the motion is stated there.
 */
function findLead(tok: Tokens, firstAt: number, floor: number): number {
  let s = firstAt;
  let cue = -1;
  let cueEnd = -1;
  while (s > floor && firstAt - s < 140) {
    const from = Math.max(tok.sentStart[s - 1], floor);
    const last = lastLeadCue(tok, from, s);
    if (last >= 0) {
      cue = from;
      cueEnd = last;
      break;
    }
    s = from;
  }
  let start = cue < 0 ? firstAt : cue;
  // How much the cue sentence says after the cue itself: "roll call on Council Bill 26-1762" says what the vote is on.
  const bareCue = cue >= 0 && firstAt - cueEnd <= 3 && firstAt - cue < 25;
  if (cue < 0 || bareCue) {
    const reach = cue < 0 ? 40 : 60;
    while (start > floor) {
      const from = Math.max(tok.sentStart[start - 1], floor);
      if (firstAt - from > reach) break;
      start = from;
    }
  }
  return start;
}

type Draft = {
  start: number;
  end: number;
  firstAt: number;
  calls: ParsedCall[];
  /** Statements of a vote on named items, inside the roll call, whose speaker is not clear. */
  strays: { from: number; to: number }[];
  ann: ReadAnnouncement | null;
  leadFrom: number;
  notes: string[];
  /** No name could be read: the roll was asked for, bare answers followed, and a result was announced. */
  unnamed?: boolean;
};

/** The members a roll call names, in the order called, as far as they are identified. */
function orderOf(draft: Draft): string[] {
  const order: string[] = [];
  for (const call of draft.calls) {
    if (call.memberId !== null && !order.includes(call.memberId)) order.push(call.memberId);
  }
  return order;
}

/**
 * Decide who an unrecognisable name is from the calling order. Clerks read from a list, so the order
 * of one roll call tells where a name falls in another. A name is assigned only when exactly one member
 * fits its place, or when a weak spelling match and the place agree.
 */
function resolveByOrder(draft: Draft, references: string[][], roster: Member[], answeredNearby: Set<string> | null, answeredAround: Set<string> | null = answeredNearby): void {
  // A place in the order can only be given to a member who is taking part: one who answered in the
  // roll call next to this one. A member who has not been answering is not assumed to be back.
  const takingPart = (memberId: string) => answeredNearby === null || answeredNearby.has(memberId);
  const identified = new Set<string>();
  for (const call of draft.calls) if (call.memberId !== null) identified.add(call.memberId);

  // "Alvidrez. Zorbit. Gonzalez Gutierrez. Aye.": one word after a name, with no answer anywhere, may be
  // that member's garbled answer or the next member's garbled name. When the calling order has exactly
  // one member due at that place who is not otherwise called, it is the name: two calls, neither answered.
  for (let index = 0; index < draft.calls.length; index++) {
    const call = draft.calls[index];
    if (call.memberId === null || call.answer !== null || call.unclear === null || call.unclearAt === null || call.unsure) continue;
    const next = index + 1 < draft.calls.length ? draft.calls[index + 1] : null;
    if (next !== null && next.memberId === null) continue;
    for (const reference of references) {
      const p = reference.indexOf(call.memberId);
      const q = next === null ? reference.length : reference.indexOf(next.memberId as string);
      if (p < 0 || q < 0 || p >= q) continue;
      const between = reference.slice(p + 1, q).filter((id) => !identified.has(id));
      if (between.length === 1 && takingPart(between[0])) {
        const lost = blankCall(call.unclearAt, call.unclearAt + 1, call.unclear);
        lost.memberId = between[0];
        lost.matchedBy = "position";
        call.unclear = null;
        call.unclearAt = null;
        draft.calls.splice(index + 1, 0, lost);
        identified.add(between[0]);
        index++;
      }
      break;
    }
  }

  resolveRuns(draft, references, identified, answeredAround);

  const openCalls = draft.calls.filter((call) => call.memberId === null);
  for (let index = 0; index < draft.calls.length; index++) {
    const call = draft.calls[index];
    if (call.memberId !== null) continue;
    // A name out of turn is given a place only once the member it sounds like is accounted for in
    // this roll call. Until then it may be theirs, and it stays nobody's.
    if (call.outOfTurn !== undefined && !identified.has(call.outOfTurn)) continue;
    let before: string | null = null;
    let after: string | null = null;
    let lo = index - 1;
    while (lo >= 0 && draft.calls[lo].memberId === null) lo--;
    if (lo >= 0) before = draft.calls[lo].memberId;
    let hi = index + 1;
    while (hi < draft.calls.length && draft.calls[hi].memberId === null) hi++;
    if (hi < draft.calls.length) after = draft.calls[hi].memberId;
    const openHere = hi - lo - 1;

    // A weak spelling match to someone already answered for in this roll call says nothing.
    if (call.leaning !== null && identified.has(call.leaning)) call.leaning = null;
    let decided: string | null = null;
    let by: "name" | "position" = "position";
    let anyUsable = false;
    let contradicted = false;
    for (const reference of references) {
      const p = before === null ? -1 : reference.indexOf(before);
      const q = after === null ? reference.length : reference.indexOf(after);
      if ((before !== null && p < 0) || (after !== null && q < 0) || p >= q) continue;
      anyUsable = true;
      const between = reference.slice(p + 1, q).filter((id) => !identified.has(id));
      if (call.leaning !== null && reference.includes(call.leaning) && !between.includes(call.leaning)) contradicted = true;
      if (between.length === 0) continue;
      if (call.leaning !== null && between.includes(call.leaning)) {
        decided = call.leaning;
        by = "name";
      } else if (between.length === 1 && openHere === 1 && !(call.leaning !== null && call.score >= 0.6) && takingPart(between[0])) {
        decided = between[0];
        by = "position";
      }
      break;
    }
    if (decided === null && call.leaning !== null && !call.orphan && !contradicted && !identified.has(call.leaning)) {
      // A weak spelling match that no calling order speaks against.
      decided = call.leaning;
      by = "name";
    }
    if (decided === null && !anyUsable && !call.orphan && openCalls.length === 1) {
      // No order to go by, but only one seated member is unaccounted for.
      const uncalled = roster.filter((member) => !identified.has(member.id));
      if (uncalled.length === 1 && takingPart(uncalled[0].id)) decided = uncalled[0].id;
    }
    if (decided !== null) {
      call.memberId = decided;
      call.matchedBy = by;
      identified.add(decided);
    }
  }
}

/**
 * "Gilmore? Sawyer? Aye. Aye. Flynn?": two names, then two answers. calls.ts reads the second answer as
 * the first name's. It may as well be the answer of the member the clerk called next, whose name was
 * not written: the calling order says whether there is one. When a member who has been answering is
 * due between the second name and the next call, and is called nowhere in this roll call, the second
 * answer goes back to being an answer with no name, to be placed by the calling order or left alone,
 * and the first name is a call nobody answered.
 */
function unshareAnswers(draft: Draft, references: string[][], answering: Set<string> | null): void {
  const calls = draft.calls;
  const identified = new Set<string>();
  for (const call of calls) if (call.memberId !== null) identified.add(call.memberId);
  for (let index = 0; index + 1 < calls.length; index++) {
    const first = calls[index];
    const second = calls[index + 1];
    if (!first.shared || first.answer === null || first.answerFrom === null || second.memberId === null) continue;
    let after: string | null = null;
    for (let k = index + 2; k < calls.length && after === null; k++) after = calls[k].memberId;
    let due: string[] = [];
    for (const order of references) {
      const p = order.indexOf(second.memberId);
      const q = after === null ? order.length : order.indexOf(after);
      if (p < 0 || q < 0 || p >= q) continue;
      due = order.slice(p + 1, q).filter((id) => !identified.has(id) && (answering === null || answering.has(id)));
      break;
    }
    if (due.length === 0) continue;
    const loose = blankCall(first.answerFrom, first.answerFrom, "");
    loose.orphan = true;
    loose.answer = first.answer;
    loose.heard = first.heard;
    loose.answerFrom = first.answerFrom;
    loose.answerTo = first.answerTo;
    first.answer = null;
    first.heard = null;
    first.answerFrom = null;
    first.answerTo = null;
    first.shared = false;
    calls.splice(index + 2, 0, loose);
  }
}

/** Where the member stands in one calling order against the calls before and after: in place, out of place, or (null) the order cannot say. */
function inPlace(order: string[], memberId: string, before: string | null, after: string | null): boolean | null {
  const at = order.indexOf(memberId);
  if (at < 0) return null;
  const p = before === null ? -1 : order.indexOf(before);
  const q = after === null ? -1 : order.indexOf(after);
  if (p < 0 && q < 0) return null;
  return (p < 0 || p < at) && (q < 0 || at < q);
}

/**
 * A name out of turn. A clerk reads the roll from a list, and the roll calls of one meeting go down it
 * the same way. A name that sounds like one member, heard at the place where the list has another
 * member who is called nowhere else in this roll call, is as likely that other member's name written
 * wrongly as the first member called out of turn. The words do not say which, and a vote given to the
 * wrong one of them is a wrong vote: the call is taken as nobody's, and its answer with it.
 *
 * `earlier` and `later` are the calling orders of the roll calls before and after this one, nearest
 * first. The nearest on each side that has the member and one of the calls beside this one is asked.
 * The name is out of turn only when neither has the member at this place, which lets through a change
 * of order that lasts: the presiding member called last from here on, a member on the phone first.
 *
 * Refused, and the call stays the member's: nobody else is due at this place who has been answering
 * (a member called again after everybody else; the chair called last while the president is away).
 * One more case is withdrawn: the member also answered at their own place in this roll call, and this
 * call says something else (another answer, or a vote on particular items). A second call that says
 * the same is the clerk calling the member twice, and stays.
 */
function withdrawNamesOutOfTurn(draft: Draft, earlier: string[][], later: string[][], answering: Set<string> | null, roster: Member[], words: Word[]): void {
  const calls = draft.calls;
  const identified = new Set<string>();
  for (const call of calls) if (call.memberId !== null) identified.add(call.memberId);
  const nearest = (orders: string[][], memberId: string, before: string | null, after: string | null): boolean | null => {
    for (const order of orders) {
      const verdict = inPlace(order, memberId, before, after);
      if (verdict !== null) return verdict;
    }
    return null;
  };
  const neighbours = (index: number, memberId: string): { before: string | null; after: string | null } => {
    let before: string | null = null;
    let after: string | null = null;
    for (let k = index - 1; k >= 0 && before === null; k--) if (calls[k].memberId !== null && calls[k].memberId !== memberId) before = calls[k].memberId;
    for (let k = index + 1; k < calls.length && after === null; k++) if (calls[k].memberId !== null && calls[k].memberId !== memberId) after = calls[k].memberId;
    return { before, after };
  };
  const turn = (index: number, memberId: string): boolean | null => {
    const { before, after } = neighbours(index, memberId);
    const sides = [nearest(earlier, memberId, before, after), nearest(later, memberId, before, after)];
    if (sides.some((side) => side === true)) return true;
    return sides.some((side) => side === false) ? false : null;
  };
  for (let index = 0; index < calls.length; index++) {
    const call = calls[index];
    if (call.memberId === null || call.orphan || call.falseStart || call.matchedBy === "position") continue;
    const memberId = call.memberId;
    if (turn(index, memberId) !== false) continue;
    const { before, after } = neighbours(index, memberId);
    // Who the list has at this place: between the calls on either side, called nowhere in this roll call.
    const due = new Set<string>();
    for (const orders of [earlier, later]) {
      for (const order of orders) {
        const p = before === null ? -1 : order.indexOf(before);
        const q = after === null ? order.length : order.indexOf(after);
        if ((before !== null && p < 0) || (after !== null && q < 0) || p >= q) continue;
        for (const id of order.slice(p + 1, q)) if (id !== memberId && !identified.has(id) && (answering === null || answering.has(id))) due.add(id);
        break;
      }
    }
    // The member answered at their own place as well, and this call says something else: it cannot be theirs.
    const answeredInPlace = calls.some(
      (other, k) => k !== index && other.memberId === memberId && other.answer !== null && turn(k, memberId) === true && ((call.answer !== null && call.answer !== other.answer) || call.exceptions.length > 0),
    );
    if (due.size === 0 && !answeredInPlace) continue;
    const name = roster.find((member) => member.id === memberId)?.lastName ?? memberId;
    const others = [...due].map((id) => roster.find((member) => member.id === id)?.lastName ?? id);
    draft.notes.push(
      answeredInPlace
        ? `“${call.calledAs}” at ${clock(words[call.nameFrom].s)} sounds like ${name}, who answered at their own place in the calling order and said something else there; it is not taken as ${name}'s call.`
        : `“${call.calledAs}” at ${clock(words[call.nameFrom].s)} sounds like ${name}, but it was heard at the place where the clerk calls ${others.join(" or ")}, who is called nowhere else in this roll call. It is taken as nobody's call.`,
    );
    call.memberId = null;
    call.sure = false;
    call.matchedBy = null;
    call.leaning = null;
    call.outOfTurn = memberId;
    identified.delete(memberId);
    for (const other of calls) if (other.memberId !== null) identified.add(other.memberId);
  }
}

/** Whether every member of `short` is in `long`, in the same order. */
function inOrderWithin(short: string[], long: string[]): boolean {
  let at = 0;
  for (const id of short) {
    at = long.indexOf(id, at) + 1;
    if (at === 0) return false;
  }
  return true;
}

/**
 * Two or more calls in a row that the spelling does not settle, between two members who are settled (or
 * the start or end of the roll call): "Mr. Chairman? Aye. Mr. Buckler? Aye. Ms. Gross? Aye." When the
 * calling order has exactly as many members due there as there are calls, each call is the member due
 * at its place. Every calling order that covers the gap has to agree; a weak spelling match that
 * points elsewhere stops it, and so does the same spelling twice, which is one member called again.
 *
 * A call with a title and an answer ("Mr. Buckler? Aye.") is certainly a call. Anything less (a name
 * with no title, an answer with no name before it) is given a place only when the member due there
 * answered in the roll call before or after this one: a member who has not been answering is not
 * assumed to be back.
 */
function resolveRuns(draft: Draft, references: string[][], identified: Set<string>, answeredAround: Set<string> | null): void {
  const calls = draft.calls;
  let index = 0;
  while (index < calls.length) {
    if (calls[index].memberId !== null) {
      index++;
      continue;
    }
    const lo = index - 1;
    let hi = index;
    while (hi < calls.length && calls[hi].memberId === null) hi++;
    const run = calls.slice(index, hi);
    index = hi;
    if (run.length < 2) continue;
    const before = lo >= 0 ? calls[lo].memberId : null;
    const after = hi < calls.length ? calls[hi].memberId : null;
    let due: string[] | null = null;
    let agreed = true;
    for (const reference of references) {
      const p = before === null ? -1 : reference.indexOf(before);
      const q = after === null ? reference.length : reference.indexOf(after);
      if ((before !== null && p < 0) || (after !== null && q < 0) || p >= q) continue;
      const between = reference.slice(p + 1, q).filter((id) => !identified.has(id));
      // The longest list of members due there is the one to go by; a shorter one has to fit inside it.
      if (due === null || (between.length > due.length && inOrderWithin(due, between))) due = between;
      else if (!inOrderWithin(between, due)) agreed = false;
    }
    if (due === null || !agreed || due.length !== run.length) continue;
    // The same spelling twice is one member called again ("Mr. Ronco? Aye. Mr. Ronco? Aye."), not two.
    const spellings = run.filter((call) => !call.orphan).map((call) => plain(call.calledAs));
    if (new Set(spellings).size < spellings.length) continue;
    const members: string[] = due;
    const fits = run.every((call, k) => {
      if (call.falseStart || (call.leaning !== null && call.leaning !== members[k])) return false;
      if (call.outOfTurn !== undefined && !identified.has(call.outOfTurn)) return false;
      const certain = call.hasTitle && !call.orphan && call.answer !== null;
      return certain || ((call.answer !== null || !call.orphan) && (answeredAround === null || answeredAround.has(members[k])));
    });
    if (!fits) continue;
    run.forEach((call, k) => {
      call.memberId = members[k];
      // A weak spelling match that the place confirms is a match by name, as it is for a single call.
      call.matchedBy = call.leaning === members[k] ? "name" : "position";
      identified.add(members[k]);
    });
  }
}

/** Keep one call per member. A member called twice (a correction, a repeat) keeps the call that was answered. */
function mergeRepeats(draft: Draft, roster: Member[]): void {
  const byMember = new Map<string, ParsedCall[]>();
  for (const call of draft.calls) {
    if (call.memberId === null) continue;
    const list = byMember.get(call.memberId) ?? [];
    list.push(call);
    byMember.set(call.memberId, list);
  }
  const drop = new Set<ParsedCall>();
  for (const [memberId, list] of byMember) {
    if (list.length < 2) continue;
    const name = roster.find((m) => m.id === memberId)?.lastName ?? memberId;
    const answered = list.filter((call) => call.answer !== null);
    let keep: ParsedCall;
    if (answered.length === 0) {
      keep = list[list.length - 1];
    } else {
      keep = answered[answered.length - 1];
      const kinds = new Set(answered.map((call) => call.answer));
      if (kinds.size > 1) {
        // Two different answers were heard for one member. Neither is taken.
        keep.unclear = answered.map((call) => (call.heard ?? "").replace(/[.,;:?!]+$/, "")).join(" / ");
        keep.unclearAt = keep.answerFrom;
        keep.answer = null;
        keep.heard = null;
        draft.notes.push(`${name} was called more than once and the answers differ.`);
      } else {
        draft.notes.push(`${name} was called more than once; the answers agree.`);
      }
    }
    for (const call of list) {
      if (call === keep) continue;
      for (const exception of call.exceptions) keep.exceptions.push(exception);
      drop.add(call);
    }
  }
  draft.calls = draft.calls.filter((call) => !drop.has(call));
}

/** Why a member is absent who was called and gave no answer: what the tab says. */
export const NOT_CALLED_AGAIN = "The clerk called this member and no answer came. The count the clerk announced is complete without them, and the clerk did not call them again in any later roll call of the meeting.";

/**
 * A member who is called in a vote, from whom nothing comes back, and without whom the announced count
 * is complete, may have left, or may have voted on the side that was not counted aloud without the
 * transcript catching it. What the clerk does next tells the two apart. A clerk calls every member who
 * is in the room; a member she never calls again, in one or more later roll calls, is a member she took
 * as gone at that unanswered call. That member is absent in it.
 *
 * Refused, and left blank as before: a member called in any later roll call (they stepped out, or
 * their answer was lost); a meeting with no later roll call; a count that is not complete without the
 * member, or was heard two ways, or was not announced; and a later roll call whose own count needs a
 * vote nobody was heard to give, since there a name may have been lost and "not called" is not the
 * clerk's doing.
 */
function absentWhenNotCalledAgain(words: Word[], roster: Member[], rollCalls: RollCall[], evidenceAll: Evidence[][], settledAll: Settled[][], callOfAll: (number | null)[][]): void {
  for (let d = 0; d + 1 < rollCalls.length; d++) {
    if (rollCalls[d].kind !== "vote") continue;
    roster.forEach((member, m) => {
      const settled = settledAll[d][m];
      const index = callOfAll[d][m];
      if (index === null || evidenceAll[d][m].kind !== "silent" || settled.vote !== null || settled.fullWithout !== true) return;
      for (let k = d + 1; k < rollCalls.length; k++) {
        if (callOfAll[k][m] !== null || settledAll[k][m].vote !== "absent") return;
      }
      settledAll[d][m] = { vote: "absent", settledBy: "not-called-again", blank: null, why: NOT_CALLED_AGAIN };
      const call = rollCalls[d].calls[index];
      rollCalls[d].problems.push(`${member.lastName} was called at ${clock(words[Math.min(call.name.from, words.length - 1)].s)} and did not answer. The count is complete without them and the clerk did not call them again, so they are taken as absent.`);
    });
  }
}

/** The whole reading of a meeting's roll calls, with what is needed to turn them into decisions. */
export type Analysis = {
  tok: Tokens;
  names: NameIndex;
  roster: Member[];
  rollCalls: RollCall[];
  /** Per roll call, one entry per roster member in roster order: what the words alone show. */
  evidence: Evidence[][];
  /** Per roll call, one entry per roster member: the vote after the announced count is taken into account. */
  settled: Settled[][];
  /** Per roll call, per roster member: the position of their call in `calls`, or null. */
  callOf: (number | null)[][];
};

const analysisCache = new WeakMap<Word[], { signature: string; analysis: Analysis }>();

/** What about a roster changes the reading: who is seated and how their names are spelled. */
function rosterSignature(roster: Member[], words: Word[]): string {
  return `${fingerprint(words)}#${roster.map((member) => `${member.id}|${member.lastName}|${(member.aliases ?? []).join(",")}`).join(";")}`;
}

/** The counts announced, with what count.ts needs to tell whether they were heard right. */
function countsOf(ann: ReadAnnouncement | null, seats: number): Counts | null {
  if (!ann) return null;
  const a = ann.announcement;
  return { ayes: a.ayes, noes: a.noes, abstain: a.abstain, excused: a.excused, absent: a.absent, present: a.present, repeated: a.repeated === true, seats };
}

function participated(vote: Answer | null): boolean {
  return vote === "aye" || vote === "no" || vote === "abstain" || vote === "recused" || vote === "present";
}

export function analyse(words: Word[], roster: Member[]): Analysis {
  const signature = rosterSignature(roster, words);
  const cached = analysisCache.get(words);
  if (cached && cached.signature === signature) return cached.analysis;

  const tok = tokenize(words);
  const names = nameIndex(roster);
  const groups = clusterPairs(tok, findPairs(tok, names));

  // 1. Where each roll call runs, and its calls as the words alone give them.
  const drafts: Draft[] = [];
  let floor = 0;
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    const ceiling = g + 1 < groups.length ? groups[g + 1][0].nameAt : words.length;
    const start = firstAnswerAfterTheRoll(tok, firstCallInTail(tok, names, extendBack(tok, names, group[0].nameAt, floor), floor), floor);
    const lastAnswer = group[group.length - 1].answerAt;
    const afterLast = STATED_WORDS.has(tok.plain[lastAnswer]) ? Math.min(sentenceEnd(tok, lastAnswer), ceiling) : lastAnswer + 1;
    const end = extendForward(tok, names, afterLast, ceiling);
    const parsed = parseCalls(tok, names, start, end);
    if (parsed.calls.length === 0) continue;
    drafts.push({ start, end, firstAt: start, calls: parsed.calls, strays: parsed.strays, ann: null, leadFrom: start, notes: [] });
    floor = end;
  }
  // 1b. Roll calls with no names: the roll is asked for, bare answers follow, a result is announced.
  for (const bare of findUnnamedRollCalls(tok, names, drafts)) {
    drafts.push({ start: bare.from, end: bare.to, firstAt: bare.from, calls: [], strays: [], ann: null, leadFrom: bare.from, notes: [NO_NAMES], unnamed: true });
  }
  drafts.sort((x, y) => x.start - y.start);

  // 2. The announcement after each, and the words that introduce it.
  for (let d = 0; d < drafts.length; d++) {
    const draft = drafts[d];
    const limit = d + 1 < drafts.length ? drafts[d + 1].start : words.length;
    draft.ann = readAnnouncement(tok, names, draft.end, limit);
  }
  for (let d = 0; d < drafts.length; d++) {
    const previous = d > 0 ? drafts[d - 1] : null;
    const lower = previous ? (previous.ann ? Math.max(previous.end, previous.ann.announcement.span.to) : previous.end) : 0;
    drafts[d].leadFrom = findLead(tok, drafts[d].firstAt, Math.min(lower, drafts[d].firstAt));
  }
  // A roll call "on the postponement" of an item: its result is said as "has been postponed".
  for (let d = 0; d < drafts.length; d++) {
    const read = drafts[d].ann;
    if (!read || read.announcement.result !== null) continue;
    if (!/\bpostpone(ment)?\b/i.test(textOf(words, Math.min(drafts[d].leadFrom, drafts[d].start), drafts[d].start))) continue;
    const limit = d + 1 < drafts.length ? drafts[d + 1].start : words.length;
    const outcome = postponementResult(tok, read.announcement.span.to, limit);
    if (!outcome) continue;
    const span = spanOf(words, read.announcement.span.from, outcome.to);
    read.announcement = { ...read.announcement, result: outcome.result, resultWords: outcome.words, span, text: textOf(words, span.from, span.to) };
  }

  // 3. Names the spelling did not settle: use the calling order, nearest roll call first. Two passes,
  //    so a name settled late in the meeting can help an earlier roll call.
  for (let pass = 0; pass < 2; pass++) {
    for (let d = 0; d < drafts.length; d++) {
      const others = drafts
        .map((draft, index) => ({ index, order: orderOf(draft) }))
        .filter((other) => other.index !== d && other.order.length >= MIN_PAIRS)
        .sort((x, y) => Math.abs(x.index - d) - Math.abs(y.index - d) || x.index - y.index);
      // Who answered in the roll call before this one (or, for the first, the one after). A roll call
      // with no names says nothing about who answered, so the one beyond it is asked.
      const named = (index: number, step: number): Draft | null => {
        for (let k = index; k >= 0 && k < drafts.length; k += step) if (!drafts[k].unnamed) return drafts[k];
        return null;
      };
      const neighbour = named(d - 1, -1) ?? named(d + 1, 1);
      // For a run of calls the spelling does not settle: who answered in the roll call on either side.
      const answering = (draft: Draft | null) => (draft ? draft.calls.filter((call) => call.memberId !== null && call.answer !== null && call.answer !== "absent" && call.answer !== "excused").map((call) => call.memberId as string) : []);
      const sides = [named(d - 1, -1), named(d + 1, 1)].filter((side): side is Draft => side !== null);
      const answeredAround = sides.length > 0 ? new Set(sides.flatMap((side) => answering(side))) : null;
      const answeredNearby = neighbour ? new Set(neighbour.calls.filter((call) => call.memberId !== null && call.answer !== null && call.answer !== "absent" && call.answer !== "excused").map((call) => call.memberId as string)) : null;
      const ordersOf = (list: { index: number; order: string[] }[]) => list.map((other) => other.order);
      unshareAnswers(drafts[d], ordersOf(others), answeredAround);
      withdrawNamesOutOfTurn(
        drafts[d],
        ordersOf(others.filter((other) => other.index < d)),
        ordersOf(others.filter((other) => other.index > d)),
        answeredAround,
        roster,
        words,
      );
      resolveByOrder(
        drafts[d],
        others.map((other) => other.order),
        roster,
        answeredNearby,
        answeredAround,
      );
    }
  }
  // A spelling that was tied to a member somewhere in the meeting names that member everywhere in it.
  const learned = new Map<string, string | null>();
  for (const draft of drafts) {
    for (const call of draft.calls) {
      if (call.memberId === null || call.orphan || call.calledAs.length === 0) continue;
      const key = plain(call.calledAs);
      // An office word in a name's place ("Mr. Chairman?") is not a spelling of anybody.
      if (isTitle(key)) continue;
      const known = learned.get(key);
      learned.set(key, known === undefined || known === call.memberId ? call.memberId : null);
    }
  }
  for (const draft of drafts) {
    const present = new Set(draft.calls.map((call) => call.memberId).filter((id): id is string => id !== null));
    for (const call of draft.calls) {
      if (call.memberId !== null || call.orphan || call.outOfTurn !== undefined) continue;
      const memberId = learned.get(plain(call.calledAs));
      if (memberId && !present.has(memberId)) {
        call.memberId = memberId;
        call.matchedBy = "name";
        present.add(memberId);
      }
    }
  }

  // Who the clerk called at least once, in any roll call of the meeting. A roster can list somebody who
  // was not seated yet on the day, or whose name the transcript never has: nothing is stated for them.
  const calledSomewhere = new Set<string>();
  for (const draft of drafts) for (const call of draft.calls) if (call.memberId !== null) calledSomewhere.add(call.memberId);

  // 4. One call per member; then check against the announced count.
  const rollCalls: RollCall[] = [];
  const evidenceAll: Evidence[][] = [];
  const settledAll: Settled[][] = [];
  const callOfAll: (number | null)[][] = [];
  for (let d = 0; d < drafts.length; d++) {
    const draft = drafts[d];
    for (const call of draft.calls) {
      if (call.orphan && call.memberId === null) {
        draft.notes.push(`An answer (“${(call.heard ?? "").replace(/[.,;:?!]+$/, "")}”) was heard at ${clock(words[call.nameFrom].s)} with no name before it.`);
      }
    }
    // Answers that belong to nobody: no name before them, or a name that matched no one.
    const unowned = draft.calls.some((call) => call.memberId === null && (call.answer !== null || call.unsure));
    draft.calls = draft.calls.filter((call) => !(call.orphan && call.memberId === null));
    mergeRepeats(draft, roster);

    const answers = draft.calls.map((call) => call.answer).filter((answer): answer is Answer => answer !== null);
    const voting = answers.filter((answer) => isAyeOrNo(answer) || answer === "abstain" || answer === "recused").length;
    const attending = answers.filter((answer) => answer === "present").length;
    const kind: "attendance" | "vote" = attending > voting ? "attendance" : "vote";
    // "Aye, here." answers the opening roll call. In a vote it settles nothing: the words stay as what
    // was heard, and only the announced count can say how the member voted.
    if (kind === "vote") {
      for (const call of draft.calls) {
        if (!call.putRight || call.answer === null) continue;
        call.unclear = (call.heard ?? "").replace(/[.,;:?!]+$/, "");
        call.unclearAt = call.answerFrom;
        call.answer = null;
        call.heard = null;
        call.answerFrom = null;
        call.answerTo = null;
      }
    }

    const callOf: (number | null)[] = roster.map((member) => {
      const index = draft.calls.findIndex((call) => call.memberId === member.id);
      return index < 0 ? null : index;
    });
    // A member is expected in this roll call when they took part in the last roll call that says
    // anything about them: they answered (whatever the count later made of the answer), or the count
    // settled that they voted. A roll call in which their name was not heard and their vote was left
    // blank says nothing about them, so the one before it is asked. Otherwise a member the transcript
    // lost in one roll call would be taken as gone in the next, and printed absent. A member who was
    // called and from whom nothing came back is, as before, not expected in the next.
    const tookPart = (m: number): boolean => {
      for (let k = d - 1; k >= 0; k--) {
        const before = evidenceAll[k][m];
        if (before.kind === "unclear") return true;
        if (before.kind === "heard") return before.answer !== "absent" && before.answer !== "excused";
        const vote = settledAll[k][m].vote;
        if (vote !== null) return participated(vote);
        if (before.kind === "silent") return false;
      }
      return true;
    };
    // A clerk calls every member who is in the room. A member whose name is missing from one roll call
    // and whom she calls in the next was in the room, and the name was lost; so one missing name does
    // not make a member absent. It takes the name missing from the next roll call with names as well
    // or, in the last roll call of the meeting, from the one before it (or the member's absence
    // already settled there).
    const withNames = (from: number, step: number): number | null => {
      for (let k = from; k >= 0 && k < drafts.length; k += step) if (!drafts[k].unnamed) return k;
      return null;
    };
    const stillCalled = (m: number): boolean => {
      // "Councilmember Fife is excused" names the member and says she is not there: not a call to her.
      const calledIn = (k: number) => drafts[k].calls.some((call) => call.memberId === roster[m].id && call.answer !== "excused" && call.answer !== "absent");
      const next = withNames(d + 1, 1);
      if (next !== null) return calledIn(next);
      const previous = withNames(d - 1, -1);
      if (previous === null || !calledIn(previous)) return false;
      const there = settledAll[previous][m].vote;
      return there !== "absent" && there !== "excused";
    };
    const evidence: Evidence[] = roster.map((member, m) => {
      const index = callOf[m];
      // Never called in the whole meeting: not somebody the count can be short of.
      if (index === null && !calledSomewhere.has(member.id)) return { kind: "not-called", expected: false, unowned };
      // In a roll call with no names nobody was heard being called, so nobody's absence from it says
      // anything: every seated member may have answered. The count then settles a vote only when it
      // needs them all ("9 ayes" of nine seated), and nobody is printed absent for not being named.
      if (index === null && draft.unnamed) return { kind: "not-called", expected: true, unowned };
      if (index === null) return { kind: "not-called", expected: tookPart(m) || stillCalled(m), unowned };
      const call = draft.calls[index];
      if (call.answer !== null) return { kind: "heard", answer: call.answer, word: call.heard, source: "call" };
      if (call.unclear !== null) return { kind: "unclear", word: call.unclear, lean: call.unsure ? answerOf(call.unclear) : soundsLike(call.unclear), unsure: call.unsure };
      return { kind: "silent" };
    });
    const counts = countsOf(draft.ann, roster.length);
    // A count heard two ways was not said twice the same: each way gives a vote only if it adds up to every seat.
    const alternatives = draft.ann ? draft.ann.alternatives.map((each) => ({ ...each, repeated: false, seats: roster.length })) : [];
    const settled = alternatives.length > 1 ? settleUnderEach(evidence, alternatives, kind) : kind === "attendance" ? settleAttendance(evidence, counts ? counts.present : null) : settleVotes(evidence, counts);

    // "7 ayes, 1 no. Gallo.": the clerk names the member. That settles a blank, and is checked against a heard answer.
    for (const naming of draft.ann?.named ?? []) {
      for (const memberId of naming.memberIds) {
        const m = roster.findIndex((member) => member.id === memberId);
        if (m < 0) continue;
        if (settled[m].vote === null && evidence[m].kind !== "heard") settled[m] = { vote: naming.answer, settledBy: "count", blank: null };
        else if (settled[m].vote !== null && settled[m].vote !== naming.answer) {
          draft.notes.push(`The clerk named ${roster[m].lastName} with the ${naming.answer} votes, but the answer heard was “${settled[m].vote}”.`);
        }
      }
    }

    // In a roll call with no names the count gives a vote only to a member who has been answering. One
    // who was away at the roll calls around it may have come back, and one misheard number ("9 ayes"
    // for 8) would otherwise put a vote in their mouth.
    if (draft.unnamed) {
      settled.forEach((one, m) => {
        if (one.vote !== null && one.settledBy === "count" && !tookPart(m) && !stillCalled(m)) {
          settled[m] = { vote: null, settledBy: null, blank: "No name could be read in this roll call. The count the clerk announced needs every seat, but this member had not been answering in the roll calls around it, so whether they were back is not known." };
        }
      });
    }
    // In a roll call with no names, a blank says so: the answers were heard and belong to nobody.
    if (draft.unnamed) {
      const told = counts && (counts.ayes !== null || counts.noes !== null) ? `The clerk announced ${[counts.ayes !== null ? `${counts.ayes} ayes` : "", counts.noes !== null ? `${counts.noes} noes` : ""].filter(Boolean).join(" and ")}, which does not say whose they were.` : "No count was announced either.";
      settled.forEach((one, m) => {
        if (one.vote === null) settled[m] = { vote: null, settledBy: null, blank: `No name could be read in this roll call, so the answers heard in it cannot be given to any member. ${told}` };
      });
    }

    // A member whose name is in no roll call of the meeting gets no vote, whatever the count would
    // make of them: not "absent" either, which would say they were expected. Unless the clerk counts
    // them: "6 ayes and 2 excused", with one member heard to be excused and one seated member never
    // called, says that member is the other one excused.
    const never = roster.map((member, m) => (calledSomewhere.has(member.id) ? -1 : m)).filter((m) => m >= 0);
    if (never.length > 0) {
      const told = counts !== null && (counts.excused !== null || counts.absent !== null) ? (counts.excused ?? 0) + (counts.absent ?? 0) : null;
      const others = settled.filter((outcome, m) => !never.includes(m) && (outcome.vote === "excused" || outcome.vote === "absent")).length;
      const counted = kind === "vote" && alternatives.length <= 1 && told !== null && told - others === never.length && counts !== null && heardRight(counts, evidence.filter((e) => e.kind === "not-called" && !e.expected && !e.unowned).length);
      for (const m of never) settled[m] = counted ? { vote: counts !== null && counts.excused !== null ? "excused" : "absent", settledBy: "count", blank: null } : { vote: null, settledBy: null, blank: NEVER_CALLED };
    }

    const problems: string[] = [];
    const calls: Call[] = draft.calls.map((call) => {
      const m = call.memberId === null ? -1 : roster.findIndex((member) => member.id === call.memberId);
      const outcome = m >= 0 ? settled[m] : null;
      const name = m >= 0 ? roster[m].lastName : null;
      const at = clock(words[Math.min(call.nameFrom, words.length - 1)].s);
      let answer: Answer | null = call.answer;
      let settledBy: "heard" | "count" | null = call.answer !== null ? "heard" : null;
      if (call.answer === null && outcome && outcome.vote !== null && outcome.settledBy === "count") {
        answer = outcome.vote;
        settledBy = "count";
      }
      if (call.memberId === null) problems.push(`“${call.calledAs}” at ${at} matched nobody on the roster.`);
      else if (call.matchedBy === "position") {
        problems.push(call.orphan ? `An answer at ${at} had no name before it; by the calling order it is ${name}'s.` : `“${call.calledAs}” at ${at} was taken as ${name} from the calling order.`);
      }
      if (call.answer === null && call.memberId !== null) {
        if (call.unclear !== null && call.unsure) problems.push(`Speech models disagreed about ${name}'s answer at ${at} (the transcript has “${call.unclear}”).`);
        else if (call.unclear !== null) problems.push(`“${call.unclear}” was heard where ${name}'s answer should be, at ${at}.`);
        else problems.push(`No answer was heard after “${call.calledAs}” at ${at}.`);
      }
      const exceptions: Exception[] = call.memberId === null ? [] : call.exceptions.map((exception) => ({ memberId: call.memberId as string, answer: exception.answer, refs: exception.refs, evidence: spanOf(words, exception.from, exception.to), saidBy: "member" as const }));
      return {
        memberId: call.memberId,
        calledAs: call.calledAs,
        matchedBy: call.memberId === null ? null : (call.matchedBy ?? "name"),
        name: spanOf(words, call.nameFrom, call.nameTo),
        answer,
        heard: call.heard ?? call.unclear,
        answerSpan: call.answerFrom !== null && call.answerTo !== null ? spanOf(words, call.answerFrom, call.answerTo) : call.unclearAt !== null ? spanOf(words, call.unclearAt, call.unclearAt + 1) : null,
        settledBy,
        exceptions,
      };
    });
    for (const note of draft.notes) problems.push(note);
    if (!draft.ann) problems.push("No count or result was heard after the last answer.");
    else if (kind === "vote" && draft.ann.announcement.ayes === null && draft.ann.announcement.noes === null && draft.ann.announcement.byRef.length === 0) {
      problems.push("A result was announced without a count of ayes or noes.");
    }
    const heardAyes = evidence.filter((e) => e.kind === "heard" && e.answer === "aye").length;
    const heardNoes = evidence.filter((e) => e.kind === "heard" && e.answer === "no").length;
    if (kind === "vote" && counts && !draft.unnamed) {
      if (counts.ayes !== null && counts.ayes !== settled.filter((s) => s.vote === "aye").length) {
        problems.push(`The clerk announced ${counts.ayes} ayes; ${heardAyes} were heard.`);
      }
      if (counts.noes !== null && counts.noes !== settled.filter((s) => s.vote === "no").length) {
        problems.push(`The clerk announced ${counts.noes} noes; ${heardNoes} were heard.`);
      }
    }

    const firstName = draft.calls.length > 0 ? draft.calls[0].nameFrom : draft.start;
    const leadFrom = Math.min(draft.leadFrom, draft.start);
    const { noted, partial, unread }: NotesRead = kind === "vote" ? readNotes(tok, names, leadFrom, draft.start) : { noted: [], partial: [], unread: [] };
    for (const span of unread) problems.push(`The motion notes a vote in words that could not be read: “${textOf(words, span.from, span.to)}”.`);
    for (const note of partial) problems.push(`The motion notes a vote on ${note.refs.join(", ")} in words that do not settle whose it is: “${textOf(words, note.evidence.from, note.evidence.to).replace(/[.,;:?!]+$/, "")}”.`);
    // A vote is sometimes noted after the roll call: "Noting Council Member Fife's no on item 6.33 as
    // well." The words from the last answer to the end of the announcement are read by the same rules.
    if (kind === "vote" && draft.end < words.length) {
      const nextLead = d + 1 < drafts.length ? Math.min(drafts[d + 1].leadFrom, drafts[d + 1].start) : words.length;
      // The announcement as read stops after the count when its sentence runs on ("…6 ayes, noting
      // Council Member Fife's no on item 6.33"); the rest of that sentence is read for notes too.
      let announcedTo = draft.ann ? Math.max(draft.end, draft.ann.announcement.span.to) : sentenceEnd(tok, Math.min(words.length - 1, draft.end + UNANNOUNCED - 1));
      if (draft.ann && announcedTo < words.length && announcedTo > 0 && !tok.end[announcedTo - 1]) announcedTo = sentenceEnd(tok, announcedTo);
      const afterTo = Math.min(nextLead, Math.max(draft.end, announcedTo));
      if (afterTo > draft.end) {
        const answers = new Map<string, Answer>();
        for (const call of draft.calls) if (call.memberId !== null && call.answer !== null) answers.set(call.memberId, call.answer);
        const late = readNotes(tok, names, draft.end, afterTo, { answers });
        for (const exception of late.noted) noted.push(exception);
        for (const note of late.partial) {
          partial.push(note);
          problems.push(`After the roll call a vote on ${note.refs.join(", ")} is noted in words that do not settle whose it is: “${textOf(words, note.evidence.from, note.evidence.to).replace(/[.,;:?!]+$/, "")}”.`);
        }
        for (const span of late.unread) {
          unread.push(span);
          problems.push(`After the roll call a vote is noted in words that could not be read: “${textOf(words, span.from, span.to)}”.`);
        }
      }
    }
    if (kind === "vote") {
      for (const stray of draft.strays) {
        unread.push(spanOf(words, stray.from, stray.to));
        problems.push(`A vote on particular items is stated at ${clock(words[stray.from].s)}, and it is not clear which member is speaking: “${textOf(words, stray.from, stray.to)}”.`);
      }
    }
    for (const note of draft.ann?.notes ?? []) problems.push(note);
    const rollCall: RollCall = {
      index: rollCalls.length,
      kind,
      span: spanOf(words, firstName, draft.end),
      lead: spanOf(words, leadFrom, draft.start),
      leadText: textOf(words, leadFrom, draft.start),
      calls,
      notCalled: roster.filter((_, m) => callOf[m] === null).map((member) => member.id),
      announcement: draft.ann ? draft.ann.announcement : null,
      exceptions: noted,
      problems,
    };
    if (partial.length > 0) rollCall.partialNotes = partial;
    if (unread.length > 0) rollCall.unreadNotes = unread;
    rollCalls.push(rollCall);
    evidenceAll.push(evidence);
    settledAll.push(settled);
    callOfAll.push(callOf);
  }

  absentWhenNotCalledAgain(words, roster, rollCalls, evidenceAll, settledAll, callOfAll);

  const analysis: Analysis = { tok, names, roster, rollCalls, evidence: evidenceAll, settled: settledAll, callOf: callOfAll };
  analysisCache.set(words, { signature, analysis });
  return analysis;
}

/**
 * Find every roll call in a meeting: attendance and votes. Each name is matched to the roster, each
 * answer is read, the announcement after the last answer is parsed, and anything that did not read
 * cleanly is noted in `problems`.
 */
export function findRollCalls(words: Word[], roster: Member[]): RollCall[] {
  return analyse(words, roster).rollCalls;
}
