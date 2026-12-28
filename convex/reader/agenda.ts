// The public agenda, indexed so that spoken references can be tied to its lines: a file number said
// aloud ("Council Bill 26-1762", "261762", "1762"), an agenda number ("item 5.4"), or a title read out.

import type { AgendaLine, LinkHow } from "./types";
import { cleanNumber } from "./noted";
import { isNumeric, plain, sentenceEnd, type Tokens } from "./text";
import { on } from "./switches";

export type AgendaIndex = {
  lines: AgendaLine[];
  byId: Map<string, AgendaLine>;
  /** Digits of a whole file number ("261762") -> lines. */
  fullDigits: Map<string, string[]>;
  /** The last run of digits in a file number ("1762", "0502") -> lines. */
  suffix: Map<string, string[]>;
  /**
   * That last run as it is said aloud when it begins with zeros ("847" for 2026-0847) -> lines. Only
   * numbers of three digits or more once the zeros are gone: "47" is too easily something else.
   */
  spokenSuffix: Map<string, string[]>;
  /** Agenda number ("5.2") -> the lines of that item that have a file number: the numbered line and the parts listed under it. */
  numbered: Map<string, string[]>;
  /** Every agenda number on the agenda, with or without a file. */
  numbers: Set<string>;
  /** Line -> the agenda number it belongs to. */
  numberOf: Map<string, string>;
  /** Title words of each line, in plain form. */
  titleWords: Map<string, string[]>;
  /** How many lines' titles contain each word. */
  wordLines: Map<string, number>;
  /** Three title words in a row -> the lines whose title has them. */
  trigrams: Map<string, string[]>;
};

/** "S5.4" -> "5.4"; "6.14." -> "6.14". Letters in front mark a supplemental item and are not spoken. */
export function agendaNumber(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.]/g, "").replace(/^\.+|\.+$/g, "");
  return cleaned.length > 0 ? cleaned : null;
}

function wordsOf(text: string): string[] {
  return text
    .split(/[^A-Za-z0-9À-ÿ]+/)
    .map(plain)
    .filter((word) => word.length > 0);
}

/** "0847" -> "847": a number as it is said aloud. */
export function withoutLeadingZeros(digits: string): string {
  return digits.replace(/^0+(?=\d)/, "");
}

function push(map: Map<string, string[]>, key: string, value: string): void {
  const list = map.get(key);
  if (!list) map.set(key, [value]);
  else if (!list.includes(value)) list.push(value);
}

export function indexAgenda(agenda: AgendaLine[]): AgendaIndex {
  const lines = [...agenda].sort((a, b) => a.order - b.order);
  const index: AgendaIndex = {
    lines,
    byId: new Map(lines.map((line) => [line.id, line])),
    fullDigits: new Map(),
    suffix: new Map(),
    spokenSuffix: new Map(),
    numbered: new Map(),
    numbers: new Set(),
    numberOf: new Map(),
    titleWords: new Map(),
    wordLines: new Map(),
    trigrams: new Map(),
  };
  let current: string | null = null;
  for (const line of lines) {
    const number = agendaNumber(line.agendaNumber);
    if (number !== null) {
      current = number;
      index.numbers.add(number);
      if (!index.numbered.has(number)) index.numbered.set(number, []);
    } else if (!line.fileNumber) {
      // A heading or a note between items: what follows is not part of the item before it.
      current = null;
    }
    if (line.fileNumber) {
      const digits = line.fileNumber.replace(/\D/g, "");
      if (digits.length > 0) push(index.fullDigits, digits, line.id);
      const groups = line.fileNumber.match(/\d+/g);
      if (groups && groups.length > 1) {
        const last = groups[groups.length - 1];
        push(index.suffix, last, line.id);
        const spoken = withoutLeadingZeros(last);
        if (spoken !== last && spoken.length >= 3) push(index.spokenSuffix, spoken, line.id);
      }
      if (current !== null) {
        push(index.numbered, current, line.id);
        index.numberOf.set(line.id, current);
      }
      const words = wordsOf(line.title);
      index.titleWords.set(line.id, words);
      for (const word of new Set(words)) index.wordLines.set(word, (index.wordLines.get(word) ?? 0) + 1);
      for (let i = 0; i + 2 < words.length; i++) push(index.trigrams, `${words[i]} ${words[i + 1]} ${words[i + 2]}`, line.id);
    }
  }
  return index;
}

/**
 * A committee's report that presents the items listed after it: "Report of the Committee on Finance
 * and Law ... with an Affirmative Recommendation". It carries the bills to the floor; the vote is on
 * the bills. This is read from how the agenda itself describes the line.
 */
export function presentsOthers(line: AgendaLine): boolean {
  const title = line.title.trim().toLowerCase();
  const type = (line.matterType ?? "").trim().toLowerCase();
  if (/^report of (the |a )?([a-z]+ ){0,2}committee\b/.test(title)) return true;
  if (/^committee report\b/.test(title)) return true;
  return (type === "report" || type === "committee report") && /\bcommittee\b/.test(title);
}

/**
 * The bills a committee's report presents, as the agenda itself lists them: the lines that stand with
 * the report between two headings ("COUNCILWOMAN … PRESENTS COMMITTEE ON FINANCE AND LAW", the report,
 * its bills, the next heading). Returns those lines, the report among them, when `lineId` is one of
 * them; null when the line stands in no such group.
 */
export function committeeSection(index: AgendaIndex, lineId: string): Set<string> | null {
  const at = index.lines.findIndex((line) => line.id === lineId);
  if (at < 0 || !index.lines[at].fileNumber) return null;
  let first = at;
  while (first > 0 && index.lines[first - 1].fileNumber) first--;
  let last = at;
  while (last + 1 < index.lines.length && index.lines[last + 1].fileNumber) last++;
  const group = index.lines.slice(first, last + 1);
  return group.some((line) => presentsOthers(line)) ? new Set(group.map((line) => line.id)) : null;
}

/** The lines listed under a heading such as "6 CONSENT CALENDAR": every item numbered 6.x. */
export function sectionLines(index: AgendaIndex, header: AgendaLine): string[] {
  const number = agendaNumber(header.agendaNumber);
  const found: string[] = [];
  if (number !== null) {
    for (const line of index.lines) {
      const own = index.numberOf.get(line.id);
      if (own !== undefined && own.startsWith(`${number}.`)) found.push(line.id);
    }
    return found;
  }
  // A heading with no number: the lines that follow it, up to the next line that is not an item.
  const at = index.lines.indexOf(header);
  for (let i = at + 1; i < index.lines.length; i++) {
    if (!index.lines[i].fileNumber) break;
    found.push(index.lines[i].id);
  }
  return found;
}

/** A place in the transcript where an agenda line is named by number. */
export type Ref = {
  at: number;
  to: number;
  kind: "file" | "agenda";
  /** The lines it names. An agenda number names every part of that item. */
  lineIds: string[];
  /** The number in a standard form: the file number's digits, or the agenda number. */
  key: string;
  /** File numbers: the whole number was said ("26-1762", "261762") rather than only its last part ("1762"). */
  whole: boolean;
  /** A word before it says it is a reference ("Council Bill 1843", "item 6.5"), or it continues a list of them. */
  cued: boolean;
  /**
   * An agenda number said with its dot left out ("Item 615" for 6.15). Such a reading may add to what
   * is read and may never take away: it is not used where a number can refuse a roll call or change
   * what one is tied to (link.ts).
   */
  undotted?: boolean;
};

const DOC_WORDS = new Set(["bill", "bills", "resolution", "resolutions", "ordinance", "ordinances", "proclamation", "proclamations", "item", "items", "number", "numbers", "file", "files", "series", "matter", "report"]);

function cuedAt(tok: Tokens, at: number, previous: Ref | null): boolean {
  // Continuing a list: "1830, 1785", "1844 and 1845".
  if (previous && at - previous.to <= 0) return true;
  if (previous && at - previous.to === 1 && (tok.plain[at - 1] === "and" || tok.plain[at - 1] === "or")) return true;
  // A document word just before it: "Council Bill 1843", "Bill Number 1134", "Series 26, 1830".
  for (let i = at - 1; i >= Math.max(0, at - 3); i--) {
    if (tok.end[i]) break;
    if (DOC_WORDS.has(tok.plain[i])) return true;
  }
  return false;
}

/**
 * Whether the number at `at` is introduced as a bill: "Bill 975", "bills 982, 983 and 994", "Bill
 * Number 975". The word has to be "bill" itself. "Resolution 834 of 2025" is how a clerk reads the
 * number of a resolution already enacted, which is another numbering altogether.
 */
function billCuedAt(tok: Tokens, at: number, previous: Ref | null): boolean {
  if (previous && previous.kind === "file" && (at - previous.to <= 0 || (at - previous.to === 1 && (tok.plain[at - 1] === "and" || tok.plain[at - 1] === "or")))) return previous.cued;
  if (at < 1 || tok.end[at - 1]) return false;
  if (tok.plain[at - 1] === "bill" || tok.plain[at - 1] === "bills") return true;
  return at >= 2 && !tok.end[at - 2] && tok.plain[at - 1] === "number" && tok.plain[at - 2] === "bill";
}

/**
 * The line a short number names when a file number's last part is said without its leading zeros:
 * "Bill 975" for file 2026-0975. Only on an agenda that does not number its items (where "item 618"
 * could be item 6.18 as the speech model wrote it), only when exactly one line has that number, and
 * only when no file number on the agenda ends in those very digits.
 */
export function spokenSuffixLines(index: AgendaIndex, digits: string): string[] | null {
  if (index.numbers.size > 0 || index.suffix.has(digits)) return null;
  const lines = index.spokenSuffix.get(digits);
  return lines && lines.length === 1 ? lines : null;
}

/** Find every spoken reference to an agenda line between `from` and `to`. */
export function findRefs(tok: Tokens, index: AgendaIndex, from: number, to: number): Ref[] {
  const refs: Ref[] = [];
  let i = from;
  while (i < to) {
    if (!isNumeric(tok.words[i].w)) {
      // A supplemental item said with its letter: "item S5.6", "S.6.30". The agenda prints it so.
      const lettered = /^[A-Za-z]\.?(\d{1,3}\.\d{1,3})[.,;:?!)]*$/.exec(tok.words[i].w);
      if (lettered && index.numbers.has(lettered[1])) {
        const previous = lastPlain(refs);
        const cued = (i > 0 && (tok.plain[i - 1] === "item" || tok.plain[i - 1] === "items")) || cuedAt(tok, i, previous);
        refs.push({ at: i, to: i + 1, kind: "agenda", lineIds: index.numbered.get(lettered[1]) ?? [], key: lettered[1], whole: true, cued });
      }
      // The same with its dot left out: "items S542, 543 and 544".
      const bare = lettered ? null : /^[A-Za-z](\d{2,4})[.,;:?!)]*$/.exec(tok.words[i].w);
      const number = bare && i > 0 && (tok.plain[i - 1] === "item" || tok.plain[i - 1] === "items") ? undotted(index, bare[1]) : null;
      if (number !== null) refs.push({ at: i, to: i + 1, kind: "agenda", lineIds: index.numbered.get(number) ?? [], key: number, whole: true, cued: true, undotted: true });
      i++;
      continue;
    }
    const previous = lastPlain(refs);
    let found: Ref | null = null;
    // A whole file number, possibly split by the speech model into two or three words: "26, 1941", "2615/40".
    let digits = "";
    const joins: { length: number; digits: string }[] = [];
    for (let length = 1; length <= 3 && i + length <= to; length++) {
      const raw = tok.words[i + length - 1].w;
      if (!isNumeric(raw)) break;
      digits += raw.replace(/\D/g, "");
      joins.push({ length, digits });
      if (tok.end[i + length - 1]) break;
    }
    for (let j = joins.length - 1; j >= 0 && !found; j--) {
      const lines = index.fullDigits.get(joins[j].digits);
      if (lines) found = { at: i, to: i + joins[j].length, kind: "file", lineIds: lines, key: joins[j].digits, whole: true, cued: true };
    }
    const single = cleanNumber(tok.words[i].w);
    const singleDigits = single.replace(/\D/g, "");
    if (!found && singleDigits.length >= 6) {
      // The year said in full in front of the number: "2026-0502" for file 26-0502.
      for (const [full, lines] of index.fullDigits) {
        if (full.length >= 5 && singleDigits.endsWith(full) && singleDigits.length - full.length <= 2) {
          found = { at: i, to: i + 1, kind: "file", lineIds: lines, key: full, whole: true, cued: true };
          break;
        }
      }
    }
    if (!found && /^\d{1,3}\.\d{1,3}$/.test(single) && index.numbers.has(single)) {
      found = { at: i, to: i + 1, kind: "agenda", lineIds: index.numbered.get(single) ?? [], key: single, whole: true, cued: i > 0 && (tok.plain[i - 1] === "item" || tok.plain[i - 1] === "items") };
      if (!found.cued) found.cued = cuedAt(tok, i, previous);
    }
    if (!found && /^\d{1,3}$/.test(single) && index.numbers.has(single) && i > 0 && (tok.plain[i - 1] === "item" || (i > 1 && tok.plain[i - 1] === "number" && tok.plain[i - 2] === "item"))) {
      found = { at: i, to: i + 1, kind: "agenda", lineIds: index.numbered.get(single) ?? [], key: single, whole: true, cued: true };
    }
    if (!found && /^\d{3,6}$/.test(single)) {
      const lines = index.suffix.get(single);
      if (lines && lines.length === 1) {
        found = { at: i, to: i + 1, kind: "file", lineIds: lines, key: (index.byId.get(lines[0])?.fileNumber ?? "").replace(/\D/g, ""), whole: false, cued: cuedAt(tok, i, previous) };
      }
    }
    if (!found && /^\d{3,5}$/.test(single)) {
      // "Bill 975" for 2026-0975: the number as it is said, without its leading zeros.
      const lines = spokenSuffixLines(index, single);
      if (lines && billCuedAt(tok, i, previous)) {
        found = { at: i, to: i + 1, kind: "file", lineIds: lines, key: (index.byId.get(lines[0])?.fileNumber ?? "").replace(/\D/g, ""), whole: false, cued: true };
      }
    }
    // "Item 615" for item 6.15: the speech model left the dot out. Only where the digits can be cut
    // into an agenda number in exactly one way, and are nothing else on the agenda. Said after "item",
    // or going on a list of such numbers: "items S542, 543, 544, and 545".
    const afterItem = i > 0 && (tok.plain[i - 1] === "item" || (i > 1 && tok.plain[i - 1] === "number" && tok.plain[i - 2] === "item"));
    const last = refs.length > 0 ? refs[refs.length - 1] : null;
    const goesOn = last !== null && last.undotted === true && (i - last.to <= 0 || (i - last.to === 1 && (tok.plain[i - 1] === "and" || tok.plain[i - 1] === "or")));
    if (!found && ((/^\d{2,4}$/.test(single) && afterItem) || (/^\d{3,4}$/.test(single) && goesOn))) {
      const number = undotted(index, single);
      if (number !== null) found = { at: i, to: i + 1, kind: "agenda", lineIds: index.numbered.get(number) ?? [], key: number, whole: true, cued: true, undotted: true };
    }
    // "…as well as 519, resolution regarding the senior companion program foster grandparent program":
    // no "item" before it, and the title of item 5.19 after it. The title says which item the digits are.
    if (!found && /^\d{3,4}$/.test(single)) {
      const number = undotted(index, single);
      const lines = number === null ? [] : (index.numbered.get(number) ?? []);
      if (number !== null && lines.length > 0 && titleFollows(tok, index, lines, i + 1)) {
        found = { at: i, to: i + 1, kind: "agenda", lineIds: lines, key: number, whole: true, cued: true, undotted: true };
      }
    }
    if (found) {
      refs.push(found);
      i = found.to;
    } else {
      i++;
    }
  }
  return refs;
}

/**
 * The agenda number that digits said after "item" stand for when its dot was left out: "615" for
 * 6.15, "65" for 6.5. Null unless exactly one cut of the digits is a number on the agenda.
 */
/** The last reference found that was said in full: one with its dot left out does not introduce the number after it. */
function lastPlain(refs: Ref[]): Ref | null {
  for (let k = refs.length - 1; k >= 0; k--) if (!refs[k].undotted) return refs[k];
  return null;
}

export function undotted(index: AgendaIndex, digits: string): string | null {
  let only: string | null = null;
  for (let cut = 1; cut < digits.length; cut++) {
    const number = `${digits.slice(0, cut)}.${digits.slice(cut)}`;
    if (!index.numbers.has(number)) continue;
    if (only !== null) return null;
    only = number;
  }
  return only;
}

/** A place where an agenda line's title is read aloud. */
export type TitleReading = { lineId: string; from: number; to: number; score: number };

/** Title phrases shared by more lines than this say nothing about which line is being read. */
const MAX_SHARED = 3;
/** Words apart two matching phrases may be and still belong to one reading. */
const READING_GAP = 14;
/** A reading needs this much distinctive matching text (each phrase counts 1, or less when lines share it). */
const READING_SCORE = 4;
/**
 * A reading with no item number before it has to stand alone, so it needs more: about ten words of the
 * title. A shorter match is often only a name the title happens to contain ("the Burnham Yard Small
 * Area Plan"), which people say in debate.
 */
const READING_ALONE_SCORE = 8;

/**
 * Find where agenda titles are read into the record. Works on runs of three words: a title's phrases
 * are looked up in the transcript, and a place where several of one line's phrases fall close together
 * is a reading of that line. Where two lines' readings overlap, the better one is kept.
 */
export function findReadings(tok: Tokens, index: AgendaIndex): TitleReading[] {
  const hits = new Map<string, { at: number; weight: number }[]>();
  const count = tok.words.length;
  for (let i = 0; i + 2 < count; i++) {
    if (tok.plain[i].length === 0 || tok.plain[i + 1].length === 0 || tok.plain[i + 2].length === 0) continue;
    const lines = index.trigrams.get(`${tok.plain[i]} ${tok.plain[i + 1]} ${tok.plain[i + 2]}`);
    if (!lines || lines.length > MAX_SHARED) continue;
    for (const lineId of lines) {
      const list = hits.get(lineId);
      const hit = { at: i, weight: 1 / lines.length };
      if (list) list.push(hit);
      else hits.set(lineId, [hit]);
    }
  }
  const readings: TitleReading[] = [];
  for (const [lineId, list] of hits) {
    let start = 0;
    for (let k = 1; k <= list.length; k++) {
      if (k < list.length && list[k].at - list[k - 1].at <= READING_GAP) continue;
      let score = 0;
      for (let j = start; j < k; j++) score += list[j].weight;
      const from = list[start].at;
      const to = list[k - 1].at + 3;
      if (score >= READING_SCORE && to - from >= 6) readings.push({ lineId, from, to, score });
      start = k;
    }
  }
  readings.sort((a, b) => a.from - b.from || b.score - a.score);
  // Lines with near-identical titles light up together. Keep the best reading at each place, and any
  // other part of the same agenda item.
  const kept: TitleReading[] = [];
  for (const reading of readings) {
    const rival = kept.find((other) => other.from < reading.to && reading.from < other.to && other.lineId !== reading.lineId);
    if (!rival) {
      kept.push(reading);
      continue;
    }
    const sameItem = index.numberOf.get(rival.lineId) !== undefined && index.numberOf.get(rival.lineId) === index.numberOf.get(reading.lineId);
    if (sameItem) kept.push(reading);
    else if (reading.score > rival.score) kept[kept.indexOf(rival)] = reading;
  }
  kept.sort((a, b) => a.from - b.from);
  return kept;
}

/** A place where the meeting takes up an agenda item: its number is called, or its title is read. */
export type Heading = {
  at: number;
  to: number;
  lineIds: string[];
  how: LinkHow;
  /** 2: the title is read with it. 1: the chair or clerk says the meeting is moving to it. 0: the number opens a sentence. */
  strength: 0 | 1 | 2;
  /** The clerk says this item is not up for a vote now: "Item 6.6 has already been dispensed with." */
  dispensed: boolean;
  /** The number opens its sentence, with nothing before it but words like "and" or "Council Bill". */
  opens: boolean;
  /** Made from an agenda number said with its dot left out (Ref.undotted): only ever adds to a reading. */
  undotted?: boolean;
};

const HEADING_FILLERS = new Set(["and", "then", "next", "now", "okay", "ok", "so", "also", "um", "uh", "on", "for", "agenda", "council", "the", "our", "your"]);
const MOVING_WORDS = new Set(["going", "moving", "back", "onto", "reading", "calling", "presents", "presenting", "turning"]);
/** "That now takes us to item 3.2", "which brings us to item 5.3". */
const TAKES_US = new Set(["takes", "brings", "moves"]);
const NOT_NOW_WORDS = new Set(["will", "would", "should", "could", "well", "ill", "like", "want", "wanted", "pull", "hear", "take", "after", "before", "if", "when", "vote", "voting", "no", "abstain", "abstention"]);
const DISPENSED_WORDS = new Set(["dispensed", "withdrawn", "removed", "pulled", "continued", "postponed", "tabled"]);

/** Whether the word at `at` ("dispensed") is said of a number that follows it: "dispensed with item 5.2". */
function saidOfTheNext(tok: Tokens, at: number, limit: number): boolean {
  if (at + 1 >= limit || (tok.plain[at + 1] !== "with" && tok.plain[at + 1] !== "of")) return false;
  for (let i = at + 2; i < Math.min(limit, at + 5); i++) {
    if (isNumeric(tok.words[i].w) || /^[A-Za-z]\.?\d{1,3}\.\d{1,3}[.,;:?!)]*$/.test(tok.words[i].w)) return true;
    if (!["item", "items", "number", "the"].includes(tok.plain[i])) return false;
  }
  return false;
}

/** Whether the words straight after a reference repeat the line's title: "Bill 1121, resolution authorizing the City..." */
export function titleFollows(tok: Tokens, index: AgendaIndex, lineIds: string[], after: number): boolean {
  if (lineIds.length === 0) return false;
  const until = Math.min(tok.words.length, after + 14);
  const rare = Math.max(3, Math.floor(index.titleWords.size / 5));
  let best = 0;
  for (const lineId of lineIds) {
    const title = new Set(index.titleWords.get(lineId) ?? []);
    const seen = new Set<string>();
    let distinctive = 0;
    for (let i = after; i < until; i++) {
      const word = tok.plain[i];
      if (word.length < 4 || seen.has(word) || !title.has(word)) continue;
      seen.add(word);
      if ((index.wordLines.get(word) ?? 0) <= rare) distinctive++;
    }
    const score = distinctive >= 2 ? 3 : seen.size >= 4 ? 3 : 0;
    best = Math.max(best, score);
  }
  return best > 0;
}

/** Small words of a title that say nothing about which item it is. */
const TITLE_SMALL_WORDS = new Set(["to", "the", "a", "an", "of", "and", "for", "s", "in", "on", "by", "with", "at", "is", "or"]);
/** How "the next one" is said when an item is taken up: "Our next one is 26-1658", "Next one up is 26-1665". */
const WHICH_ONE = new Set(["next", "first", "last", "final"]);
const AFTER_ONE = new Set(["is", "up"]);

/**
 * Whether the words straight after a whole file number are that line's own title, said in short:
 * "26-1659, Lewis Amendment Number 4." for "Lewis Amendment #4 to the Mayor's Proposed 2027 Budget".
 * Two different words of the title within eight words. `titleFollows` asks for words that are rare on
 * the agenda, which a list of sixteen amendments does not have.
 */
function ownTitleFollows(tok: Tokens, index: AgendaIndex, lineId: string, after: number): boolean {
  const title = new Set((index.titleWords.get(lineId) ?? []).filter((word) => !TITLE_SMALL_WORDS.has(word)));
  const seen = new Set<string>();
  const until = Math.min(tok.words.length, after + 8);
  for (let i = after; i < until; i++) if (title.has(tok.plain[i])) seen.add(tok.plain[i]);
  return seen.size >= 2;
}

const RECOMMENDED = new Set(["affirmative", "negative", "positive", "favorable", "unfavorable"]);

/**
 * Where a sentence's own words begin when it opens with the tail of the clerk's formula for a
 * committee's report: "...Report of the Committee on Innovation for October 21st, 2026. With an
 * affirmative recommendation, Bill 975, Resolution authorizing..." The speech model put the full stop
 * early; the bill still opens what is read next. Returns `start` when the sentence does not open so.
 */
function afterRecommendation(tok: Tokens, start: number, at: number): number {
  if (at - start < 4 || tok.plain[start] !== "with" || (tok.plain[start + 1] !== "an" && tok.plain[start + 1] !== "a")) return start;
  return RECOMMENDED.has(tok.plain[start + 2]) && tok.plain[start + 3] === "recommendation" ? start + 4 : start;
}

/** Words with which a reader takes back what was just read: "the director— I'm sorry, Bill 1187". */
const TAKES_BACK_WORDS = new Set(["sorry", "excuse", "pardon", "correction", "rather", "apologies"]);
/** Small words that go with them, or that only join a new start to the one broken off: "the— or Bill 1199". */
const RESTART_SMALL_WORDS = new Set(["im", "i", "am", "me", "my", "or", "uh", "um"]);

/**
 * Where a sentence starts again after the reader breaks off: "Ordinances amending the— or Bill 1199,
 * ordinances amending…", "Bill 1183, resolution authorizing the mayor and the director— I'm sorry,
 * Bill 1187, resolution…". The break is a dash; "or", or words of apology, may follow it. Returns where
 * the new start begins and whether it was said as a correction; null when the sentence does not break
 * off before `at`.
 */
function restartBefore(tok: Tokens, start: number, at: number): { from: number; corrected: boolean } | null {
  for (let i = at - 1; i >= start; i--) {
    if (!tok.dash[i]) continue;
    let from = i + 1;
    let corrected = false;
    while (from < at && (TAKES_BACK_WORDS.has(tok.plain[from]) || RESTART_SMALL_WORDS.has(tok.plain[from]))) {
      if (TAKES_BACK_WORDS.has(tok.plain[from])) corrected = true;
      from++;
    }
    return { from, corrected };
  }
  return null;
}

/** Find every place where an agenda item is taken up, in transcript order. */
export function findHeadings(tok: Tokens, index: AgendaIndex, refs: Ref[], readings: TitleReading[]): Heading[] {
  const headings: Heading[] = [];
  for (const ref of refs) {
    // The words between the start of the sentence and the number.
    const start = tok.sentStart[ref.at];
    let opens = true;
    let moving = false;
    let notNow = false;
    // "I will read in the item 3.1": the only word that says "not now" is "will", and "read" follows it.
    let willRead = false;
    let otherNotNow = false;
    let willAt = -1;
    for (let i = afterRecommendation(tok, start, ref.at); i < ref.at; i++) {
      const word = tok.plain[i];
      if (MOVING_WORDS.has(word) && ref.at - i <= 6) moving = true;
      // "That now takes us to item 3.2", "which brings us to item 5.3": the meeting is moving to it.
      if (TAKES_US.has(word) && i + 2 < ref.at && tok.plain[i + 1] === "us" && tok.plain[i + 2] === "to" && ref.at - i <= 6 && on("TAKE_ONE_TAKES_US_TO")) moving = true;
      if (NOT_NOW_WORDS.has(word) && ref.at - i <= 8) {
        notNow = true;
        if (word === "will" || word === "ill") willAt = i;
        else otherNotNow = true;
      }
      if (willAt >= 0 && i > willAt && (word === "read" || word === "reading")) willRead = true;
      if (!HEADING_FILLERS.has(word) && !DOC_WORDS.has(word) && !isNumeric(tok.words[i].w)) opens = false;
    }
    // The reader broke off and started again: "…the— or Bill 1199, …", "…the director— I'm sorry, Bill
    // 1187, …". The number opens the new start when nothing but "Bill" and the like stands before it
    // there, and the word that says what it is ("Bill") is said again.
    const restart = opens ? null : restartBefore(tok, start, ref.at);
    let restarted = false;
    if (restart !== null && restart.from < ref.at && DOC_WORDS.has(tok.plain[ref.at - 1])) {
      restarted = true;
      for (let i = restart.from; i < ref.at; i++) if (!HEADING_FILLERS.has(tok.plain[i]) && !DOC_WORDS.has(tok.plain[i])) restarted = false;
      if (restarted) opens = true;
    }
    // "Please put the next item on our screens. Council Bill 261762." / "...on our screens, Council Bill 261540."
    let nextItem = false;
    for (let i = Math.max(0, ref.at - 12); i + 1 < ref.at; i++) {
      if (tok.plain[i] === "next" && tok.plain[i + 1] === "item") nextItem = true;
    }
    // "Our next one is 26-1663, Watson Amendment Number 1." / "Okay, our next one, 26-1669, ...":
    // "the next one" in the same sentence, with at most "is" or "up is" between it and the number.
    for (let i = start; i + 1 < ref.at; i++) {
      if (!WHICH_ONE.has(tok.plain[i]) || tok.plain[i + 1] !== "one") continue;
      let between = true;
      for (let k = i + 2; k < ref.at; k++) if (!AFTER_ONE.has(tok.plain[k]) && !DOC_WORDS.has(tok.plain[k]) && !HEADING_FILLERS.has(tok.plain[k])) between = false;
      if (between && ref.at - (i + 2) <= 4) nextItem = true;
    }
    // "26-1659, Lewis Amendment Number 4.": a whole file number opens the sentence and the line's own title follows.
    const named = opens && ref.kind === "file" && ref.whole && ref.lineIds.length === 1 && ownTitleFollows(tok, index, ref.lineIds[0], ref.to);
    if (ref.kind === "file" && !ref.whole && !ref.cued) continue;
    if (ref.kind === "agenda" && !ref.cued && !moving) continue;
    const titled = titleFollows(tok, index, ref.lineIds, ref.to) || readings.some((reading) => ref.lineIds.includes(reading.lineId) && reading.from >= ref.at && reading.from - ref.to <= 40);
    // "…item 6.31, your final consent item, is a resolution for…": the word "item" before an agenda
    // number marks it as called even in the middle of a sentence.
    const itemWord = ref.kind === "agenda" && ref.at > 0 && (tok.plain[ref.at - 1] === "item" || tok.plain[ref.at - 1] === "items");
    let strength: 0 | 1 | 2 | null = null;
    // "I will read in the item 3.1, which is, adopt a resolution adopting the annual budget …": she says
    // she will read it and its title follows. That is the item being taken up, not put off to later.
    if (notNow && willRead && !otherNotNow && titled && on("TAKE_ONE_WILL_READ_THE_ITEM")) notNow = false;
    if (notNow && !opens) strength = null;
    else if (titled && (opens || moving || nextItem || itemWord)) strength = 2;
    else if (moving || nextItem || named) strength = 1;
    else if (opens || itemWord) strength = 0;
    if (strength === null) continue;
    // "Item 6.6 has already been dispensed with." The word is said of the number before it, unless it
    // goes on to another: "Going to item 5.3, as we've already dispensed with item 5.2" says it of 5.2.
    let dispensed = false;
    const until = Math.min(sentenceEnd(tok, ref.at), ref.to + 10);
    for (let i = ref.to; i < until; i++) if (DISPENSED_WORDS.has(tok.plain[i]) && !saidOfTheNext(tok, i, until)) dispensed = true;
    for (let i = Math.max(start, ref.at - 4); i < ref.at; i++) if (DISPENSED_WORDS.has(tok.plain[i]) && saidOfTheNext(tok, i, ref.to)) dispensed = true;
    // A new start said as a correction takes back the number read before it in the same sentence:
    // "Bill 1183, … — I'm sorry, Bill 1187, …" is Bill 1187, and 1183 was a slip.
    if (restarted && restart !== null && restart.corrected) {
      const before = headings.length > 0 ? headings[headings.length - 1] : null;
      if (before !== null && before.at >= start && before.at < restart.from && !before.lineIds.some((lineId) => ref.lineIds.includes(lineId))) headings.pop();
    }
    headings.push({ at: ref.at, to: ref.to, lineIds: ref.lineIds, how: ref.kind === "agenda" ? "agenda-number" : "file-number", strength, dispensed, opens });
  }
  for (const reading of readings) {
    // A title read with no number before it: "I will now read the item into record. Conduct a public hearing..."
    const item = index.numberOf.get(reading.lineId);
    const lineIds = item !== undefined ? (index.numbered.get(item) ?? [reading.lineId]) : [reading.lineId];
    const covered = headings.some((heading) => heading.lineIds.some((id) => lineIds.includes(id)) && reading.from >= heading.at && reading.from - heading.to <= 40);
    if (!covered && reading.score >= READING_ALONE_SCORE) headings.push({ at: reading.from, to: reading.to, lineIds, how: "read-aloud", strength: 2, dispensed: false, opens: true });
  }
  headings.sort((a, b) => a.at - b.at);
  return headings;
}
