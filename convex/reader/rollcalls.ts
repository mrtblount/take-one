// Finding every roll call in a meeting and reading it: who was called, what each member answered,
// and what was announced afterwards.
//
// A roll call is recognised by its shape: several seated members' names, each followed at once by an
// answer. Voice votes ("All in favor say aye. Aye.") have no names, and debate has names without answers.

import type { Answer, Call, Exception, Member, RollCall, Word } from "./types";
import { answerOf, isAyeOrNo, soundsLike } from "./answers";
import { countAt, postponementResult, readAnnouncement, resultIn, type ReadAnnouncement } from "./announcement";
import { acceptable, answerRemark, blankCall, firstPersonClauseAt, isAnswerSentence, ownCarveAt, ownStatement, parseCalls, strayItems, tryCall, type ParsedCall } from "./calls";
import { settleAttendance, settleUnderEach, settleVotes, type Counts, type Evidence, type Settled } from "./count";
import { isTitle, matchName, nameIndex, type NameIndex } from "./names";
import { readNotes, saidOtherwiseAfter, type NotesRead } from "./noted";
import { clock, fingerprint, plain, sentenceEnd, spanOf, startsSentence, textOf, tokenize, type Tokens } from "./text";
import { on } from "./switches";
import { asksForTheRoll, findUnnamedRollCalls } from "./unnamed";

/** How a speech model writes "aye" when it does not write "aye". */
const WRITTEN_FOR_AYE = new Set(["i", "eye", "ay"]);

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

/** Why a member is absent whom the clerk names in no roll call of the meeting: what the tab says. */
export const NAMED_IN_NO_ROLL_CALL =
  "This member was seated on the day of the meeting. The clerk named them in no roll call of it, and the count she announced here is complete without them.";

/**
 * A member named in no roll call of the meeting.
 *
 * The reader is handed the members seated on the meeting's own day (roster.ts), so a member on the
 * roster is a member of the council that day, and one the clerk never names is one she passed over
 * every time: a clerk calls every member who is in the room. Such a member is absent in a vote when
 *
 *   1. the meeting has at least two roll calls with names in them, and the member is in none;
 *   2. the count the clerk announced after this roll call is complete without the member: every
 *      vote she announced is another member's, heard from them or settled on them by that count
 *      ("11 ayes", and eleven other members each with an aye);
 *   3. no answer in this roll call belongs to nobody.
 *
 * Refused, and the member is left blank as before: a meeting with one roll call, where a name may
 * simply have been lost; a roll call with no count, a count heard two ways, or a count some of whose
 * votes are nobody's yet, one of which may be this member's; a roll call with an answer nobody owns,
 * which may be theirs; a roll call with no names in it; the opening roll call, which decides nothing.
 *
 * `settled` is changed in place, for every member named in no roll call: whatever the count made of
 * them otherwise is not kept, since a member never named is not somebody a count can be short of.
 * (When the clerk counts such members herself, "6 ayes and 2 excused", the caller settles them from
 * that and does not call this.)
 */
export function namedInNoRollCall(evidence: Evidence[], settled: Settled[], counts: Counts | null, rollCallsWithNames: number, vote: boolean): void {
  // Every vote the clerk announced is some member's: as many ayes settled as she counted, and noes.
  const held = (answer: Answer) => settled.filter((outcome) => outcome.vote === answer).length;
  const announced = counts !== null && (counts.ayes !== null || counts.noes !== null);
  const complete = announced && (counts.ayes === null || counts.ayes === held("aye")) && (counts.noes === null || counts.noes === held("no"));
  evidence.forEach((entry, m) => {
    if (entry.kind !== "not-called" || entry.never !== true) return;
    const outcome = settled[m];
    const passedOver = vote && rollCallsWithNames >= 2 && entry.unowned !== true && outcome.vote === "absent" && outcome.settledBy === "not-called" && complete;
    settled[m] = passedOver ? { vote: "absent", settledBy: "not-called", blank: null, why: NAMED_IN_NO_ROLL_CALL } : { vote: null, settledBy: null, blank: NEVER_CALLED };
  });
}

function findPairs(tok: Tokens, names: NameIndex): Pair[] {
  const pairs: Pair[] = [];
  const count = tok.words.length;
  for (let i = 1; i < count; i++) {
    // "Mr. Mosley, I.": how a speech model may write "aye" when it puts the answer in the name's own
    // sentence ("I", "eye", "ay"). Such a word is an answer only there, straight after a seated member's
    // name. "Yeah" and "yep" are answers once a roll call is known, and are too common in talk to find one by.
    const plainly = answerOf(tok.words[i].w) !== null;
    if (!plainly && !WRITTEN_FOR_AYE.has(tok.plain[i])) continue;
    if (startsSentence(tok, i)) {
      if (!plainly) continue;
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

/** How far apart two pairs may be when a member was called between them and is stating their vote at length. */
const WHILE_A_MEMBER_VOTES = 4 * MAX_GAP;

/**
 * Whether the roll call is going on between two clear pairs that stand further apart than MAX_GAP:
 * straight after the earlier answer the clerk calls another member, one the roll call has not heard
 * yet, and that member answers in sentences that state their vote on particular items ("Council
 * Member Fife? I would like to register a no vote on item 6.26 due to … Otherwise, aye. Okay, in the
 * future, please do those on item 3."). Somebody voting is the roll call going on, however long they
 * take. Any other talk that long is taken, as before, to end it. The caller has checked that no
 * count, result or motion is stated in between.
 */
function aMemberIsVoting(tok: Tokens, names: NameIndex, group: Pair[], last: Pair, pair: Pair): boolean {
  if (pair.nameAt - last.answerAt > WHILE_A_MEMBER_VOTES) return false;
  const at = sentenceEnd(tok, last.answerAt);
  if (at >= pair.nameAt) return false;
  const shape = tryCall(tok, names, at, pair.nameAt);
  if (!shape || !shape.match || !shape.match.strong || shape.shape !== "bare") return false;
  const called = shape.match.memberId;
  if (called === pair.memberId || group.some((earlier) => earlier.memberId === called)) return false;
  return ownStatement(tok, names, (a, b) => readNotes(tok, names, a, b), shape.next, pair.nameAt, Math.min(tok.words.length, pair.nameAt + 12)) !== null;
}

/** How far apart two pairs may be when the roll call was left hanging on a member between them. */
const LEFT_HANGING = 300;

/**
 * Whether a roll call was left hanging between two clear pairs that stand further apart than MAX_GAP,
 * and goes on at the later one: straight after the earlier answer the clerk calls another member, one
 * the roll call has not heard yet, and what follows is that member speaking ("Councilmember Wong. And
 * can I just make a comment, actually? … Otherwise, aye. Chair Jenkins. Aye. Motion passes with a vote
 * of 8 ayes."). The caller has checked that no count, result or motion is stated in between: a roll
 * call that had ended would have been announced. The later member has not been heard either, and
 * nothing may be lost by reading the two parts as one: read together, every member of every clear
 * pair on both sides is still a call with what came back.
 */
function leftHanging(tok: Tokens, names: NameIndex, group: Pair[], last: Pair, pair: Pair): boolean {
  if (pair.nameAt - last.answerAt > LEFT_HANGING) return false;
  const at = sentenceEnd(tok, last.answerAt);
  if (at >= pair.nameAt) return false;
  const shape = tryCall(tok, names, at, pair.nameAt);
  if (!shape || !shape.match || !shape.match.strong || shape.shape !== "bare") return false;
  const called = shape.match.memberId;
  if (called === pair.memberId || group.some((earlier) => earlier.memberId === called || earlier.memberId === pair.memberId)) return false;
  const together = parseCalls(tok, names, group[0].nameAt, pair.answerAt + 1, (a, b) => readNotes(tok, names, a, b));
  const heard = (memberId: string) => together.calls.some((call) => call.memberId === memberId && (call.answer !== null || call.unclear !== null));
  return [...group, pair].every((one) => heard(one.memberId));
}

function clusterPairs(tok: Tokens, names: NameIndex, pairs: Pair[]): Pair[][] {
  const groups: Pair[][] = [];
  let current: Pair[] = [];
  for (const pair of pairs) {
    const last = current[current.length - 1];
    if (last && (hasBoundary(tok, last.answerAt + 1, pair.nameAt) || (pair.nameAt - last.answerAt > MAX_GAP && !aMemberIsVoting(tok, names, current, last, pair) && !leftHanging(tok, names, current, last, pair)))) {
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
    // "…council members: Brown, aye. Pfeiff, aye. Gallo, aye.": a name the spelling does not settle,
    // with its answer in one sentence, when a member's call written the same way ends the sentence
    // before it. The calling order says who it is.
    if (shape && shape.shape === "answer" && shape.answerAt === start - 1 && firstCallInTail(tok, names, s, floor) !== s) {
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
  // The call before this place was joined to the next by "and", so the next begins inside its sentence.
  let joined = false;
  while (end < ceiling) {
    // "No on 1123 and 1124. Aye on all other bills."
    if (answerOf(tok.words[end].w) !== null && startsSentence(tok, end) && !tok.end[end] && end + 1 < ceiling && tok.plain[end + 1] === "on") {
      end = Math.min(sentenceEnd(tok, end), ceiling);
      continue;
    }
    if (!startsSentence(tok, end) && !joined) break;
    joined = false;
    const shape = tryCall(tok, names, end, ceiling);
    if (shape && acceptable(tok, shape, ceiling)) {
      if (shape.shape === "address") return shape.next;
      if (shape.joined) {
        end = shape.next;
        joined = true;
        continue;
      }
      if (shape.shape === "stated" && shape.answerAt !== null) {
        end = Math.min(sentenceEnd(tok, shape.answerAt), ceiling);
        continue;
      }
      if (shape.shape === "answer" && shape.answerAt !== null) {
        const carve = ownCarveAt(tok, shape.answerAt + 1, ceiling);
        end = carve ? carve.to : shape.answerAt + 1;
        continue;
      }
      end = shape.next;
      // "Miss Warwick, no on 1117, and aye on the others.": the answer runs to the end of its sentence.
      if (shape.clauseFollows) {
        end = Math.min(sentenceEnd(tok, end), ceiling);
        continue;
      }
      if (end < ceiling && isAnswerSentence(tok, end)) end++;
      else if (end < ceiling) {
        // "Mr. Lavelle, President. I have to abstain on Bill 260. Aye on all other bills.": the last
        // member called answers in the first person about a named bill; what follows is read above.
        const own = firstPersonClauseAt(tok, end, ceiling);
        if (own) end = own.to;
      }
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

/** Whether the words from `from` to `to` name people and say nothing else: "Council Member Brown and Council Member Gallo." */
function onlyNames(tok: Tokens, from: number, to: number): boolean {
  if (to <= from) return false;
  for (let i = from; i < to; i++) {
    if (isTitle(tok.plain[i]) || tok.plain[i] === "and") continue;
    if (!tok.cap[i] || answerOf(tok.words[i].w) !== null) return false;
  }
  return true;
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
  // "And I believe that was a motion by Council Member Brown and Council Member Gallo." says who made
  // the motion and nothing of what it is, however many words their names and offices take.
  const bareCue = cue >= 0 && firstAt - cue < 25 && (firstAt - cueEnd <= 3 || (tok.plain[cueEnd - 1] === "by" && onlyNames(tok, cueEnd, firstAt)));
  if (cue < 0 || bareCue) {
    const reach = cue < 0 ? 40 : 60;
    while (start > floor) {
      const from = Math.max(tok.sentStart[start - 1], floor);
      if (firstAt - from > reach) break;
      start = from;
    }
  }
  // "So on the consent calendar moved by Councilmember— I forgot her. Too many pages. Councilmember
  // Fife, seconded by Councilmember Brown, noting …": the clerk breaks the motion off at the mover's
  // name and takes it up again with the name. The sentence taken so far opens with that name; the
  // motion begins where it was broken off.
  if (cue >= 0 && !bareCue && on("TAKE_ONE_MOTION_TAKEN_UP_AGAIN")) {
    const brokenOff = motionBrokenOffBefore(tok, start, floor);
    if (brokenOff >= 0) start = brokenOff;
  }
  return start;
}

/** How far back, in words and in sentences, a motion broken off at the mover's name may begin. */
const TAKEN_UP_AGAIN_WITHIN = 40;

/**
 * Where a motion begins that the clerk broke off at the mover's name ("…moved by Councilmember— I
 * forgot her.") and took up again in the sentence that starts at `start` with a member's office and
 * name ("Councilmember Fife, seconded by …"). -1 when the sentence at `start` does not open that way,
 * or nothing within three sentences before it says "moved by" or "motion by" and breaks off within
 * three words.
 */
function motionBrokenOffBefore(tok: Tokens, start: number, floor: number): number {
  // The sentence opens with an office and a name, and the first thing it says of the motion is who seconded it.
  if (!isTitle(tok.plain[start])) return -1;
  let named = start;
  while (named < tok.words.length && isTitle(tok.plain[named]) && !tok.end[named]) named++;
  if (named >= tok.words.length || !tok.cap[named]) return -1;
  let seconded = false;
  for (let i = named + 1; i < Math.min(tok.words.length - 1, named + 4); i++) if ((tok.plain[i] === "seconded" || tok.plain[i] === "second") && tok.plain[i + 1] === "by") seconded = true;
  if (!seconded) return -1;
  let from = start;
  for (let sentences = 0; sentences < 3 && from > floor; sentences++) {
    from = Math.max(tok.sentStart[from - 1], floor);
    if (start - from > TAKEN_UP_AGAIN_WITHIN) return -1;
    const to = sentenceEnd(tok, from);
    for (let i = from; i + 1 < to; i++) {
      if ((tok.plain[i] !== "moved" && tok.plain[i] !== "motion") || tok.plain[i + 1] !== "by") continue;
      for (let k = i + 2; k < Math.min(to, i + 5); k++) if (tok.dash[k]) return from;
    }
  }
  return -1;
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
  /** Where the words begin and end that led into the roll call this one starts over. */
  startedOver?: { from: number; to: number };
};

/** Words that say a roll call is being taken again from the top: "let's start the vote over", "we will take that vote again". */
const STARTS_OVER =
  /(?<=^| )(?:start(?:ing|ed)? (?:(?:the|this|that) )?(?:vote|voting|roll call|roll) over|start(?:ing)? over|restart(?:ing|ed)? (?:(?:the|this|that) )?(?:vote|voting|roll call|roll)|(?:take|do|redo|call) (?:(?:the|this|that) )?(?:vote|roll call|roll) (?:again|over))(?= |$)/g;

/** The word at which the last such phrase between `from` and `to` begins, or -1 when there is none. */
function lastPhrase(tok: Tokens, from: number, to: number, phrase: RegExp): number {
  let text = "";
  const starts: number[] = [];
  for (let i = from; i < to; i++) {
    starts.push(text.length);
    text += `${tok.plain[i]} `;
  }
  let last = -1;
  for (const match of text.matchAll(phrase)) {
    let k = 0;
    while (k + 1 < starts.length && starts[k + 1] <= match.index) k++;
    last = from + k;
  }
  return last;
}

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
/** Why a member is taken as absent when the clerk counted both sides aloud and the count is complete without them. */
export const BOTH_SIDES_COUNTED = "The clerk called this member and no answer came. The clerk counted both the ayes and the noes aloud, and the answers heard make up both counts, so this member cast neither.";

/**
 * A member who was called and from whom nothing came back, in a roll call where the clerk counted the
 * ayes and the noes aloud and the answers heard meet both counts (count.ts marks them): absent. It
 * comes after the rule for a member never called again, which says more where it applies.
 */
function absentWhenBothSidesCounted(words: Word[], roster: Member[], rollCalls: RollCall[], settledAll: Settled[][], callOfAll: (number | null)[][]): void {
  rollCalls.forEach((rollCall, d) => {
    if (rollCall.kind !== "vote") return;
    roster.forEach((member, m) => {
      const settled = settledAll[d][m];
      const index = callOfAll[d][m];
      if (index === null || settled.vote !== null || settled.neitherSide !== true) return;
      settledAll[d][m] = { vote: "absent", settledBy: "count", blank: null, why: BOTH_SIDES_COUNTED };
      const call = rollCall.calls[index];
      rollCall.problems.push(`${member.lastName} was called at ${clock(words[Math.min(call.name.from, words.length - 1)].s)} and did not answer. The clerk counted the ayes and the noes aloud and both counts are complete without them, so they are taken as absent.`);
    });
  });
}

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

/**
 * "Mr. Lavelle, present. Aye." in a vote. The clerk calls this member with his office after the name
 * ("Mr. Lavelle, President."), and here the speech model wrote the office as "present", which reads as
 * an answer. It is taken as the office, and the answer is the one that follows, when two things hold
 * in the meeting's own words: the roll call is a vote (more ayes and noes in it than "present"), and
 * the same member is called "…, President" in another roll call of this meeting. With no answer after
 * it the call is left unanswered, for the count to settle or not.
 */
function officeHeardAsPresent(tok: Tokens, drafts: Draft[], roster: Member[]): void {
  // Who is called with "President" after the name, and in which roll calls.
  const calledPresident = new Map<string, Set<Draft>>();
  for (const draft of drafts) {
    for (const call of draft.calls) {
      if (call.memberId === null || !call.sure || call.nameTo >= tok.words.length || tok.plain[call.nameTo] !== "president") continue;
      const list = calledPresident.get(call.memberId) ?? new Set<Draft>();
      list.add(draft);
      calledPresident.set(call.memberId, list);
    }
  }
  for (const draft of drafts) {
    const votes = draft.calls.filter((call) => call.answer !== null && call.answer !== "present").length;
    const present = draft.calls.filter((call) => call.answer === "present").length;
    if (votes <= present) continue;
    for (let c = 0; c < draft.calls.length; c++) {
      const call = draft.calls[c];
      if (call.memberId === null || !call.sure || call.answer !== "present" || call.answerFrom !== call.nameTo || tok.plain[call.nameTo] !== "present") continue;
      const elsewhere = calledPresident.get(call.memberId);
      if (!elsewhere || ![...elsewhere].some((other) => other !== draft)) continue;
      const after = call.answerTo ?? call.nameTo + 1;
      call.answer = null;
      call.heard = null;
      call.answerFrom = null;
      call.answerTo = null;
      const next = c + 1 < draft.calls.length ? draft.calls[c + 1] : null;
      const name = roster.find((member) => member.id === call.memberId)?.lastName ?? call.memberId;
      if (next && next.orphan && next.memberId === null && next.answer !== null && next.answerFrom === after) {
        call.answer = next.answer;
        call.heard = next.heard;
        call.answerFrom = next.answerFrom;
        call.answerTo = next.answerTo;
        draft.calls.splice(c + 1, 1);
      }
      draft.notes.push(`“present” after ${name}'s name at ${clock(tok.words[call.nameFrom].s)} is taken as the office in the clerk's call (“…, President”, as it is said in another roll call of this meeting), not as an answer.`);
    }
  }
}

/**
 * "Mr. Lavelle, present. Aye." in a vote, in a meeting where no roll call writes the office ("…,
 * President") for him, so that officeHeardAsPresent has nothing to go on. Nobody answers a vote
 * "present, aye": the vote is the answer. It is taken only where it can be nobody else's: it stands
 * straight after "present", the member is the last one called, the count the clerk announced has
 * room for it, and nobody called before him in this roll call is still owed an answer (a member from
 * whom nothing came back could be answering late). Where any of that fails the word is left to the
 * rule that "present" is no vote (below, where the roll call is known to be a vote), and the vote
 * after it stays an answer with no name before it.
 *
 * It runs once the calling order has placed the names the spelling did not settle, so it also reads
 * a call officeHeardAsPresent passes over for its spelling.
 */
function presentThenAVote(tok: Tokens, drafts: Draft[], roster: Member[]): void {
  for (const draft of drafts) {
    const votes = draft.calls.filter((call) => call.answer !== null && call.answer !== "present").length;
    const present = draft.calls.filter((call) => call.answer === "present").length;
    if (votes <= present) continue;
    for (let c = 0; c + 1 < draft.calls.length; c++) {
      const call = draft.calls[c];
      if (call.memberId === null || call.orphan || call.answer !== "present" || call.answerTo === null || call.putRight || call.stated) continue;
      const next = draft.calls[c + 1];
      if (!next.orphan || next.memberId !== null || next.answerFrom !== call.answerTo) continue;
      if (next.answer !== "aye" && next.answer !== "no" && next.answer !== "abstain") continue;
      // The last member called: nobody is due after him to whom the vote could belong.
      if (!draft.calls.slice(c + 1).every((other) => other.orphan && other.memberId === null)) continue;
      // The count the clerk announced has room for it: with as many answers of that kind heard from
      // the others as she counted, this is not one more.
      const counts = countsOf(draft.ann);
      const told = counts === null ? null : next.answer === "aye" ? counts.ayes : next.answer === "no" ? counts.noes : counts.abstain;
      const fromOthers = draft.calls.filter((other) => !other.orphan && other.memberId !== null && other.answer === next.answer).length;
      if (told !== null && fromOthers + 1 > told) continue;
      // Nobody called before him is still owed an answer.
      if (draft.calls.slice(0, c).some((other) => !other.orphan && other.answer === null && other.unclear === null)) continue;
      const name = roster.find((member) => member.id === call.memberId)?.lastName ?? call.memberId;
      const was = (call.heard ?? "present").replace(/[.,;:?!]+$/, "");
      call.answer = next.answer;
      call.heard = next.heard;
      call.answerFrom = next.answerFrom;
      call.answerTo = next.answerTo;
      draft.calls.splice(c + 1, 1);
      draft.notes.push(`“${was}” after ${name}'s name at ${clock(tok.words[call.nameFrom].s)} is followed at once by a vote, and ${name} is the last member called: the vote is taken as the answer.`);
    }
  }
}

/** The whole reading of a meeting's roll calls, with what is needed to turn them into decisions. */
export type Analysis = {
  tok: Tokens;
  names: NameIndex;
  roster: Member[];
  rollCalls: RollCall[];
  /** How many roll calls of the meeting have names in them. */
  rollCallsWithNames: number;
  /** Per roll call, one entry per roster member in roster order: what the words alone show. */
  evidence: Evidence[][];
  /** Per roll call, one entry per roster member: the vote after the announced count is taken into account. */
  settled: Settled[][];
  /** Per roll call, per roster member: the position of their call in `calls`, or null. */
  callOf: (number | null)[][];
};

const analysisCache = new WeakMap<Word[], { signature: string; analysis: Analysis }>();

/** Why a member is absent whom the clerk stopped calling: what the tab says. */
export const NO_LONGER_CALLED = "The clerk did not call this member in this roll call or in any roll call after it, and each count she announced is complete without them.";

/**
 * A member who leaves a meeting is sometimes never called without an answer: she tells the clerk, and
 * from the next roll call on the clerk passes over her name. Each of those roll calls then has every
 * announced vote heard from somebody else and one name missing. One such roll call may be a name the
 * transcript lost, and is left blank as before. Two or more, running to the end of the meeting, are
 * the clerk no longer calling her: a clerk calls every member who is in the room. The member is absent
 * in each of them.
 *
 * Refused, and left blank as before: a single roll call at the end; a member called again in any later
 * roll call; a roll call whose count is not complete without the member, or was not announced; a roll
 * call that has an answer belonging to nobody, which may be hers; a member whose name is in no roll
 * call of the meeting at all (rollcalls.ts leaves those blank: they may not be seated).
 */
function absentWhenNoLongerCalled(roster: Member[], rollCalls: RollCall[], evidenceAll: Evidence[][], settledAll: Settled[][], callOfAll: (number | null)[][], unnamedAt: boolean[]): void {
  roster.forEach((member, m) => {
    const run: number[] = [];
    for (let d = rollCalls.length - 1; d >= 0; d--) {
      // A roll call with no names says nothing about who was called.
      if (unnamedAt[d]) continue;
      const evidence = evidenceAll[d][m];
      const settled = settledAll[d][m];
      const passedOver = rollCalls[d].kind === "vote" && callOfAll[d][m] === null && evidence.kind === "not-called" && evidence.expected && !evidence.unowned && settled.vote === null && settled.fullWithout === true;
      if (!passedOver) break;
      run.push(d);
    }
    if (run.length < 2) return;
    for (const d of run) settledAll[d][m] = { vote: "absent", settledBy: "not-called", blank: null, why: NO_LONGER_CALLED };
    const first = run[run.length - 1];
    rollCalls[first].problems.push(`${member.lastName} is not called in this roll call or in any of the ${run.length - 1} after it, and each count is complete without them, so they are taken as absent from here on.`);
  });
}

/** What about a roster changes the reading: who is seated and how their names are spelled. */
function rosterSignature(roster: Member[], words: Word[]): string {
  return `${fingerprint(words)}#${roster.map((member) => `${member.id}|${member.lastName}|${(member.aliases ?? []).join(",")}`).join(";")}`;
}

function countsOf(ann: ReadAnnouncement | null): Counts | null {
  if (!ann) return null;
  const a = ann.announcement;
  return { ayes: a.ayes, noes: a.noes, abstain: a.abstain, excused: a.excused, absent: a.absent, present: a.present };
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
  const pairs = findPairs(tok, names);
  const groups = clusterPairs(tok, names, pairs);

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
    const parsed = parseCalls(tok, names, start, end, (a, b) => readNotes(tok, names, a, b));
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
  // A roll call that is taken again from the top: "…to continue this item to the next meeting. Council
  // Member Brown? Aye. Council Member Fife? Aye. … Let's start the vote over. … Going to the vote.
  // Councilmember Brown? Aye." The motion was stated before the roll call that was broken off, and
  // the one that counts may be led by words that state none. Those earlier words are kept with it.
  for (let d = 0; d < drafts.length; d++) {
    const draft = drafts[d];
    if (draft.unnamed) continue;
    const previous = d > 0 ? drafts[d - 1] : null;
    const lower = previous ? (previous.ann ? Math.max(previous.end, previous.ann.announcement.span.to) : previous.end) : 0;
    if (lower >= draft.firstAt) continue;
    const over = lastPhrase(tok, lower, draft.firstAt, STARTS_OVER);
    if (over < 0) continue;
    // The roll call that was broken off: a member called and answering before those words, who is
    // called again in this one.
    const called = new Set(draft.calls.flatMap((call) => (call.memberId === null ? [] : [call.memberId])));
    const brokenOff = pairs.filter((pair) => pair.nameAt >= lower && pair.answerAt < over && called.has(pair.memberId));
    if (brokenOff.length === 0) continue;
    const from = findLead(tok, brokenOff[0].nameAt, lower);
    if (from < brokenOff[0].nameAt) draft.startedOver = { from, to: brokenOff[0].nameAt };
  }
  // A roll call "on the postponement" of an item: its result is said as "has been postponed".
  for (let d = 0; d < drafts.length; d++) {
    const read = drafts[d].ann;
    if (!read || read.announcement.result !== null) continue;
    const leadFrom = Math.min(drafts[d].leadFrom, drafts[d].start);
    const leadText = textOf(words, leadFrom, drafts[d].start);
    // A vote to withdraw or remove the item: its result is said as "Item 5.1 was withdrawn with 5 ayes".
    if (/\bto (?:(?:remove|withdraw|pull),? )+(?:this |that |the )?(?:item|matter)\b/i.test(leadText)) {
      const said = /\b(?:was|is|has been|have been) (?:withdrawn|removed|pulled)\b/i.exec(read.announcement.text);
      if (said) read.announcement = { ...read.announcement, result: "passed", resultWords: said[0] };
      continue;
    }
    const limit = d + 1 < drafts.length ? drafts[d + 1].start : words.length;
    const outcome = postponementResult(tok, read.announcement.span.to, limit);
    if (!outcome) continue;
    if (!/\bpostpone(ment)?\b/i.test(leadText)) {
      // The words before the roll call do not say postponement (they may have been misheard: "roll call
      // on approval only of Council Resolution 0562"). The result does, in the sentence straight after
      // the count, of the item those words name: "11 ayes. Council Resolution 0562 has been postponed".
      // The same sentence about another item is an item postponed with no vote, and is left alone.
      if (tok.sentStart[outcome.to - 1] > read.announcement.span.to) continue;
      const numbersIn = (from: number, to: number) => {
        const found: string[] = [];
        for (let i = from; i < to; i++) {
          const digits = words[i].w.replace(/\D/g, "");
          if (digits.length >= 3) found.push(digits);
        }
        return found;
      };
      const before = numbersIn(leadFrom, drafts[d].start);
      const same = numbersIn(read.announcement.span.to, outcome.to).some((number) => before.some((other) => number.endsWith(other) || other.endsWith(number)));
      if (!same) continue;
    }
    const span = spanOf(words, read.announcement.span.from, outcome.to);
    read.announcement = { ...read.announcement, result: outcome.result, resultWords: outcome.words, span, text: textOf(words, span.from, span.to) };
  }

  officeHeardAsPresent(tok, drafts, roster);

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
      if (call.memberId !== null || call.orphan) continue;
      const memberId = learned.get(plain(call.calledAs));
      if (memberId && !present.has(memberId)) {
        call.memberId = memberId;
        call.matchedBy = "name";
        present.add(memberId);
      }
    }
  }

  presentThenAVote(tok, drafts, roster);

  // Who the clerk called at least once, in any roll call of the meeting. A member she names in none
  // is absent where the count shows it, and otherwise nothing is stated for them (namedInNoRollCall).
  const calledSomewhere = new Set<string>();
  for (const draft of drafts) for (const call of draft.calls) if (call.memberId !== null) calledSomewhere.add(call.memberId);
  const rollCallsWithNames = drafts.filter((draft) => !draft.unnamed && draft.calls.some((call) => call.memberId !== null)).length;
  // Roll calls with a call that matched nobody on the roster and was answered. In two or more of
  // them, somebody is being called by a name the reader cannot match, and a member named in no roll
  // call may be that person.
  const calledOtherwise = drafts.filter((draft) => draft.calls.some((call) => call.memberId === null && !call.orphan && call.answer !== null)).length >= 2;

  // 4. One call per member; then check against the announced count.
  const rollCalls: RollCall[] = [];
  const evidenceAll: Evidence[][] = [];
  const settledAll: Settled[][] = [];
  const callOfAll: (number | null)[][] = [];
  // Per roll call: whether the count the clerk announced is met by the answers heard, with nothing missing.
  const completeAll: boolean[] = [];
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
      // "Present" and "here" answer the opening roll call. In a vote they are no vote: no clerk of the
      // councils read here records one, and the one time it was heard in the meetings studied it was
      // the clerk's "President" (officeHeardAsPresent). The word stays as what was heard and shows
      // that the member was there. Whether a vote was cast is as open as for a member from whom
      // nothing was heard: the announced count gives one only when it needs every such member, and
      // the member is not called absent for it (count.ts, `notAVote`).
      for (const call of draft.calls) {
        if (call.memberId === null || call.answer !== "present") continue;
        call.unclear = (call.heard ?? "present").replace(/[.,;:?!]+$/, "");
        call.unclearAt = call.answerFrom;
        call.notAVote = true;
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
    // Whether the words have established that the member was away, as far as the roll calls before
    // this one go. The last of them that says anything about the member decides: they said so
    // ("excused"), or the clerk counted them away, or their name was not heard, or was called with
    // nothing coming back, while the count was complete without them. A roll call in which they were
    // left blank while votes were missing says nothing either way, and neither does the lack of any
    // roll call before this one. An answer of theirs, clear or not, says they were there.
    const gone = (m: number): boolean => {
      for (let k = d - 1; k >= 0; k--) {
        const before = evidenceAll[k][m];
        if (before.kind === "unclear") return false;
        if (before.kind === "heard") return before.answer === "absent" || before.answer === "excused";
        const outcome = settledAll[k][m];
        if (outcome.vote !== null && participated(outcome.vote)) return false;
        if (outcome.vote !== null && outcome.settledBy === "count") return true;
        if (completeAll[k] && (outcome.vote !== null || before.kind === "silent")) return true;
      }
      return false;
    };
    // Where the words said after this roll call end: the end of the announcement, or of its sentence
    // when that runs on ("…6 ayes, noting Council Member Fife's no on item 6.33"), and never past the
    // words that introduce the next roll call.
    let afterTo = draft.end;
    if (kind === "vote" && draft.end < words.length) {
      const nextLead = d + 1 < drafts.length ? Math.min(drafts[d + 1].leadFrom, drafts[d + 1].start) : words.length;
      let announcedTo = draft.ann ? Math.max(draft.end, draft.ann.announcement.span.to) : sentenceEnd(tok, Math.min(words.length - 1, draft.end + UNANNOUNCED - 1));
      if (draft.ann && announcedTo < words.length && announcedTo > 0 && !tok.end[announcedTo - 1]) announcedTo = sentenceEnd(tok, announcedTo);
      afterTo = Math.min(nextLead, Math.max(draft.end, announcedTo));
    }
    // What each member answered. After the roll call somebody may state another vote for one of them
    // ("Councilmember Fife is excused" in the roll call, then "an aye from long distance, aye from
    // Councilmember Fife"). Two different votes have then been said for that member: neither is taken,
    // and the count is not allowed to lean on either.
    const answered = new Map<string, Answer>();
    for (const call of draft.calls) if (call.memberId !== null && call.answer !== null) answered.set(call.memberId, call.answer);
    const otherwise = kind === "vote" && afterTo > draft.end ? saidOtherwiseAfter(tok, names, draft.end, afterTo, answered) : [];
    const contested = new Map<string, string>();
    for (const one of otherwise) {
      const call = draft.calls.find((candidate) => candidate.memberId === one.memberId);
      if (!call || call.answerTo === null) continue;
      const first = textOf(words, call.nameFrom, call.answerTo).replace(/[.,;:?!]+$/, "");
      const second = textOf(words, one.evidence.from, one.evidence.to).replace(/[.,;:?!]+$/, "");
      contested.set(one.memberId, `Two different votes were stated for this member in this roll call: “${first}” and then “${second}”.`);
      draft.notes.push(`After the roll call another vote is stated for ${roster.find((member) => member.id === one.memberId)?.lastName ?? one.memberId} than the one heard in it: “${first}” and then “${second}”.`);
    }
    // "Councilmember Ramachandran is also excused" in the roll call, and then "…7 ayes, 1 excused,
    // Houston": with her count the clerk names every member who is excused, and this one is not among
    // them. Two things have been said of that member; neither is taken.
    if (kind === "vote") {
      for (const naming of draft.ann?.named ?? []) {
        if (!naming.complete || (naming.answer !== "excused" && naming.answer !== "absent")) continue;
        for (const call of draft.calls) {
          if (call.memberId === null || !call.stated || call.answerTo === null || (call.answer !== "excused" && call.answer !== "absent")) continue;
          if (naming.memberIds.includes(call.memberId) || contested.has(call.memberId)) continue;
          const first = textOf(words, call.nameFrom, call.answerTo).replace(/[.,;:?!]+$/, "");
          const counted = draft.ann ? draft.ann.announcement.text.replace(/[.,;:?!]+$/, "") : "";
          contested.set(call.memberId, `Two things were said of this member in this roll call: “${first}”, and then a count that names every member who was ${naming.answer} without naming this one: “${counted}”.`);
          draft.notes.push(`${roster.find((member) => member.id === call.memberId)?.lastName ?? call.memberId} was called ${call.answer}, and the count then names every ${naming.answer} member without naming them.`);
        }
      }
    }
    // Members whose names are said between the last call that could be read and the count: a call
    // the words garbled ("Excuse Council Member Wang— I'm sorry, Wong. Aye.") stands there.
    const saidAfter = new Set<string>();
    if (kind === "vote" && draft.ann && on("TAKE_ONE_NAMED_AFTER_THE_CALLS")) {
      for (let i = draft.end; i < draft.ann.announcement.span.from; i++) {
        if (!tok.cap[i]) continue;
        const match = matchName(names, tok.plain[i]);
        if (match && match.strong) saidAfter.add(match.memberId);
      }
    }
    const evidence: Evidence[] = roster.map((member, m) => {
      const index = callOf[m];
      // Never called in the whole meeting: not somebody the count can be short of.
      if (index === null && !calledSomewhere.has(member.id)) return { kind: "not-called", expected: false, unowned, never: true, calledOtherwise };
      // In a roll call with no names nobody was heard being called, so nobody's absence from it says
      // anything: every seated member may have answered. The count then settles a vote only when it
      // needs them all ("9 ayes" of nine seated), and nobody is printed absent for not being named.
      if (index === null && draft.unnamed) return { kind: "not-called", expected: true, unowned };
      if (index === null) return { kind: "not-called", expected: tookPart(m), unowned, gone: gone(m), saidAfter: saidAfter.has(member.id) };
      const call = draft.calls[index];
      if (call.answer !== null && contested.has(member.id)) return { kind: "unclear", word: (call.heard ?? "").replace(/[.,;:?!]+$/, ""), lean: null };
      if (call.answer !== null) return { kind: "heard", answer: call.answer, word: call.heard, source: "call" };
      if (call.unclear !== null && call.notAVote) return { kind: "unclear", word: call.unclear, lean: null, notAVote: true };
      if (call.unclear !== null) return { kind: "unclear", word: call.unclear, lean: call.unsure ? answerOf(call.unclear) : soundsLike(call.unclear), unsure: call.unsure };
      return { kind: "silent" };
    });
    const counts = countsOf(draft.ann);
    const alternatives = draft.ann ? draft.ann.alternatives : [];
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

    // Whatever the count or the clerk's naming made of a member for whom two votes were stated, neither is taken.
    roster.forEach((member, m) => {
      const why = contested.get(member.id);
      if (why !== undefined) settled[m] = { vote: null, settledBy: null, blank: why };
    });

    // In a roll call with no names, a blank says so: the answers were heard and belong to nobody.
    if (draft.unnamed) {
      const told = counts && (counts.ayes !== null || counts.noes !== null) ? `The clerk announced ${[counts.ayes !== null ? `${counts.ayes} ayes` : "", counts.noes !== null ? `${counts.noes} noes` : ""].filter(Boolean).join(" and ")}, which does not say whose they were.` : "No count was announced either.";
      settled.forEach((one, m) => {
        if (one.vote === null) settled[m] = { vote: null, settledBy: null, blank: `No name could be read in this roll call, so the answers heard in it cannot be given to any member. ${told}` };
      });
    }

    // A member whose name is in no roll call of the meeting. When the clerk counts them ("6 ayes and
    // 2 excused", with one member heard to be excused and one seated member never called) that member
    // is the other one excused. Otherwise they are absent where the count is complete without them
    // and the clerk has passed over them in two roll calls or more, and blank where it is not
    // (namedInNoRollCall).
    const never = roster.map((member, m) => (calledSomewhere.has(member.id) ? -1 : m)).filter((m) => m >= 0);
    if (never.length > 0) {
      const told = counts !== null && (counts.excused !== null || counts.absent !== null) ? (counts.excused ?? 0) + (counts.absent ?? 0) : null;
      const others = settled.filter((outcome, m) => !never.includes(m) && (outcome.vote === "excused" || outcome.vote === "absent")).length;
      const counted = kind === "vote" && alternatives.length <= 1 && told !== null && told - others === never.length;
      if (counted) for (const m of never) settled[m] = { vote: counts !== null && counts.excused !== null ? "excused" : "absent", settledBy: "count", blank: null };
      else namedInNoRollCall(evidence, settled, counts, rollCallsWithNames, kind === "vote" && !draft.unnamed && alternatives.length <= 1);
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
      // The announcement as read stops after the count when its sentence runs on ("…6 ayes, noting
      // Council Member Fife's no on item 6.33"); the rest of that sentence is read for notes too.
      if (afterTo > draft.end) {
        const answers = new Map<string, Answer>();
        for (const call of draft.calls) if (call.memberId !== null && call.answer !== null) answers.set(call.memberId, call.answer);
        // Votes on named items that are already known with their member: said in the member's own
        // answer, or noted by name in the motion. A count of them after the roll call tells nothing new.
        const stated: { memberId: string; answer: Answer; refs: string[] }[] = noted.map((exception) => ({ memberId: exception.memberId, answer: exception.answer, refs: exception.refs }));
        for (const call of draft.calls) if (call.memberId !== null) for (const exception of call.exceptions) stated.push({ memberId: call.memberId, answer: exception.answer, refs: exception.refs });
        const late = readNotes(tok, names, draft.end, afterTo, { answers, stated });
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
        // Somebody states a vote on particular items and it is not clear who. When the items were read,
        // the doubt lies on those items: they are blank for everyone, like a note with no name.
        const named = strayItems(tok, stray.from, stray.to);
        if (named) {
          partial.push({ answer: named.answer, refs: named.refs, named: [], evidence: spanOf(words, stray.from, stray.to), why: "no-name" });
          problems.push(`A vote on ${named.refs.join(", ")} is stated at ${clock(words[stray.from].s)}, and it is not clear which member is speaking: “${textOf(words, stray.from, stray.to)}”.`);
          continue;
        }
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
    if (draft.startedOver) rollCall.startedOver = { lead: spanOf(words, draft.startedOver.from, draft.startedOver.to), leadText: textOf(words, draft.startedOver.from, draft.startedOver.to) };
    rollCalls.push(rollCall);
    evidenceAll.push(evidence);
    settledAll.push(settled);
    callOfAll.push(callOf);
    const oneWay = alternatives.length <= 1 && !draft.unnamed && counts !== null;
    const heardOf = (answer: Answer) => evidence.filter((entry) => entry.kind === "heard" && entry.answer === answer).length;
    completeAll.push(
      oneWay &&
        (kind === "attendance"
          ? counts.present !== null && counts.present === heardOf("present")
          : (counts.ayes !== null || counts.noes !== null) && (counts.ayes === null || counts.ayes === heardOf("aye")) && (counts.noes === null || counts.noes === heardOf("no"))),
    );
  }

  absentWhenNotCalledAgain(words, roster, rollCalls, evidenceAll, settledAll, callOfAll);
  absentWhenBothSidesCounted(words, roster, rollCalls, settledAll, callOfAll);
  absentWhenNoLongerCalled(
    roster,
    rollCalls,
    evidenceAll,
    settledAll,
    callOfAll,
    drafts.map((draft) => draft.unnamed === true),
  );

  const analysis: Analysis = { tok, names, roster, rollCalls, rollCallsWithNames, evidence: evidenceAll, settled: settledAll, callOf: callOfAll };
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
