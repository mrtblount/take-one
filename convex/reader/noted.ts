// Votes a clerk or chair notes for a member inside the motion, instead of the member saying so in
// their own answer: "to approve the consent calendar, noting Councilmember Houston's no on item 6.5".

import type { Answer, Exception, PartialNote, Span } from "./types";
import { answerOf, notedAnswer } from "./answers";
import { isTitle, matchName, type NameIndex } from "./names";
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
    if (isNumeric(tok.words[i].w)) {
      const number = cleanNumber(tok.words[i].w);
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

/** Read names starting at `at`: "Council Members Jenkins and Ramachandran". */
function readNames(tok: Tokens, names: NameIndex, at: number, limit: number): { memberIds: string[]; to: number } {
  const memberIds: string[] = [];
  let i = at;
  let to = at;
  while (i < limit) {
    const word = tok.plain[i];
    if (isTitle(word) || word === "and" || word === "the") {
      i++;
      continue;
    }
    let found: { memberId: string; length: number; score: number } | null = null;
    let joined = "";
    for (let length = 1; length <= 2 && i + length <= limit; length++) {
      const part = tok.plain[i + length - 1];
      // A name is one or two words, neither of them an answer or a title.
      if (part.length === 0 || answerOf(tok.words[i + length - 1].w) !== null || isTitle(part)) break;
      joined += part;
      const match = matchName(names, joined);
      if (match && match.strong && (!found || match.score > found.score)) found = { memberId: match.memberId, length, score: match.score };
      if (tok.end[i + length - 1] || tok.comma[i + length - 1]) break;
    }
    if (!found) break;
    // A name followed at once by an answer is a call in the roll call, not part of this list
    // ("...Jenkins and Council Member Brown, aye.").
    const after = i + found.length;
    if (after < limit && answerOf(tok.words[after].w) !== null) break;
    if (!memberIds.includes(found.memberId)) memberIds.push(found.memberId);
    i += found.length;
    to = i;
    // The list ends with its sentence; what follows is the roll call itself.
    if (tok.end[i - 1]) break;
  }
  return { memberIds, to };
}

/** The member a possessive names: "Houston's" -> Houston. */
function possessive(tok: Tokens, names: NameIndex, at: number): string | null {
  const raw = tok.words[at].w;
  if (!/['’]s[.,;:]?$/i.test(raw)) return null;
  const match = matchName(names, tok.plain[at].replace(/s$/, ""));
  return match && match.strong ? match.memberId : null;
}

/** Words that may sit between a member's name and the answer noted for them: "Councilmember Gallo voting no". */
const BETWEEN_NAME_AND_ANSWER = new Set(["voting", "votes", "voted", "is", "are", "was", "will", "be", "being", "as", "a", "an", "recording", "registering", "with", "also", "both"]);
/** Words that may sit between the answer and the word that introduces the items: "recusing herself from item 6.9". */
const BETWEEN_ANSWER_AND_ITEMS = new Set(["vote", "votes", "herself", "himself", "themselves", "themself", "itself"]);

/** Read names backwards from `at`: "Councilmembers Fife and Gallo" ending at `at`. */
function readNamesBefore(tok: Tokens, names: NameIndex, at: number, floor: number): { memberIds: string[]; from: number } {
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
  return { memberIds, from };
}

/** A note whose items were read and whose members were not, and where its answer word stands. */
type Half = PartialNote & { at: number };

/** Words that go on from one note to the next: "…on item 6.33 and a no on item 6.34". */
const ON_TO_THE_NEXT = new Set(["and", "also", "with", "noting", "plus"]);
/** Words that may stand between those and the next note's name or answer. */
const BEFORE_THE_NEXT = new Set(["a", "an", "also", "noting", "with"]);

/**
 * Whether the list of items that ends just before `at` is finished there: by punctuation, by the end
 * of the motion, by the names that follow ("from Council Member…"), or by words that start another
 * note. "On items 6.33 through 6.36" and "on item 6.33 and the two after it" go on in words code does
 * not read, and a list that may be longer than what was read cannot say where the doubt lies.
 */
function listEnds(tok: Tokens, at: number, to: number): boolean {
  if (at >= to || tok.end[at - 1] || tok.comma[at - 1]) return true;
  if (["from", "by", "for"].includes(tok.plain[at])) return true;
  if (!ON_TO_THE_NEXT.has(tok.plain[at])) return false;
  let next = at + 1;
  while (next < to && BEFORE_THE_NEXT.has(tok.plain[next])) next++;
  return next < to && (notedAnswer(tok.plain[next]) !== null || isTitle(tok.plain[next]));
}

/**
 * Read the notes between `from` and `to` (the clerk's statement of the motion). `noted`: complete
 * notes, with a member, an answer and at least one item number together. `halves`: notes that name
 * their items and not, for certain, their members.
 */
function scan(tok: Tokens, names: NameIndex, from: number, to: number): { noted: Exception[]; halves: Half[] } {
  const noted: Exception[] = [];
  const halves: Half[] = [];
  // Where the last half ended. Its words are spoken for: a later note does not take a name from them
  // ("abstentions on item 6.14 from Council Member Jenkins and a no on item 6.20" does not say Jenkins
  // voted no on 6.20).
  let floor = from;
  for (let a = from; a < to; a++) {
    const answer: Answer | null = notedAnswer(tok.plain[a]);
    if (answer === null) continue;
    // Where the items are named: "<answer> [vote] on item ...", "recusing herself from item ...".
    let on = a + 1;
    while (on < to && BETWEEN_ANSWER_AND_ITEMS.has(tok.plain[on])) on++;
    if (on >= to || !["on", "from", "for"].includes(tok.plain[on])) continue;
    const items = readItemList(tok, on + 1, to);
    if (items.refs.length === 0) continue;

    let memberIds: string[] = [];
    let start = a;
    let end = items.to;
    // "Houston's no on item 6.5"
    if (a > floor) {
      const owner = possessive(tok, names, a - 1);
      if (owner) {
        memberIds = [owner];
        start = a - 1;
        while (start > floor && isTitle(tok.plain[start - 1])) start--;
      }
    }
    // "abstentions on item 6.14 from Council Members Jenkins and Ramachandran"
    if (memberIds.length === 0 && items.to < to && ["from", "by", "for"].includes(tok.plain[items.to])) {
      const who = readNames(tok, names, items.to + 1, to);
      if (who.memberIds.length > 0) {
        memberIds = who.memberIds;
        end = who.to;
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
          start = who.from;
        }
      }
    }
    // "abstentions ... from Council Members Jenkins": a plural with one name means a name was lost.
    const oneForSeveral = PLURALS.has(tok.plain[a]) && memberIds.length < 2;
    if (memberIds.length === 0 || oneForSeveral) {
      // The items are known and the members are not. That is a half only where the words do note a
      // vote ("aye on item 5" with no name, or a "No." that happens to stand before "On item 5", is
      // passed over as it always was), and only when the list of items is known to be whole.
      if (notesAVote(tok, from, a, to) && listEnds(tok, items.to, to)) {
        halves.push({ at: a, answer, refs: items.refs, evidence: spanOf(tok.words, start, end), why: memberIds.length === 0 ? "no-name" : "one-name-for-several" });
        floor = Math.max(floor, end);
      }
      continue;
    }
    for (const memberId of memberIds) {
      noted.push({ memberId, answer, refs: items.refs, evidence: spanOf(tok.words, start, end), saidBy: "clerk" });
    }
    a = Math.max(a, end - 1);
  }
  return { noted, halves };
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
  const owned = a > from && /['’]s[.,;:]?$/i.test(tok.words[a - 1].w);
  return owned || ["voting", "votes", "voted", "registering", "recording", "noting"].includes(before) || ((next === "vote" || next === "votes") && ["on", "from", "for", "by"].includes(after)) || (next === "on" && !tok.end[a]);
}

/**
 * Everything the motion's words (between `from` and `to`) say about votes on particular items, in
 * three piles.
 *
 * `noted`: complete notes, as `readNoted` gives them.
 *
 * `partial`: notes that name their items and not, for certain, their members: no name could be read,
 * or the answer word is a plural and one name was read. Somebody's vote on those items differs, and
 * it is not known whose, so nobody's vote on them can be stated from the roll call.
 *
 * `unread`: words that note a vote and could not be read even that far: an abstention or a no with no
 * item that code could make out. A motion that carries such a note cannot be turned into votes by
 * code, because somebody's vote differs and it is not known whose or on what.
 */
export function readNotes(tok: Tokens, names: NameIndex, from: number, to: number): { noted: Exception[]; partial: PartialNote[]; unread: Span[] } {
  const { noted, halves } = scan(tok, names, from, to);
  const unread: Span[] = [];
  for (let a = from; a < to; a++) {
    if (!notesAVote(tok, from, a, to)) continue;
    if (noted.some((exception) => a >= exception.evidence.from && a < exception.evidence.to)) continue;
    if (halves.some((half) => half.at === a)) continue;
    unread.push(spanOf(tok.words, Math.max(from, a - 4), Math.min(to, a + 6)));
  }
  return { noted, partial: halves.map(({ answer, refs, evidence, why }) => ({ answer, refs, evidence, why })), unread };
}
