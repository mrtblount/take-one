// Reading the calls of one roll call: a name, then what came back.
//
// A clerk's roll call is a run of very short sentences: "Flynn? Aye. Hines? Aye." This file reads one
// such run word by word. It does not decide where a roll call starts or ends (rollcalls.ts does), and it
// does not decide who an unrecognisable name belongs to (the calling order does, also in rollcalls.ts).

import type { Answer } from "./types";
import type { NotesRead } from "./noted";
import { answerOf, spokenAnswerOf } from "./answers";
import { isTitle, matchName, soundOfDigits, type NameIndex, type NameMatch } from "./names";
import { bare, isNumeric, sentenceEnd, startsSentence, type Tokens } from "./text";
import { on } from "./switches";

/** A name the clerk called, as far as the words alone show it. */
export type CallShape = {
  /** First word of the call, titles included ("Council Member Flynn?" starts at "Council"). */
  at: number;
  nameFrom: number;
  nameTo: number;
  /** Position just past the name and any office word after it ("Lavelle, President."). */
  next: number;
  match: NameMatch | null;
  calledAs: string;
  hasTitle: boolean;
  /**
   * bare: the name is the whole sentence. answer: the answer follows in the same sentence ("Brown, aye.").
   * stated: the clerk states it ("Fife is excused."). dash: the clerk broke off ("Watson—").
   * address: the name is followed by other words ("Chair Jenkins, motion passes...").
   */
  shape: "bare" | "answer" | "stated" | "dash" | "address";
  answerAt: number | null;
  answer: Answer | null;
  /** The member's answer on named items follows in the same sentence: "Miss Warwick, no on 1117, …". */
  clauseFollows?: boolean;
  /** Another call follows in the same sentence after "and": "Mr. Wilson and Mr. Lavelle, President." */
  joined?: boolean;
  /**
   * The "name" is an office word after an honorific: "Mr. Chairman?", "Madam President?". Either the
   * clerk calls the presiding member by office, or the speech model wrote a surname as a word it knows
   * ("Mr. Chairman?" for Mr. Charland). It is a call only when an answer follows at once.
   */
  office?: boolean;
};

/** An answer that applies to named items only, as a member says it: "No on 1123 and 1124." */
export type SpokenException = { answer: Answer; refs: string[]; from: number; to: number };

/** One call as read from the words, before anyone decides who an unclear name is. */
export type ParsedCall = {
  memberId: string | null;
  score: number;
  /** True when the spelling alone identifies the member. */
  sure: boolean;
  matchedBy: "name" | "position" | null;
  /** The member a weak spelling match points at, kept until the calling order confirms or rejects it. */
  leaning: string | null;
  nameFrom: number;
  nameTo: number;
  calledAs: string;
  hasTitle: boolean;
  answer: Answer | null;
  heard: string | null;
  answerFrom: number | null;
  answerTo: number | null;
  /** A word in the answer's place that does not settle the answer: not an answer word ("Right.", "May."), or one that is `unsure`. */
  unclear: string | null;
  unclearAt: number | null;
  /** The unclear word is an answer word that another speech model heard differently. */
  unsure: boolean;
  /** The clerk broke off or corrected herself straight after this name. */
  falseStart: boolean;
  /** An answer with no name in front of it. */
  orphan: boolean;
  /**
   * The answer is "present" said after another answer word ("Aye, here."). That is how a member puts
   * herself right at the opening roll call. In a vote it is not an answer: nobody votes "here".
   */
  putRight?: boolean;
  /** The clerk said the member's standing herself ("Councilmember Fife is excused"); the member did not answer. */
  stated?: boolean;
  /**
   * The word kept in `unclear` is "present" or "here", heard in a vote. It says the member was in the
   * room and not how they voted: it is no vote, and no reason to think one was cast.
   */
  notAVote?: boolean;
  exceptions: SpokenException[];
};

/** Words that are never a member's name, however they are capitalised. */
export const NOT_A_NAME = new Set([
  "thank",
  "thanks",
  "you",
  "sorry",
  "okay",
  "ok",
  "yep",
  "yeah",
  "yes",
  "no",
  "right",
  "sure",
  "great",
  "good",
  "alright",
  "all",
  "so",
  "and",
  "well",
  "um",
  "uh",
  "oh",
  "please",
  "pardon",
  "excuse",
  "hello",
  "hi",
  "hey",
  "what",
  "huh",
  "done",
  "second",
  "seconded",
  "moved",
  "motion",
  "here",
  "present",
  "council",
  "clerk",
  "madam",
  "secretary",
  "president",
  "chair",
  "may",
  "the",
  "that",
  "this",
  "there",
  "then",
  "now",
  "next",
  "one",
  "two",
  "we",
  "i",
  "im",
  "he",
  "she",
  "they",
  "it",
  "its",
  "is",
  "are",
  "was",
  "did",
  "do",
  "does",
  "can",
  "could",
  "would",
  "will",
  "go",
  "going",
  "okay",
  "correct",
  "perfect",
  "wait",
  "hold",
  "item",
  "items",
  "bill",
  "bills",
  "vote",
  "votes",
  "voting",
  "aye",
  "ayes",
  "nay",
  "nays",
  "abstain",
  "absent",
  "excused",
  "passes",
  "passed",
  "carried",
  "agreed",
  "anyone",
  "anything",
  "nothing",
  "none",
  "apologies",
  "mister",
  "mr",
  "mrs",
  "ms",
  "miss",
  "sir",
  "maam",
]);

/** How a clerk addresses a member before the surname. */
const HONORIFICS = new Set(["mr", "mrs", "ms", "miss", "mister", "madam", "madame"]);

/** Words of apology or correction: what follows them is a fresh start ("sorry, Sawyer?"). */
const APOLOGY = new Set(["sorry", "pardon", "apologies", "correction", "oops", "rather"]);

/** Words that give "not" force when a member answers with it: "absolutely not". */
const WITH_FORCE = new Set(["absolutely", "definitely", "certainly"]);

/** Words a clerk uses to state a member's standing instead of waiting for an answer. */
const STATED: Record<string, Answer> = { excused: "excused", absent: "absent", present: "present", recused: "recused" };

function looksLikeName(tok: Tokens, from: number, to: number): boolean {
  if (to <= from || to - from > 2) return false;
  for (let i = from; i < to; i++) {
    const word = bare(tok.words[i].w);
    if (!/^[A-Z][A-Za-zÀ-ÿ'’-]{2,}$/.test(word)) return false;
    if (NOT_A_NAME.has(tok.plain[i]) || answerOf(word) !== null || isTitle(tok.plain[i])) return false;
  }
  return true;
}

/** True when the sentence starting at `at` is one answer word and nothing else: "Aye." */
export function isAnswerSentence(tok: Tokens, at: number): boolean {
  if (at >= tok.words.length || !startsSentence(tok, at)) return false;
  return tok.end[at] && answerOf(tok.words[at].w) !== null;
}

/**
 * Try to read a called name starting at `at`: optional "and", optional titles, then the name.
 * Returns null when the words there are not a call. An unrecognised name is returned with `match: null`
 * when it is shaped like one ("Mr. Conkell?", "Idris?").
 */
export function tryCall(tok: Tokens, names: NameIndex, at: number, limit: number): CallShape | null {
  const count = Math.min(limit, tok.words.length);
  let j = at;
  if (j < count && tok.plain[j] === "and" && !tok.end[j]) j++;
  let hasTitle = false;
  while (j < count && isTitle(tok.plain[j]) && !tok.end[j]) {
    hasTitle = true;
    j++;
  }
  if (j >= count) return null;

  // What kind of call the words make once the name is taken to end at `nameTo`; null when they make none.
  const shapeFor = (nameTo: number, match: NameMatch | null): CallShape | null => {
    // An office word after the name belongs to the call: "Mr. Lavelle, President."
    let next = nameTo;
    while (next < count && !tok.end[next - 1] && !tok.dash[next - 1] && isTitle(tok.plain[next])) next++;
    const calledAs = tok.words
      .slice(j, nameTo)
      .map((w) => bare(w.w))
      .join(" ");
    const shape: CallShape = { at, nameFrom: j, nameTo, next, match, calledAs, hasTitle, shape: "bare", answerAt: null, answer: null };
    if (tok.end[next - 1]) return shape;
    if (tok.dash[next - 1]) return { ...shape, shape: "dash" };
    if (next >= count) return null;
    // "Council Member Brown, aye."
    const said = spokenAnswerOf(tok.words[next].w);
    if (said !== null && tok.end[next]) return { ...shape, shape: "answer", answerAt: next, answer: said };
    // "Ramachandran, aye, but no on 5.41.": the answer, and then the member's own vote on particular items.
    if (said !== null && match && ownCarveAt(tok, next + 1, count) !== null) return { ...shape, shape: "answer", answerAt: next, answer: said };
    // "Fife, absolutely not.": a no said with force, in the answer's place, ending the sentence of a
    // seated member's call. Two words, and nothing else.
    if (on("TAKE_ONE_A_NO_SAID_WITH_FORCE") && match && match.strong && tok.comma[next - 1] && WITH_FORCE.has(tok.plain[next]) && next + 1 < count && tok.plain[next + 1] === "not" && tok.end[next + 1]) {
      return { ...shape, shape: "answer", answerAt: next + 1, answer: "no" };
    }
    // "Councilmember Fife is excused." / "is also excused."
    if (tok.plain[next] === "is" || tok.plain[next] === "was") {
      let k = next + 1;
      // "…is now present": said of a member the clerk had called excused a moment before.
      if (k < count && (tok.plain[k] === "also" || tok.plain[k] === "still" || tok.plain[k] === "currently" || tok.plain[k] === "now")) k++;
      if (k < count) {
        const stated = STATED[tok.plain[k]];
        if (stated) return { ...shape, shape: "stated", answerAt: k, answer: stated };
      }
      return null;
    }
    // "Miss Warwick, no on 1117, and aye on the others.": the member's own answer on named items, in the
    // sentence of the call. The call is the name; the answer is read after it, as when it stands alone.
    if (tok.comma[next - 1] && match && match.strong && answerOf(tok.words[next].w) !== null && next + 1 < count && tok.plain[next + 1] === "on") return { ...shape, clauseFollows: true };
    if (tok.comma[next - 1] && match) return { ...shape, shape: "address" };
    // "Mr. Wilson and Mr. Lavelle, President. Aye.": two calls the speech model joined with "and". The
    // first is a call with nothing after it; the second is read from the "and" on.
    if (match && match.strong && tok.plain[next] === "and" && !tok.end[next] && next + 2 < count && HONORIFICS.has(tok.plain[next + 1])) return { ...shape, joined: true };
    return null;
  };

  // The name: up to three words, none of them an answer or a title, all inside one sentence.
  const candidates: { length: number; match: NameMatch }[] = [];
  let joined = "";
  for (let length = 1; length <= 3 && j + length <= count; length++) {
    const k = j + length - 1;
    const word = tok.plain[k];
    if (word.length === 0 || isTitle(word) || NOT_A_NAME.has(word) || answerOf(tok.words[k].w) !== null) break;
    // Speech models write names with a capital. A lower-case word is talk, or a note like "(unclear)".
    if (!tok.cap[k] && !/^\d+$/.test(word)) break;
    joined += hasTitle ? soundOfDigits(word) : word;
    const match = matchName(names, joined);
    if (match) candidates.push({ length, match });
    if (tok.end[k] || tok.dash[k] || tok.comma[k]) break;
  }
  // Best spelling first, and the longer name when two are equally good. A reading that leaves a stray
  // word between the name and the end of the call ("Romero Campbel?" read as "Romero") makes no call,
  // so the next best is tried.
  candidates.sort((x, y) => y.match.score - x.match.score || y.length - x.length);
  for (const candidate of candidates) {
    const shape = shapeFor(j + candidate.length, candidate.match);
    if (shape) return shape;
  }
  if (candidates.length > 0) return null;

  // "Mr. Chairman?": an honorific, then an office word that ends the sentence where a name should be.
  if (hasTitle && j > at && HONORIFICS.has(tok.plain[j - 1]) && isTitle(tok.plain[j]) && !HONORIFICS.has(tok.plain[j]) && tok.cap[j] && tok.end[j]) {
    const calledAs = bare(tok.words[j].w);
    return { at, nameFrom: j, nameTo: j + 1, next: j + 1, match: null, calledAs, hasTitle, shape: "bare", answerAt: null, answer: null, office: true };
  }

  // Not a spelling of anyone seated. Take it as a name only if it is shaped like one.
  let k = j;
  while (k < count && k - j < 2 && !tok.end[k] && !tok.comma[k] && !tok.dash[k]) k++;
  const nameTo = Math.min(k + 1, count);
  if (!looksLikeName(tok, j, nameTo)) return null;
  return shapeFor(nameTo, null);
}

/**
 * Read "<answer> on <items>" from `at` to the end of its sentence. `isDefault`: "Aye on all other bills."
 * `unreadable`: the member states a vote on something code cannot identify ("No on the budget bills.",
 * "Aye on everything except the last two.").
 */
function readExceptionClause(tok: Tokens, at: number): { answer: Answer; refs: string[]; isDefault: boolean; unreadable: boolean; to: number } | null {
  const answer = answerOf(tok.words[at].w);
  if (answer === null || at + 1 >= tok.words.length || tok.plain[at + 1] !== "on" || tok.end[at]) return null;
  const to = sentenceEnd(tok, at);
  const refs: string[] = [];
  let isDefault = false;
  let carvedOut = false;
  for (let i = at + 2; i < to; i++) {
    if (["except", "excepting", "excluding", "but", "besides"].includes(tok.plain[i])) carvedOut = true;
  }
  for (let i = at + 2; i < to; i++) {
    const word = tok.plain[i];
    if (isNumeric(tok.words[i].w)) {
      refs.push(tok.words[i].w.replace(/^[#(]/, "").replace(/[.,;:?!)]+$/, ""));
      continue;
    }
    // An item added late, said with its letter: "no on S5.41". The letter is not part of the number.
    const lettered = /^[A-Za-z]\.?(\d[\d.]*\d|\d)[.,;:?!)]*$/.exec(tok.words[i].w);
    if (lettered) {
      refs.push(lettered[1]);
      continue;
    }
    if (["item", "items", "bill", "bills", "number", "numbers", "resolution", "resolutions", "ordinance", "file", "the", "and", "or", "also"].includes(word)) continue;
    if (["all", "other", "others", "everything", "else", "rest", "remainder", "remaining", "balance"].includes(word)) {
      isDefault = true;
      continue;
    }
    // The first other word after a reference starts a description ("the capital budget").
    if (refs.length > 0 || isDefault) break;
  }
  if (carvedOut || (refs.length === 0 && !isDefault)) return { answer, refs: [], isDefault: false, unreadable: true, to };
  // "No on 1123, aye on the rest.": the sentence goes on with another answer, which is read next.
  let until = to;
  for (let i = at + 2; i + 1 < to; i++) {
    if (answerOf(tok.words[i].w) !== null && tok.plain[i + 1] === "on") {
      until = i;
      break;
    }
  }
  return { answer, refs: isDefault ? [] : refs, isDefault, unreadable: false, to: until };
}

/** Words that say yes to what was asked. */
const SAYS_YES = new Set(["yes", "yeah", "yep", "correct", "right", "yup"]);

/**
 * The clerk asking a member what their answer is, at `at`: a sentence that ends in a question mark,
 * names at least one answer ("is that an aye to open the public hearing?", "are you an aye or a no?"),
 * calls nobody, and is followed by a sentence of one answer word. Returns where the reply is and the
 * answer it gives: the answer the question names when the reply says yes to it or says it again; the
 * reply's own answer when the question names two; null when the reply is something else ("is that an
 * aye?" "No."), which settles nothing.
 */
function askedAgain(tok: Tokens, names: NameIndex, at: number, to: number, look: number): { at: number; answer: Answer | null } | null {
  const end = sentenceEnd(tok, at);
  if (end >= to || end - at < 3 || end - at > 30 || !/\?["'”’)]*$/.test(tok.words[end - 1].w)) return null;
  const call = tryCall(tok, names, at, look);
  if (call && call.shape !== "address") return null;
  const namedInQuestion = new Set<Answer>();
  for (let k = at; k < end; k++) {
    const answer = spokenAnswerOf(tok.words[k].w);
    if (answer === "aye" || answer === "no" || answer === "abstain") namedInQuestion.add(answer);
  }
  if (namedInQuestion.size === 0 || !isAnswerSentence(tok, end)) return null;
  const reply = spokenAnswerOf(tok.words[end].w);
  if (reply === null || tok.words[end].unsure) return null;
  if (namedInQuestion.size > 1) return { at: end, answer: reply };
  const asked = [...namedInQuestion][0];
  if (SAYS_YES.has(tok.plain[end]) || reply === asked) return { at: end, answer: asked };
  return { at: end, answer: null };
}

/**
 * The vote and the items of a statement whose speaker is not clear ("No on 1123 and 1124."), when it
 * is one clause that names its items in numbers and nothing else. Null when it speaks of "the rest",
 * carves something out, or names nothing that was read.
 */
export function strayItems(tok: Tokens, from: number, to: number): { answer: Answer; refs: string[] } | null {
  const clause = readExceptionClause(tok, from);
  if (!clause || clause.unreadable || clause.isDefault || clause.refs.length === 0 || clause.to < to) return null;
  return { answer: clause.answer, refs: clause.refs };
}

/**
 * After a member's answer, in the same sentence, their own vote on particular items: "…aye, but no on
 * 5.41." `at` is the word after the answer. Null when the words there are not that: the items have
 * to be numbers that were read, and the clause may not speak of "the rest".
 */
export function ownCarveAt(tok: Tokens, at: number, limit: number): SpokenException | null {
  if (at <= 0 || tok.end[at - 1]) return null;
  let k = at;
  if (k < limit && ["but", "except", "with", "and"].includes(tok.plain[k]) && !tok.end[k]) k++;
  if (k < limit && (tok.plain[k] === "a" || tok.plain[k] === "an") && !tok.end[k]) k++;
  if (k >= limit) return null;
  const clause = readExceptionClause(tok, k);
  if (!clause || clause.unreadable || clause.isDefault || clause.refs.length === 0 || clause.to > limit) return null;
  return { answer: clause.answer, refs: clause.refs, from: k, to: clause.to };
}

/** How a member begins a sentence about their own vote. */
const FIRST_PERSON = new Set(["i", "im", "ill", "id"]);
/** Words that may stand between that beginning and the answer: "I have to abstain", "I will be voting no", "I'd like to vote no". */
const BEFORE_OWN_ANSWER = new Set(["have", "to", "will", "am", "going", "would", "like", "be", "voting", "vote", "need", "must", "wish", "want", "also", "just"]);

/**
 * A member's answer on named items said in the first person, as a sentence of its own: "I have to
 * abstain on Bill 260.", "I will be voting no on 1123 and 1124." Read like "No on 1123 and 1124." once
 * the words before the answer are passed over. Null when the sentence is not that.
 */
export function firstPersonClauseAt(tok: Tokens, at: number, limit: number): { answer: Answer; refs: string[]; isDefault: boolean; to: number } | null {
  if (at >= limit || !startsSentence(tok, at) || !FIRST_PERSON.has(tok.plain[at]) || tok.end[at]) return null;
  let k = at + 1;
  while (k < limit && k - at <= 6 && BEFORE_OWN_ANSWER.has(tok.plain[k]) && !tok.end[k]) k++;
  if (k === at + 1 || k >= limit) return null;
  const clause = readExceptionClause(tok, k);
  if (!clause || clause.unreadable || clause.isDefault || clause.refs.length === 0 || clause.to > limit) return null;
  return { answer: clause.answer, refs: clause.refs, isDefault: false, to: clause.to };
}

/**
 * Where a sentence states the speaker's own answer: "No, my answer is no.", "My vote is aye." Returns
 * the position of the answer word after "my answer is" or "my vote is", or null when the sentence
 * does not say that, or when its answer words do not all say the same ("Yes, my answer is no").
 */
function ownAnswerAt(tok: Tokens, from: number, to: number): number | null {
  let found: number | null = null;
  for (let i = from; i + 3 < to; i++) {
    if (tok.plain[i] === "my" && (tok.plain[i + 1] === "answer" || tok.plain[i + 1] === "vote") && tok.plain[i + 2] === "is" && answerOf(tok.words[i + 3].w) !== null) found = i + 3;
  }
  if (found === null) return null;
  const said = answerOf(tok.words[found].w);
  for (let i = from; i < to; i++) {
    const other = answerOf(tok.words[i].w);
    if (other !== null && other !== said) return null;
  }
  return found;
}

/** Small words a member says around an answer when saying it twice or putting it right: "Aye, or present, excuse me." */
const AROUND_AN_ANSWER = new Set(["or", "i", "mean", "sorry", "excuse", "me", "um", "uh", "oh", "rather", "pardon", "and"]);

/**
 * A short sentence that is an answer said twice or put right: "Aye, here.", "Aye, or present, excuse
 * me.", "Here, present." Two to six words, each an answer word or a small word around one, with at
 * least two answer words. Returns the answer and where its word is: the answer all of them give, or
 * "present" when the member ends on "here" or "present" after another word (the opening roll call asks
 * who is here, and a member who says "aye" first has put it right). Null for anything else, and when
 * the words end on a vote after something different: "Here, aye." and "Aye, no." are left unread.
 */
export function answerRemark(tok: Tokens, at: number, limit: number): { answer: Answer; at: number; to: number; putRight: boolean } | null {
  if (!startsSentence(tok, at)) return null;
  const to = sentenceEnd(tok, at);
  if (to > limit || to - at < 2 || to - at > 6) return null;
  const found: { answer: Answer; at: number }[] = [];
  for (let i = at; i < to; i++) {
    const answer = answerOf(tok.words[i].w);
    if (answer !== null) found.push({ answer, at: i });
    else if (!AROUND_AN_ANSWER.has(tok.plain[i])) return null;
  }
  if (found.length < 2 || found.some((entry) => tok.words[entry.at].unsure)) return null;
  const last = found[found.length - 1];
  if (found.every((entry) => entry.answer === last.answer)) return { answer: last.answer, at: last.at, to, putRight: false };
  if (last.answer === "present") return { answer: "present", at: last.at, to, putRight: true };
  return null;
}

/** How many words of other talk may sit between a name and the answer that belongs to it. */
const ATTACH_WITHIN = 3;

export function blankCall(nameFrom: number, nameTo: number, calledAs: string): ParsedCall {
  return {
    memberId: null,
    score: 0,
    sure: false,
    matchedBy: null,
    leaning: null,
    nameFrom,
    nameTo,
    calledAs,
    hasTitle: false,
    answer: null,
    heard: null,
    answerFrom: null,
    answerTo: null,
    unclear: null,
    unclearAt: null,
    unsure: false,
    falseStart: false,
    orphan: false,
    exceptions: [],
  };
}

/** The calls of one roll call, and any statement of a vote on named items whose speaker is not clear. */
export type ParsedCalls = { calls: ParsedCall[]; strays: { from: number; to: number }[] };

/** How the notes between two points are read (noted.ts); handed in by the caller. */
export type NoteReader = (from: number, to: number) => NotesRead;

/** How far a member's answer in sentences, and what is said back to them, may run before the next name is called, in words. */
const OWN_STATEMENT = 150;

/**
 * A member who answers their name with a sentence that notes their own vote on particular items:
 * "Council Member Fife? I would like to register a no vote on item 6.26 due to the waivers … Otherwise,
 * aye. … Council member, that was an aye on the rest of the consent calendar? Yes." `from` is the word
 * after the name; the words run to the next name the clerk calls.
 *
 * Who is speaking is known from the roll call itself: the clerk has just called this member, and
 * calls the next one afterwards. What they say is read by the rules for a vote noted on items
 * (noted.ts), and it has to be that and nothing else: at least one note that names its items, none
 * that names another member, none that could not be read. Their answer on everything else is what
 * the answers in the same words say, when they all say the same: an answer that ends a sentence
 * ("Otherwise, aye.", "Yes.") or one said of the rest ("an aye on the rest of the consent calendar").
 * When they do not agree, or there is none, no answer is taken for the rest.
 *
 * Null when the words are not such a statement.
 */
export function ownStatement(tok: Tokens, names: NameIndex, notesIn: NoteReader, from: number, to: number, look: number): { exceptions: SpokenException[]; rest: { answer: Answer; at: number; to: number } | null; stop: number } | null {
  // Where the next name is called.
  let stop = -1;
  for (let s = sentenceEnd(tok, from); s < to && s - from <= OWN_STATEMENT; s = sentenceEnd(tok, s)) {
    const shape = tryCall(tok, names, s, look);
    if (shape && shape.shape !== "address" && shape.next <= to && (shape.answerAt === null || shape.answerAt < to) && (shape.match !== null || shape.hasTitle) && acceptable(tok, shape, look)) {
      stop = s;
      break;
    }
  }
  if (stop < 0) {
    if (to - from > OWN_STATEMENT) return null;
    stop = to;
  }
  const notes = notesIn(from, stop);
  // A vote said of the rest ("that was a no on the rest of the consent calendar?") names no item; it is
  // read below as the answer on the rest. Any other vote that could not be read leaves this unread.
  const ofTheRest = (span: { from: number; to: number }) => {
    for (let k = span.from; k < span.to; k++) if (readExceptionClause(tok, k)?.isDefault) return true;
    return false;
  };
  if (notes.partial.length === 0 || notes.noted.length > 0 || notes.unread.some((span) => !ofTheRest(span)) || notes.partial.some((note) => note.why !== "no-name")) return null;
  const exceptions = notes.partial.map((note) => ({ answer: note.answer, refs: note.refs, from: note.evidence.from, to: note.evidence.to }));
  const inANote = (at: number) => exceptions.some((exception) => at >= exception.from && at < exception.to);
  const said: { answer: Answer; at: number; to: number }[] = [];
  for (let k = from; k < stop; k++) {
    if (inANote(k)) continue;
    const answer = answerOf(tok.words[k].w);
    if (answer === null) continue;
    if (tok.end[k]) said.push({ answer, at: k, to: k + 1 });
    else {
      const clause = readExceptionClause(tok, k);
      if (clause && clause.isDefault) said.push({ answer, at: k, to: Math.min(clause.to, stop) });
      else if (clause) return null;
    }
  }
  const rest = said.length > 0 && said.every((one) => one.answer === said[0].answer && !tok.words[one.at].unsure) ? said[0] : null;
  return { exceptions, rest, stop };
}

/** Read every call between `from` and `to`. Words that are neither a name nor an answer are skipped as interruptions. */
export function parseCalls(tok: Tokens, names: NameIndex, from: number, to: number, notesIn?: NoteReader): ParsedCalls {
  const calls: ParsedCall[] = [];
  const strays: { from: number; to: number }[] = [];
  let waiting: ParsedCall | null = null;
  let current: ParsedCall | null = null;
  let gap = 0;
  // Whether everything since the name was hesitation ("um", "uh"). Real words between a name and an
  // answer mean the answer may belong to a name that was lost in them.
  let gapIsFiller = true;
  let i = from;
  // The caller found a call at `from`. It usually opens a sentence; it may also end the sentence that
  // states the motion ("...on roll for this: Council Member Brown, aye.").
  let fresh = true;
  // A name called while the name before it was still waiting for its answer: the later call -> the earlier.
  const backToBack = new Map<ParsedCall, ParsedCall>();
  // The member the clerk has just spoken to by name ("Council Member Gallo, you need to unmute
  // yourself."), and where the next sentence, their reply, starts.
  let addressed: ParsedCall | null = null;
  let replyAt = -1;

  const giveAnswer = (call: ParsedCall, answer: Answer, at: number, until: number) => {
    if (tok.words[at].unsure) {
      // Another speech model heard this answer differently. It is kept as what was heard, and it does
      // not settle the vote: only the announced count can.
      call.answer = null;
      call.heard = null;
      call.answerFrom = null;
      call.answerTo = null;
      call.unclear = bare(tok.words[at].w);
      call.unclearAt = at;
      call.unsure = true;
      return;
    }
    call.answer = answer;
    call.heard = tok.words
      .slice(at, until)
      .map((w) => w.w)
      .join(" ");
    call.answerFrom = at;
    call.answerTo = until;
    call.unclear = null;
    call.unclearAt = null;
    call.unsure = false;
  };

  // A call must end by `to`, but telling what kind it is may need the few words after it
  // ("And Chair Jenkins, motion passes...").
  const look = Math.min(tok.words.length, to + 12);
  const within = (shape: CallShape) => shape.next <= to && (shape.answerAt === null || shape.answerAt < to);

  while (i < to) {
    if (fresh) {
      const shape = tryCall(tok, names, i, look);
      // "Brown, aye. Pfeiff, aye. Gallo, aye.": a name the spelling does not settle, with its answer in
      // one sentence, straight after a member's call written the same way. Who it is, the calling order says.
      const sameWay = shape !== null && shape.shape === "answer" && !shape.match && !shape.hasTitle && current !== null && !current.orphan && current.memberId !== null && current.answerTo === i && current.answerFrom === current.nameTo;
      if (shape && within(shape) && (acceptable(tok, shape, look) || sameWay)) {
        const call = blankCall(shape.nameFrom, shape.nameTo, shape.calledAs);
        call.hasTitle = shape.hasTitle;
        if (shape.match) {
          call.score = shape.match.score;
          if (shape.match.strong) {
            call.memberId = shape.match.memberId;
            call.sure = true;
            call.matchedBy = "name";
          } else {
            call.leaning = shape.match.memberId;
          }
        }
        if (waiting !== null && gap === 0 && waiting.answer === null && waiting.unclear === null && !waiting.falseStart) backToBack.set(call, waiting);
        calls.push(call);
        current = call;
        gap = 0;
        gapIsFiller = true;
        if (shape.answerAt !== null && shape.answer !== null) {
          giveAnswer(call, shape.answer, shape.answerAt, shape.answerAt + 1);
          waiting = null;
          i = shape.answerAt + 1;
          fresh = tok.end[i - 1];
          // "…aye, but no on 5.41.": the member's own vote on particular items, said with the answer.
          const carve = shape.shape === "answer" ? ownCarveAt(tok, i, to) : null;
          if (carve) {
            call.exceptions.push(carve);
            i = carve.to;
            fresh = true;
          }
          if (shape.shape === "stated") {
            // The rest of the sentence ("for now") is not an answer to anything.
            call.stated = true;
            i = sentenceEnd(tok, shape.answerAt);
            fresh = true;
          }
        } else {
          call.falseStart = shape.shape === "dash";
          waiting = call;
          i = shape.next;
          fresh = true;
          if (shape.shape === "address") break;
        }
        continue;
      }

      // "Council Member Gallo, you need to unmute yourself.": the clerk speaks to a member she has
      // called and not heard. The sentence after it is that member's.
      if (shape && shape.shape === "address" && shape.match && shape.match.strong) {
        const memberId = shape.match.memberId;
        let pending: ParsedCall | null = null;
        for (const call of calls) if (call.memberId === memberId && call.answer === null && call.unclear === null) pending = call;
        if (pending) {
          addressed = pending;
          replyAt = sentenceEnd(tok, i);
        }
      }
      // "No, my answer is no.": said by the member the clerk has just spoken to. Every answer word in
      // the sentence has to say the same.
      if (addressed !== null && i === replyAt) {
        const stop = Math.min(sentenceEnd(tok, i), to);
        const at = ownAnswerAt(tok, i, stop);
        if (at !== null) {
          giveAnswer(addressed, answerOf(tok.words[at].w) as Answer, at, at + 1);
          if (waiting === addressed) waiting = null;
          addressed = null;
          gap = 0;
          gapIsFiller = true;
          i = stop;
          fresh = true;
          continue;
        }
        addressed = null;
      }

      // "Gallo? Present. Through the chair, is that an aye to open the public hearing? Aye.": straight
      // after a member's answer, or after their name when nothing came back, the clerk asks what the
      // answer is, and one word comes back. The reply is the member's answer. When the question names
      // one answer, "yes" or that same answer says it; anything else leaves the answer unclear.
      if (current !== null && !current.orphan && (current.answerTo === i || (waiting === current && gap === 0))) {
        const asked = askedAgain(tok, names, i, to, look);
        if (asked) {
          const before = (current.heard ?? "").replace(/[.,;:?!]+$/, "");
          if (asked.answer !== null) {
            giveAnswer(current, asked.answer, asked.at, asked.at + 1);
          } else {
            current.unclear = [before, bare(tok.words[asked.at].w)].filter((part) => part.length > 0).join(" / ");
            current.unclearAt = asked.at;
            current.answer = null;
            current.heard = null;
            current.answerFrom = null;
            current.answerTo = null;
          }
          current.stated = false;
          if (waiting === current) waiting = null;
          gap = 0;
          gapIsFiller = true;
          i = asked.at + 1;
          fresh = true;
          continue;
        }
      }

      // "Sawyer? Aye, here.": an answer said twice or put right, in one short sentence after the name.
      if (waiting !== null && gap === 0 && !waiting.falseStart && waiting.unclear === null) {
        const remark = answerRemark(tok, i, to);
        if (remark) {
          giveAnswer(waiting, remark.answer, remark.at, remark.at + 1);
          if (remark.putRight && waiting.answer !== null) {
            waiting.putRight = true;
            waiting.heard = tok.words
              .slice(i, remark.to)
              .map((w) => w.w)
              .join(" ");
          }
          waiting = null;
          gap = 0;
          gapIsFiller = true;
          i = remark.to;
          fresh = true;
          continue;
        }
      }

      // "Council Member Gallo? My answer is no.": the same, straight after the member's own call.
      if (waiting !== null && gap === 0 && !waiting.falseStart && waiting.unclear === null && !tok.end[i]) {
        const stop = Math.min(sentenceEnd(tok, i), to);
        const at = ownAnswerAt(tok, i, stop);
        if (at !== null) {
          giveAnswer(waiting, answerOf(tok.words[at].w) as Answer, at, at + 1);
          waiting = null;
          gap = 0;
          gapIsFiller = true;
          i = stop;
          fresh = true;
          continue;
        }
      }

      // "Council Member Fife? Is excused.": the clerk states it in a sentence of its own.
      if (waiting !== null && gap === 0 && !waiting.falseStart && waiting.unclear === null && (tok.plain[i] === "is" || tok.plain[i] === "was") && !tok.end[i]) {
        let k = i + 1;
        if (k < to && (tok.plain[k] === "also" || tok.plain[k] === "still" || tok.plain[k] === "currently")) k++;
        const stated = k < to ? STATED[tok.plain[k]] : undefined;
        if (stated !== undefined && sentenceEnd(tok, k) - k <= 3) {
          giveAnswer(waiting, stated, k, k + 1);
          waiting.stated = true;
          waiting = null;
          gap = 0;
          gapIsFiller = true;
          i = Math.min(sentenceEnd(tok, k), to);
          fresh = true;
          continue;
        }
      }

      // "Mr. Lavelle, President. I have to abstain on Bill 260.": said straight after the member's name.
      const firstPerson = current !== null && !current.orphan && gap === 0 ? firstPersonClauseAt(tok, i, to) : null;
      const clause = firstPerson ? { ...firstPerson, unreadable: false } : readExceptionClause(tok, i);
      // The member just called answers in sentences that note their own vote on particular items.
      if (!clause && notesIn && waiting !== null && waiting === current && gap === 0 && !waiting.falseStart && waiting.unclear === null && waiting.exceptions.length === 0 && !tok.end[i]) {
        const own = ownStatement(tok, names, notesIn, i, to, look);
        if (own) {
          for (const exception of own.exceptions) waiting.exceptions.push(exception);
          if (own.rest) {
            giveAnswer(waiting, own.rest.answer, own.rest.at, own.rest.to);
            waiting = null;
          }
          gap = 0;
          gapIsFiller = true;
          i = own.stop;
          fresh = true;
          continue;
        }
      }
      if (clause && current && gap > 0 && !gapIsFiller) {
        // Other words came between the last name and this statement ("Ms. No on item 1123..."): a name
        // may have been lost there, so it is not clear whose statement this is.
        strays.push({ from: i, to: clause.to });
        i = clause.to;
        fresh = true;
        continue;
      }
      if (clause && current) {
        // An unreadable clause is kept with no item numbers: the member voted differently on something
        // unknown. So is one whose answer word another speech model heard differently.
        if (clause.isDefault) giveAnswer(current, clause.answer, i, clause.to);
        else current.exceptions.push({ answer: clause.answer, refs: tok.words[i].unsure ? [] : clause.refs, from: i, to: clause.to });
        if (waiting === current) waiting = clause.isDefault ? null : waiting;
        gap = 0;
        gapIsFiller = true;
        i = clause.to;
        fresh = true;
        continue;
      }

      if (tok.end[i]) {
        const canWait = waiting !== null && (gap === 0 || (gap <= ATTACH_WITHIN && gapIsFiller));
        const answer = canWait && gap === 0 ? spokenAnswerOf(tok.words[i].w) : answerOf(tok.words[i].w);
        if (answer !== null) {
          if (canWait && waiting) {
            giveAnswer(waiting, answer, i, i + 1);
            waiting = null;
          } else {
            // "Alvarez? Flynn? Nay. Nay.": two names back to back, then two answers of the same kind,
            // one straight after the other. Both members gave that answer, whichever came first. Two
            // answers that differ are not shared out: the second stays an answer with no name.
            const later = calls.length > 0 ? calls[calls.length - 1] : null;
            const earlier = later ? backToBack.get(later) : undefined;
            if (later && earlier && later.answer === answer && later.answerTo === i && earlier.answer === null && earlier.unclear === null && !tok.words[i].unsure) {
              giveAnswer(earlier, answer, i, i + 1);
              backToBack.delete(later);
            } else {
              const orphan = blankCall(i, i, "");
              orphan.orphan = true;
              giveAnswer(orphan, answer, i, i + 1);
              calls.push(orphan);
              current = orphan;
            }
          }
          gap = 0;
          i++;
          fresh = true;
          continue;
        }
        // One word in the answer's place that is not an answer: "Flynn. Right."
        if (waiting && gap === 0 && waiting.unclear === null && !waiting.falseStart && isUnclearAnswer(tok, i)) {
          waiting.unclear = bare(tok.words[i].w);
          waiting.unclearAt = i;
          gap++;
          i++;
          fresh = true;
          continue;
        }
      }
    }

    // "Oh, all right, Council Member Fife is now present.": the clerk states the standing of a member
    // she has already called, in the middle of a sentence. It is a second call of that member; when
    // the two differ, neither is taken (rollcalls.ts, mergeRepeats).
    if (!fresh && i > from && tok.comma[i - 1]) {
      const again = tryCall(tok, names, i, look);
      if (again && again.shape === "stated" && again.match && again.match.strong && again.answerAt !== null && again.answer !== null && again.answerAt < to) {
        const memberId = again.match.memberId;
        if (calls.some((call) => call.memberId === memberId)) {
          const call = blankCall(again.nameFrom, again.nameTo, again.calledAs);
          call.hasTitle = again.hasTitle;
          call.score = again.match.score;
          call.memberId = memberId;
          call.sure = true;
          call.matchedBy = "name";
          giveAnswer(call, again.answer, again.answerAt, again.answerAt + 1);
          call.stated = true;
          calls.push(call);
          current = call;
          waiting = null;
          gap = 0;
          gapIsFiller = true;
          i = Math.min(sentenceEnd(tok, again.answerAt), to);
          fresh = true;
          continue;
        }
      }
    }

    // Other talk. After a word of apology the clerk starts again: "Watson— sorry, Sawyer?"
    if (APOLOGY.has(tok.plain[i]) && tok.comma[i] && i + 1 < to) {
      const again = tryCall(tok, names, i + 1, look);
      if (again && within(again) && acceptable(tok, again, look)) {
        if (waiting) waiting.falseStart = true;
        gap++;
        i++;
        fresh = true;
        continue;
      }
    }
    // Talk after a member's name that states a vote on something in words code does not read ("Aye.
    // Except no on the budget."): that member voted differently on something unknown.
    if (current && !current.orphan && i + 1 < to) {
      const stated = answerOf(tok.words[i].w);
      const carves = tok.plain[i] === "except" || tok.plain[i] === "excepting";
      // A question states no vote: "How are we saying aye on something we didn't even see?"
      const asks = /\?["'”’)]*$/.test(tok.words[Math.min(sentenceEnd(tok, i), to) - 1].w);
      if (!asks && (carves || (stated !== null && tok.plain[i + 1] === "on" && !tok.end[i]))) {
        const until = Math.min(sentenceEnd(tok, i), to);
        if (gap > 0 && !gapIsFiller) strays.push({ from: i, to: until });
        else if (!current.exceptions.some((exception) => exception.refs.length === 0)) current.exceptions.push({ answer: stated ?? "no", refs: [], from: i, to: until });
        // The rest of that sentence is part of the same statement.
        i = until;
        fresh = true;
        continue;
      }
    }
    if (!["um", "uh", "oh", "er", "ah", "hmm"].includes(tok.plain[i])) gapIsFiller = false;
    gap++;
    fresh = tok.end[i];
    i++;
  }
  return { calls, strays };
}

/** Whether a name-shaped stretch counts as a call inside a roll call. */
export function acceptable(tok: Tokens, shape: CallShape, limit: number): boolean {
  if (shape.shape === "address") {
    // "And Chair Jenkins, motion passes with a vote of 7 ayes": the last name, and no answer was caught.
    if (!shape.match) return false;
    const until = Math.min(limit, shape.next + 8, tok.words.length);
    for (let i = shape.next; i < until; i++) {
      if (tok.plain[i] === "motion" || tok.plain[i] === "passes" || tok.plain[i] === "fails" || tok.plain[i] === "carries") return true;
    }
    return false;
  }
  if (shape.match) return true;
  // An office word in a name's place ("Mr. Chairman?"): a call only when an answer follows at once.
  if (shape.office) return shape.shape === "bare" && isAnswerSentence(tok, shape.next);
  // An unrecognised name: believable after a title, or when an answer follows straight away.
  if (shape.shape === "answer") return shape.hasTitle;
  if (shape.shape === "bare") return shape.hasTitle || isAnswerSentence(tok, shape.next);
  return false;
}

/** A single-word sentence that could be a misheard answer rather than talk. */
function isUnclearAnswer(tok: Tokens, at: number): boolean {
  if (!startsSentence(tok, at) || !tok.end[at]) return false;
  const word = tok.plain[at];
  if (word.length === 0 || /^\d+$/.test(word)) return false;
  return !["thank", "thanks", "sorry", "okay", "ok", "um", "uh", "oh", "well", "so", "and", "alright", "please", "pardon", "what", "huh", "second", "wait"].includes(word);
}
