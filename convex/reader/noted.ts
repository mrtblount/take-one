// Votes a clerk or chair notes for a member, instead of the member saying so in their own answer:
// "to approve the consent calendar, noting Councilmember Houston's no on item 6.5". Such a note is
// said in the motion, before the first name is called, or after the last answer, before or in the
// announcement: "Noting Council Member Fife's no on item 6.33 as well."

import type { Answer, Exception, PartialNote, Span } from "./types";
import { countAt } from "./announcement";
import { answerOf, notedAnswer } from "./answers";
import { NOT_A_NAME } from "./calls";
import { isTitle, matchName, type NameIndex } from "./names";
import { on as isOn } from "./switches";
import { isNumeric, spanOf, type Tokens } from "./text";

/** A number as spoken, without the punctuation around it: "6.5", "2026-1123". */
export function cleanNumber(raw: string): string {
  return raw.replace(/^[#(]/, "").replace(/[.,;:?!)]+$/, "");
}

/**
 * Read a list of item numbers starting at `at`: "item 6.5", "items 6.5 and 6.14", "1123 and 1124".
 * A bare whole number after a numbered item takes its section: "6.6. 14" reads as 6.6 and 6.14.
 * The list may run across a full stop when a number follows it, because speech models split numbers.
 */
export function readItemList(tok: Tokens, at: number, limit: number): { refs: string[]; to: number } {
  const refs: string[] = [];
  let i = at;
  let section: string | null = null;
  let to = at;
  while (i < limit) {
    const word = tok.plain[i];
    // An item added late is said with its letter: "item S5.41", "S541". The letter is not part of the number.
    const lettered = isOn("TAKE_ONE_LETTERED_IN_NOTES") ? /^[A-Za-z]\.?(\d[\d.]*\d|\d)[.,;:?!)]*$/.exec(tok.words[i].w) : null;
    if (isNumeric(tok.words[i].w) || lettered) {
      // After a full stop, a number that counts votes is the count: "…on item 6.33. 7 ayes, 1 excused."
      if (i > at && tok.end[i - 1] && countAt(tok, i, limit)) break;
      const number = lettered ? lettered[1] : cleanNumber(tok.words[i].w);
      const dotted = /^(\d{1,3})\.(\d{1,3})$/.exec(number);
      if (dotted) {
        section = dotted[1];
        refs.push(number);
      } else if (section !== null && /^\d{1,2}$/.test(number)) {
        refs.push(`${section}.${number}`);
      } else {
        refs.push(number);
      }
      to = i + 1;
      i++;
      continue;
    }
    if (["item", "items", "bill", "bills", "number", "numbers", "resolution", "resolutions", "ordinance", "ordinances", "file", "files", "and", "or", "also"].includes(word)) {
      i++;
      continue;
    }
    break;
  }
  return { refs, to };
}

/** Titles that speak of more than one member: "Council Members Fife and Wang". */
const PLURAL_TITLES = new Set(["members", "councilmembers", "councilors", "councillors"]);

/** Words that go on from one note to the next: "…on item 6.33 and a no on item 6.34". */
const ON_TO_THE_NEXT = new Set(["and", "also", "with", "noting", "plus"]);
/** Words that may stand between those and the next note's name or answer. */
const BEFORE_THE_NEXT = new Set(["a", "an", "also", "noting", "with"]);

function isPossessive(raw: string): boolean {
  return /['’]s[.,;:]?$/i.test(raw);
}

/** A capitalised word that could be a name the reader does not know: not a number, an answer, or a word that is never a name. */
function mayBeAName(tok: Tokens, at: number): boolean {
  const word = tok.plain[at];
  return tok.cap[at] && word.length > 0 && !isNumeric(tok.words[at].w) && notedAnswer(word) === null && answerOf(tok.words[at].w) === null && !NOT_A_NAME.has(word) && word !== "noting";
}

/** Whether the words from `at` start another note: "a no on…", "also Council Member Dunn voting…". */
function startsANote(tok: Tokens, at: number, limit: number): boolean {
  let next = at;
  while (next < limit && BEFORE_THE_NEXT.has(tok.plain[next])) next++;
  return next < limit && (notedAnswer(tok.plain[next]) !== null || answerOf(tok.words[next].w) !== null || isTitle(tok.plain[next]));
}

/** A list of names as far as it could be read. */
type NameList = {
  memberIds: string[];
  /** The stretch the names (and their titles) take up. */
  from: number;
  to: number;
  /** A plural title introduces the list: "Council Members…". */
  plural: boolean;
  /**
   * The list goes on to someone who could not be read: "Boone and Quill", "Boone, Quill and Ellis",
   * "Boone and Council Member 5", "Boone and the Vice Mayor". `from` and `to` then take those words in.
   */
  open: boolean;
};

/** Read names starting at `at`: "Council Members Jenkins and Ramachandran". */
function readNames(tok: Tokens, names: NameIndex, at: number, limit: number): NameList {
  const memberIds: string[] = [];
  let i = at;
  let to = at;
  let plural = false;
  let open = false;
  // Since the last name read: a title has been said with no name after it; an "and" has been said.
  let titled = false;
  let joined = false;
  // The words stopped at the member the next note is about: "…and Council Member Dunn's no on item 4.4".
  let nextNote = false;
  while (i < limit) {
    const word = tok.plain[i];
    if (isTitle(word)) {
      titled = true;
      if (PLURAL_TITLES.has(word)) plural = true;
      i++;
      continue;
    }
    if (word === "and" || word === "the") {
      if (word === "and") {
        // "the Vice Mayor and Council Member Boone": somebody named by office alone stands before the "and".
        if (titled) open = true;
        joined = true;
      }
      i++;
      continue;
    }
    let found: { memberId: string; length: number; score: number } | null = null;
    let joinedWords = "";
    for (let length = 1; length <= 2 && i + length <= limit; length++) {
      const part = tok.plain[i + length - 1];
      // A name is one or two words, neither of them an answer or a title.
      if (part.length === 0 || answerOf(tok.words[i + length - 1].w) !== null || isTitle(part)) break;
      joinedWords += part;
      const match = matchName(names, joinedWords);
      if (match && match.strong && (!found || match.score > found.score)) found = { memberId: match.memberId, length, score: match.score };
      if (tok.end[i + length - 1] || tok.comma[i + length - 1]) break;
    }
    if (!found) break;
    // A name followed at once by an answer is a call in the roll call, not part of this list
    // ("...Jenkins and Council Member Brown, aye."). A name in the possessive owns the note that
    // follows ("…and Council Member Dunn's noes on item 4.4").
    const after = i + found.length;
    if ((after < limit && answerOf(tok.words[after].w) !== null) || isPossessive(tok.words[after - 1].w)) {
      nextNote = true;
      break;
    }
    if (!memberIds.includes(found.memberId)) memberIds.push(found.memberId);
    i += found.length;
    to = i;
    titled = false;
    joined = false;
    // The list ends with its sentence; what follows is the roll call itself.
    if (tok.end[i - 1]) return { memberIds, from: at, to, plural, open };
  }
  if (memberIds.length > 0 && !nextNote && !open) {
    // What the words after the last name are. A title with no name the reader knows after it is a
    // member who was not read. So is "and" before a word that neither is a name nor starts another note.
    if (titled) open = true;
    else if (joined) open = i >= limit || !startsANote(tok, i, limit);
    // "Boone, Quill and Ellis": a comma, and a capitalised word the reader does not know.
    else if (i < limit && tok.comma[to - 1] && mayBeAName(tok, i)) open = true;
    if (open) to = Math.min(limit, i + 1);
  }
  return { memberIds, from: at, to, plural, open };
}

/** The member a possessive names: "Houston's" -> Houston. */
function possessive(tok: Tokens, names: NameIndex, at: number): string | null {
  const raw = tok.words[at].w;
  if (!isPossessive(raw)) return null;
  const match = matchName(names, tok.plain[at].replace(/s$/, ""));
  return match && match.strong ? match.memberId : null;
}

/** Words that may sit between a member's name and the answer noted for them: "Councilmember Gallo voting no". */
const BETWEEN_NAME_AND_ANSWER = new Set(["voting", "votes", "voted", "is", "are", "was", "will", "be", "being", "as", "a", "an", "recording", "registering", "with", "also", "both"]);
/** Words that may sit between the answer and the word that introduces the items: "recusing herself from item 6.9". */
const BETWEEN_ANSWER_AND_ITEMS = new Set(["vote", "votes", "herself", "himself", "themselves", "themself", "itself"]);

/** Read names backwards from `at`: "Councilmembers Fife and Gallo" ending at `at`. */
function readNamesBefore(tok: Tokens, names: NameIndex, at: number, floor: number): NameList {
  const memberIds: string[] = [];
  let i = at;
  let from = at + 1;
  while (i >= floor) {
    const word = tok.plain[i];
    if (isTitle(word) || word === "and") {
      i--;
      continue;
    }
    let found: { memberId: string; length: number } | null = null;
    const one = matchName(names, word);
    if (one && one.strong) found = { memberId: one.memberId, length: 1 };
    if (i - 1 >= floor) {
      const two = matchName(names, tok.plain[i - 1] + word);
      if (two && two.strong && (!one || two.score >= one.score)) found = { memberId: two.memberId, length: 2 };
    }
    if (!found) break;
    if (!memberIds.includes(found.memberId)) memberIds.unshift(found.memberId);
    i -= found.length;
    from = i + 1;
    while (from > floor && isTitle(tok.plain[from - 1])) from--;
  }
  return { memberIds, from, to: at + 1, plural: false, open: false };
}

/**
 * The titles straight before `from`, and whether the list that starts there goes on backwards to
 * someone who could not be read: "Quill and Ellis voting no", "Council Members Quill, Ellis and Frost
 * voting no", "the Vice Mayor and Council Member Ellis voting no", "Ellis and Dunn's no" (the possessive
 * takes one owner). `ownTitles`: how many titles stand straight before the first name read.
 * `lastEnd`: where the note before this one ended; an "and" straight after it joins two notes, not two names.
 */
function lookBefore(tok: Tokens, names: NameIndex, from: number, ownTitles: number, floor: number, lastEnd: number): { from: number; plural: boolean; open: boolean } {
  let plural = false;
  for (let i = from; i < from + ownTitles; i++) if (PLURAL_TITLES.has(tok.plain[i])) plural = true;
  const before = from - 1;
  if (before < floor) return { from, plural, open: false };
  const takeIn = (at: number) => {
    let start = at;
    while (start > floor && isTitle(tok.plain[start - 1])) start--;
    return { from: start, plural, open: true };
  };
  /** A word standing where a name would: a name, a title by itself ("the Vice Mayor"), a capitalised word, or any word after a title. */
  const inANamesPlace = (at: number): boolean => {
    const word = tok.plain[at];
    if (word.length === 0 || notedAnswer(word) !== null || answerOf(tok.words[at].w) !== null) return false;
    if (isTitle(word)) return true;
    if (at - 1 >= floor && isTitle(tok.plain[at - 1])) return true;
    const match = matchName(names, word);
    return (match !== null && match.strong) || mayBeAName(tok, at);
  };
  if (tok.plain[before] === "and") {
    const other = before - 1;
    // "…on item 4.3 and Council Member Dunn's no on item 4.4": the "and" joins this note to the one before.
    if (other < floor || other < lastEnd) return { from, plural, open: false };
    return inANamesPlace(other) ? takeIn(other) : { from, plural, open: false };
  }
  // "Council Members Quill, Ellis and Frost", "Council Members 5, Boone and Ellis": a comma after a
  // word that stands in a name's place.
  if (tok.comma[before] && before >= lastEnd && !isTitle(tok.plain[before]) && notedAnswer(tok.plain[before]) === null) {
    const titled = before - 1 >= floor && isTitle(tok.plain[before - 1]);
    if (titled || (ownTitles === 0 && mayBeAName(tok, before))) return takeIn(before);
  }
  return { from, plural, open: false };
}

/** A note whose items were read and whose members were not, and where its answer word stands. */
type Half = PartialNote & { at: number };

/**
 * How many words at `at` say that a note adds to what was said before, and say nothing more: "as well"
 * (2), "also" or "too" (1), at the end of a sentence or a clause. 0 when the words there are anything else.
 */
function addsOn(tok: Tokens, at: number, to: number): number {
  if (at >= to || tok.end[at - 1] || tok.comma[at - 1]) return 0;
  const length = tok.plain[at] === "as" && at + 1 < to && tok.plain[at + 1] === "well" ? 2 : tok.plain[at] === "also" || tok.plain[at] === "too" ? 1 : 0;
  return length > 0 && (at + length >= to || tok.end[at + length - 1] || tok.comma[at + length - 1]) ? length : 0;
}

/**
 * Whether the list of items that ends just before `at` is finished there: by punctuation, by the end
 * of the motion, by the names that follow ("from Council Member…"), by words that start another note,
 * by a word that says the note adds to what was said before ("as well", "also", "too"), or by a word
 * that begins the reason for the vote ("a no vote on item 6.26 due to the waivers"). "On items
 * 6.33 through 6.36" and "on item 6.33 and the two after it" go on in words code does not read, and a
 * list that may be longer than what was read cannot say where the doubt lies.
 */
function listEnds(tok: Tokens, at: number, to: number): boolean {
  if (at >= to || tok.end[at - 1] || tok.comma[at - 1]) return true;
  if (["from", "by", "for"].includes(tok.plain[at])) return true;
  if (addsOn(tok, at, to) > 0) return true;
  if (GIVES_A_REASON.has(tok.plain[at])) return true;
  if (!ON_TO_THE_NEXT.has(tok.plain[at])) return false;
  let next = at + 1;
  while (next < to && BEFORE_THE_NEXT.has(tok.plain[next])) next++;
  return next < to && (notedAnswer(tok.plain[next]) !== null || isTitle(tok.plain[next]));
}

/** Words that begin the reason for a vote. A list of items does not go on with one of them. */
const GIVES_A_REASON = new Set(["because", "due", "since"]);
/** Words that carry a list of items on past the numbers that were read: "items 4.2 through 4.4". */
const CARRIES_ON = new Set(["through", "thru", "including", "onward", "onwards"]);
/** After "and the": words that speak of more items of the list ("and the one after it", "and the next two", "and the rest"). */
const OF_ITEMS = new Set(["one", "ones", "two", "three", "four", "five", "six", "next", "following", "rest", "remaining", "remainder", "balance", "other", "others", "last", "first", "same", "item", "items", "ordinance", "ordinances", "resolution", "resolutions"]);
/** After "and", "or" or "plus": words that speak of more items without numbering them: "and the one after it". */
const MORE_OF_THEM = new Set(["the", "all", "both", "every", "each", "other", "others", "next", "following", "rest", "remaining", "any", "everything"]);

/**
 * Whether the list of items that ends just before `at` plainly goes on in words that were not read:
 * "items 4.2 through 4.4", "item 4.2 and the one after it", "item 4.2 as well as the towing contract".
 * A note that names its members is not taken on the part of its list that happened to be numbers.
 */
function listGoesOn(tok: Tokens, at: number, to: number): boolean {
  if (at >= to || tok.end[at - 1] || tok.comma[at - 1]) return false;
  const word = tok.plain[at];
  const next = at + 1 < to ? tok.plain[at + 1] : "";
  if (CARRIES_ON.has(word)) return true;
  if ((word === "to" || word === "until") && at + 1 < to && (isNumeric(tok.words[at + 1].w) || MORE_OF_THEM.has(next) || next === "end")) return true;
  if ((word === "and" || word === "or" || word === "plus") && MORE_OF_THEM.has(next)) {
    // "…and the one after it" goes on. "…and the amendment read in for item 5.7" is the next clause of
    // the motion: after "the", only a word that speaks of items carries the list on.
    if (next !== "the" || !isOn("TAKE_ONE_AND_THE_NEXT_CLAUSE")) return true;
    return at + 2 < to && OF_ITEMS.has(tok.plain[at + 2]);
  }
  return word === "as" && next === "well" && at + 2 < to && tok.plain[at + 2] === "as";
}

/**
 * Read the notes between `from` and `to`. `noted`: complete notes, with a member, an answer and at
 * least one item number together. `halves`: notes that name their items and not, for certain, their
 * members. `broken`: where a note stands that names a member and was still not read: its list of
 * items goes on in words that were not read.
 */
function scan(tok: Tokens, names: NameIndex, from: number, to: number): { noted: Exception[]; halves: Half[]; broken: number[] } {
  const noted: Exception[] = [];
  const halves: Half[] = [];
  const broken: number[] = [];
  // Where the last half ended. Its words are spoken for: a later note does not take a name from them
  // ("abstentions on item 6.14 from Council Member Jenkins and a no on item 6.20" does not say Jenkins
  // voted no on 6.20).
  let floor = from;
  // Where the last complete note ended.
  let lastEnd = from;
  for (let a = from; a < to; a++) {
    const answer: Answer | null = notedAnswer(tok.plain[a]);
    if (answer === null) continue;
    // Where the items are named: "<answer> [vote] on item ...", "recusing herself from item ...".
    let on = a + 1;
    while (on < to && BETWEEN_ANSWER_AND_ITEMS.has(tok.plain[on])) on++;
    if (on >= to || !["on", "from", "for"].includes(tok.plain[on])) continue;
    let items = readItemList(tok, on + 1, to);
    // "the no vote for Ramachandran for item 5.41": the same three things in another order, the
    // names before the items.
    let namedFirst: NameList | null = null;
    if (items.refs.length === 0 && isOn("TAKE_ONE_NAMES_BEFORE_ITEMS") && ["for", "from", "by"].includes(tok.plain[on])) {
      const who = readNames(tok, names, on + 1, to);
      if (who.memberIds.length > 0 && who.to < to && ["on", "for"].includes(tok.plain[who.to])) {
        const after = readItemList(tok, who.to + 1, to);
        if (after.refs.length > 0) {
          items = after;
          namedFirst = who;
        }
      }
    }
    if (items.refs.length === 0) continue;

    let memberIds: string[] = [];
    let start = a;
    // "…on item 6.33 as well": the words that say the note is an addition belong to it.
    let end = items.to + addsOn(tok, items.to, to);
    // The words speak of more members than were read: a plural title with one name, or a list of
    // names that goes on to a word the reader does not know.
    let severalByTitle = false;
    let open = false;
    if (namedFirst) {
      memberIds = namedFirst.memberIds;
      severalByTitle = namedFirst.plural && namedFirst.memberIds.length === 1;
      open = namedFirst.open;
    }
    // "Houston's no on item 6.5"
    if (memberIds.length === 0 && a > floor) {
      const owner = possessive(tok, names, a - 1);
      if (owner) {
        memberIds = [owner];
        start = a - 1;
        while (start > floor && isTitle(tok.plain[start - 1])) start--;
        const before = lookBefore(tok, names, start, a - 1 - start, floor, lastEnd);
        severalByTitle = before.plural;
        open = before.open;
        start = before.from;
      }
    }
    // "abstentions on item 6.14 from Council Members Jenkins and Ramachandran"
    if (memberIds.length === 0 && items.to < to && ["from", "by", "for"].includes(tok.plain[items.to])) {
      const who = readNames(tok, names, items.to + 1, to);
      if (who.memberIds.length > 0) {
        memberIds = who.memberIds;
        end = who.to;
        severalByTitle = who.plural && who.memberIds.length === 1;
        open = who.open;
      }
    }
    // "Councilmember Gallo voting no on item 5", "Councilmembers Fife and Gallo abstaining on item 3"
    if (memberIds.length === 0) {
      let k = a - 1;
      while (k > floor && BETWEEN_NAME_AND_ANSWER.has(tok.plain[k])) k--;
      if (k >= floor) {
        const who = readNamesBefore(tok, names, k, floor);
        if (who.memberIds.length > 0) {
          memberIds = who.memberIds;
          // The titles that stand straight before the first name read.
          let first = who.from;
          while (first < k && isTitle(tok.plain[first])) first++;
          const before = lookBefore(tok, names, who.from, first - who.from, floor, lastEnd);
          severalByTitle = before.plural && who.memberIds.length === 1;
          open = before.open;
          start = before.from;
        }
      }
    }
    if (memberIds.length === 0) {
      // Nobody was read. The words standing where the names would be are part of the note all the
      // same: "from Council Member Zorbit" after the items, "Council Member 5's" or "Council Member 5
      // recording a" before the answer.
      if (items.to < to && ["from", "by", "for"].includes(tok.plain[items.to])) {
        let tail = items.to + 1;
        while (tail < to && (isTitle(tok.plain[tail]) || tok.plain[tail] === "the")) tail++;
        if (tail < to && notedAnswer(tok.plain[tail]) === null && !tok.end[tail - 1]) tail++;
        end = tail;
      }
      const least = Math.max(floor, lastEnd);
      let k = a - 1;
      if (k >= least && !isPossessive(tok.words[k].w)) while (k > least && BETWEEN_NAME_AND_ANSWER.has(tok.plain[k])) k--;
      if (k >= least && (isPossessive(tok.words[k].w) || (k - 1 >= least && isTitle(tok.plain[k - 1]) && !BETWEEN_NAME_AND_ANSWER.has(tok.plain[k]) && notedAnswer(tok.plain[k]) === null))) {
        start = k;
        while (start > least && isTitle(tok.plain[start - 1])) start--;
      }
    }
    // "abstentions ... from Council Members Jenkins": a plural with one name means a name was lost.
    const oneForSeveral = PLURALS.has(tok.plain[a]) && memberIds.length < 2;
    // The same goes for a plural title with one name ("from Council Members Wong"), and for a list of
    // names that goes on to a word the reader does not know ("from Council Members Wong and 5").
    const lost = memberIds.length > 0 && (severalByTitle || open);
    if (memberIds.length === 0 || oneForSeveral || lost) {
      // The items are known and the members are not. That is a half only where the words do note a
      // vote ("aye on item 5" with no name, or a "No." that happens to stand before "On item 5", is
      // passed over as it always was), and only when the list of items is known to be whole. A note
      // that names a member is a note whatever its answer; it is never passed over.
      const whole = listEnds(tok, items.to, to);
      if (whole && (lost || notesAVote(tok, from, a, to))) {
        halves.push({ at: a, answer, refs: items.refs, named: memberIds, evidence: spanOf(tok.words, start, end), why: memberIds.length === 0 ? "no-name" : open ? "name-not-read" : "one-name-for-several" });
        floor = Math.max(floor, end);
      } else if (lost) {
        broken.push(a);
      }
      continue;
    }
    // "Houston's no on items 6.5 through 6.8": the members are known and the items are not all known.
    // What is known stands: the member's vote on the items that were read. What is not known is which
    // other items it covers, so the note is kept a second time with no item, which leaves that
    // member's vote on everything else unstated (decide.ts) and takes nothing from anybody else.
    if (listGoesOn(tok, items.to, to)) {
      if (!isOn("TAKE_ONE_NARROW_NAMED_LIST")) {
        broken.push(a);
        continue;
      }
      for (const memberId of memberIds) noted.push({ memberId, answer, refs: [], evidence: spanOf(tok.words, start, end), saidBy: "clerk" });
    }
    for (const memberId of memberIds) {
      noted.push({ memberId, answer, refs: items.refs, evidence: spanOf(tok.words, start, end), saidBy: "clerk" });
    }
    lastEnd = Math.max(lastEnd, end);
    a = Math.max(a, end - 1);
  }
  return { noted, halves, broken };
}

/**
 * Find votes noted for named members between `from` and `to` (the clerk's statement of the motion).
 * Only complete notes are returned: a member, an answer and at least one item number together.
 */
export function readNoted(tok: Tokens, names: NameIndex, from: number, to: number): Exception[] {
  return scan(tok, names, from, to).noted;
}

/** Answer nouns that speak of more than one member. */
const PLURALS = new Set(["abstentions", "recusals", "noes", "nos", "nays", "ayes"]);

const ABSTAIN_WORDS = new Set(["abstain", "abstains", "abstained", "abstaining", "abstention", "abstentions", "recuse", "recuses", "recused", "recusing", "recusal", "recusals"]);
const NO_WORDS = new Set(["no", "nos", "noes", "nay", "nays"]);

/** Whether the word at `a` notes someone's vote: an abstention or a recusal, or a no said of a vote and not in passing. */
function notesAVote(tok: Tokens, from: number, a: number, to: number): boolean {
  const word = tok.plain[a];
  if (ABSTAIN_WORDS.has(word)) return true;
  if (!NO_WORDS.has(word)) return false;
  const next = a + 1 < to ? tok.plain[a + 1] : "";
  const after = a + 2 < to ? tok.plain[a + 2] : "";
  const before = a > from ? tok.plain[a - 1] : "";
  const owned = a > from && isPossessive(tok.words[a - 1].w);
  return owned || ["voting", "votes", "voted", "registering", "recording", "noting"].includes(before) || ((next === "vote" || next === "votes") && ["on", "from", "for", "by"].includes(after)) || (next === "on" && !tok.end[a]);
}

/** Two answers that say the same thing of a member: an abstention and a recusal, an absence and an excuse. */
export function sameKind(a: Answer, b: Answer): boolean {
  const kind = (answer: Answer) => (answer === "recused" ? "abstain" : answer === "excused" ? "absent" : answer);
  return kind(a) === kind(b);
}

/**
 * Whether the word at `a`, said after the roll call with no item, only says again what the members
 * it names answered: "8 ayes, Council Member Kaplan abstaining", when Kaplan answered "Abstain".
 * It then notes nothing the roll call does not already hold.
 */
function restates(tok: Tokens, names: NameIndex, from: number, a: number, to: number, answers: Map<string, Answer>): boolean {
  const answer = notedAnswer(tok.plain[a]);
  if (answer === null) return false;
  const who = saidOf(tok, names, from, a, to);
  if (!who || who.memberIds.length === 0 || who.open || (who.plural && who.memberIds.length === 1)) return false;
  return who.memberIds.every((memberId) => {
    const heard = answers.get(memberId);
    return heard !== undefined && sameKind(heard, answer);
  });
}

/**
 * The members an answer word at `a` is said of, when it is said with no item: "Kaplan's abstention",
 * "an aye from Council Member Fife", "Council Members Fife and Wang voting no". Null when no name
 * stands with it.
 */
function saidOf(tok: Tokens, names: NameIndex, from: number, a: number, to: number): NameList | null {
  let who: NameList | null = null;
  const owner = a > from ? possessive(tok, names, a - 1) : null;
  if (owner) {
    let start = a - 1;
    while (start > from && isTitle(tok.plain[start - 1])) start--;
    const before = lookBefore(tok, names, start, a - 1 - start, from, from);
    who = { memberIds: [owner], from: before.from, to: a, plural: before.plural, open: before.open };
  } else if (a + 1 < to && ["from", "by"].includes(tok.plain[a + 1])) {
    who = readNames(tok, names, a + 2, to);
    if (who.plural && who.memberIds.length === 1) who.open = true;
  } else if (isOn("TAKE_ONE_NARROW_NAMED_NO_ITEM") && a + 2 < to && (tok.plain[a + 1] === "vote" || tok.plain[a + 1] === "votes") && ["from", "by", "for"].includes(tok.plain[a + 2]) && readNames(tok, names, a + 3, to).memberIds.length > 0) {
    // "the no vote for Ramachandran"
    who = readNames(tok, names, a + 3, to);
    if (who.plural && who.memberIds.length === 1) who.open = true;
  } else {
    let k = a - 1;
    while (k > from && BETWEEN_NAME_AND_ANSWER.has(tok.plain[k])) k--;
    if (k >= from) {
      const read = readNamesBefore(tok, names, k, from);
      if (read.memberIds.length > 0) {
        let first = read.from;
        while (first < k && isTitle(tok.plain[first])) first++;
        const before = lookBefore(tok, names, read.from, first - read.from, from, from);
        who = { ...read, plural: before.plural && read.memberIds.length === 1, open: before.open || (before.plural && read.memberIds.length === 1) };
      }
    }
  }
  return who;
}

/** A vote said for a member after the roll call that is not the vote they answered. */
export type SaidOtherwise = { memberId: string; answer: Answer; evidence: Span };

/**
 * Members for whom the words between `from` and `to`, after the roll call, state another vote than
 * the one heard for them in it (`answers`), with no item: the clerk calls "Councilmember Fife is
 * excused", and before the result somebody says "an aye from long distance, aye from Councilmember
 * Fife". Two different votes have then been said for that member in one roll call. A count ("7 ayes,
 * 1 no") is the announcement's business, and a vote said on an item is a note on that item; neither
 * is looked at here. Nor are words that say again what the member answered.
 */
export function saidOtherwiseAfter(tok: Tokens, names: NameIndex, from: number, to: number, answers: Map<string, Answer>): SaidOtherwise[] {
  const found: SaidOtherwise[] = [];
  for (let a = from; a < to; a++) {
    const answer = notedAnswer(tok.plain[a]);
    if (answer === null) continue;
    if ((a > from && countAt(tok, a - 1, to)?.length === 2) || countAt(tok, a, to) !== null) continue;
    let on = a + 1;
    while (on < to && BETWEEN_ANSWER_AND_ITEMS.has(tok.plain[on])) on++;
    if (on < to && ["on", "from", "for"].includes(tok.plain[on]) && readItemList(tok, on + 1, to).refs.length > 0) continue;
    const who = saidOf(tok, names, from, a, to);
    if (!who || who.memberIds.length === 0 || who.open || (who.plural && who.memberIds.length === 1)) continue;
    // "The no vote for Ramachandran for item 5.41": the items come after the names. It is a vote noted
    // on those items, and is read as that.
    if (who.to > a && who.to < to && ["on", "for"].includes(tok.plain[who.to]) && readItemList(tok, who.to + 1, to).refs.length > 0) continue;
    // Names that stand before the answer are in its sentence: "Thank you, Council Member Fife. No
    // further items." says nothing of Fife's vote.
    let apart = false;
    for (let k = who.to - 1; k < a; k++) if (k >= from && tok.end[k]) apart = true;
    if (apart) continue;
    for (const memberId of who.memberIds) {
      const heard = answers.get(memberId);
      if (heard === undefined || sameKind(heard, answer) || found.some((one) => one.memberId === memberId)) continue;
      found.push({ memberId, answer, evidence: spanOf(tok.words, Math.min(who.from, a), Math.max(who.to, a + 1)) });
    }
  }
  return found;
}

/** What the words between two points say about votes on particular items, in three piles. */
export type NotesRead = { noted: Exception[]; partial: PartialNote[]; unread: Span[] };

/**
 * Everything the words between `from` and `to` say about votes on particular items, in three piles.
 * The words are the motion (up to the first name called) or, with `after`, what is said between the
 * last answer and the end of the announcement.
 *
 * `noted`: complete notes, as `readNoted` gives them.
 *
 * `partial`: notes that name their items and not, for certain, their members: no name could be read,
 * the words speak of several members (a plural answer noun or a plural title) and one name was read,
 * or the list of names goes on to a word the reader does not know. Somebody's vote on those items
 * differs, and it is not known whose, so nobody's vote on them can be stated from the roll call.
 *
 * `unread`: words that note a vote and could not be read even that far: an abstention or a no with no
 * item that code could make out. A roll call that carries such a note cannot be turned into votes by
 * code, because somebody's vote differs and it is not known whose or on what.
 *
 * After the roll call two kinds of words are not notes. A count is the announcement's own business
 * ("7 ayes, 1 abstention"). And words that name a member and no item, and say what that member
 * answered in the roll call (`after.answers`, by member), add nothing ("…with Council Member Kaplan
 * abstaining").
 */
/** An item number as two statements of it are compared: "item 6.9" and "6.9", "1117" and "2026-1117". */
function sameItem(a: string, b: string): boolean {
  const x = a.replace(/[^0-9.]/g, "").replace(/\.+$/, "");
  const y = b.replace(/[^0-9.]/g, "").replace(/\.+$/, "");
  if (x.length === 0 || y.length === 0) return false;
  return x === y || (x.length >= 3 && y.length >= 3 && (x.endsWith(y) || y.endsWith(x)));
}

/**
 * Whether a half-read note is a count of votes that are already known: its answer word has a number
 * before it ("1 no on 1117", "the 1 no vote on item 6.9"), and for each item it names exactly that
 * many members' votes of that kind on the item have been read already, each with its member.
 */
function talliesWhatWasStated(tok: Tokens, from: number, to: number, half: Half, stated: { memberId: string; answer: Answer; refs: string[] }[]): boolean {
  if (half.at <= from) return false;
  const counted = countAt(tok, half.at - 1, to);
  if (!counted || counted.length !== 2) return false;
  return half.refs.every((ref) => {
    const members = new Set(stated.filter((one) => sameKind(one.answer, half.answer) && one.refs.some((other) => sameItem(other, ref))).map((one) => one.memberId));
    return members.size === counted.value;
  });
}

export function readNotes(tok: Tokens, names: NameIndex, from: number, to: number, after?: { answers: Map<string, Answer>; stated?: { memberId: string; answer: Answer; refs: string[] }[] }): NotesRead {
  const { noted, halves, broken } = scan(tok, names, from, to);
  const unread: Span[] = [];
  const around = (a: number) => spanOf(tok.words, Math.max(from, a - 4), Math.min(to, a + 6));
  for (const a of broken) unread.push(around(a));
  for (let a = from; a < to; a++) {
    if (!notesAVote(tok, from, a, to) || broken.includes(a)) continue;
    if (noted.some((exception) => a >= exception.evidence.from && a < exception.evidence.to)) continue;
    if (halves.some((half) => half.at === a)) continue;
    if (after) {
      const counted = (a > from && countAt(tok, a - 1, to)?.length === 2) || countAt(tok, a, to) !== null;
      if (counted || restates(tok, names, from, a, to, after.answers)) continue;
    }
    // No item could be read. When the words name whose vote it is ("noting Council Member Fife's
    // abstention", "the no vote for Ramachandran for item …"), the doubt is about that member: the note
    // is kept with no item, which leaves that member's votes unstated and nobody else's.
    const whose = isOn("TAKE_ONE_NARROW_NAMED_NO_ITEM") ? saidOf(tok, names, from, a, to) : null;
    const answer = notedAnswer(tok.plain[a]);
    // Not when the words speak of more members than they name ("abstentions from Council Member Frost"):
    // then somebody who is not named is in doubt as well.
    // Nor when they count votes ("…and one recusal"): a number of votes is nobody's name.
    const several = PLURALS.has(tok.plain[a]) || (a + 1 < to && tok.plain[a + 1] === "votes");
    const counted = a > from && countAt(tok, a - 1, to)?.length === 2;
    if (whose && answer !== null && !counted && whose.memberIds.length > 0 && !whose.open && !(whose.plural && whose.memberIds.length === 1) && !(several && whose.memberIds.length < 2)) {
      for (const memberId of whose.memberIds) noted.push({ memberId, answer, refs: [], evidence: spanOf(tok.words, Math.min(whose.from, a), Math.max(whose.to, a + 1)), saidBy: "clerk" });
      continue;
    }
    unread.push(around(a));
  }
  // After the roll call, "1 no on 1117" may be the clerk's tally of noes already stated: one member
  // answered "no on 1117", or the motion noted one member's no on it by name. Then it tells nothing new
  // and is the announcement's business (announcement.ts). When the number is not the number of such
  // votes already read, somebody's vote differs from their answer and it is not known whose: a note.
  const partial = after ? halves.filter((half) => !talliesWhatWasStated(tok, from, to, half, after.stated ?? [])) : halves;
  // A complete note and a half-read one that share words cannot both be right about them. Both name
  // their items, so the doubt lies on those items: the complete note is carried as one more half-read
  // note, and its items are blank for everyone like the other's.
  const sharesWords = (exception: Exception) => partial.some((half) => exception.evidence.from < half.evidence.to && exception.evidence.to > half.evidence.from);
  const shared = noted.filter((exception) => exception.refs.length > 0 && sharesWords(exception));
  // A named note with no item, or whose list of items goes on, that shares words with a half-read
  // note: nothing says which reading of those words is right, and what is left of the doubt has
  // neither a member nor an item to rest on. That one still stops the roll call.
  const tangled = noted.filter((exception) => exception.refs.length === 0 && sharesWords(exception));
  for (const exception of tangled) unread.push(exception.evidence);
  const halfRead: PartialNote[] = partial.map(({ answer, refs, named, evidence, why }) => ({ answer, refs, named, evidence, why }));
  if (isOn("TAKE_ONE_NARROW_SHARED_WORDS")) {
    for (const exception of shared) halfRead.push({ answer: exception.answer, refs: exception.refs, named: [exception.memberId], evidence: exception.evidence, why: "name-not-read" });
    return { noted: noted.filter((exception) => !shared.includes(exception) && !tangled.includes(exception)), partial: halfRead, unread };
  }
  for (const exception of shared) unread.push(exception.evidence);
  return { noted: noted.filter((exception) => !tangled.includes(exception)), partial: halfRead, unread };
}
