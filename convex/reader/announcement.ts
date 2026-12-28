// Reading what the clerk or chair announces after the last answer: the counts and the result.

import type { Announcement, Answer } from "./types";
import { countLabel } from "./answers";
import { tryCall } from "./calls";
import type { NameIndex } from "./names";
import type { Counts } from "./count";
import { on } from "./switches";
import { isNumeric, sentenceEnd, smallNumber, spanOf, textOf, type Tokens } from "./text";

type CountLabel = "ayes" | "noes" | "abstain" | "excused" | "absent" | "present";

/** Count labels that may come before their number: "aye 6, 3 nos". */
const LABEL_FIRST = new Set(["aye", "ayes", "nay", "nays", "noes", "yeas"]);

/** A count at this position: "8 ayes", "1 no", "aye 6", "13 members present". */
export function countAt(tok: Tokens, i: number, limit: number): { label: CountLabel; value: number; length: number } | null {
  // A count is a whole number by itself: "8", "eight". "6.5" and "26-1762" are item numbers.
  const whole = /^\d{1,3}[,;:]?$/.test(tok.words[i].w) || /^[A-Za-z]+[,;:]?$/.test(tok.words[i].w);
  const value = whole ? smallNumber(tok.plain[i]) : null;
  if (value !== null && value <= 99 && !tok.end[i] && i + 1 < limit) {
    const next = tok.plain[i + 1];
    if ((next === "members" || next === "member") && !tok.end[i + 1] && i + 2 < limit && tok.plain[i + 2] === "present") {
      return { label: "present", value, length: 3 };
    }
    const label = countLabel(next);
    if (label) return { label, value, length: 2 };
  }
  if (LABEL_FIRST.has(tok.plain[i]) && !tok.end[i] && i + 1 < limit) {
    const after = /^\d{1,3}[.,;:?!]?$/.test(tok.words[i + 1].w) || /^[A-Za-z]+[.,;:?!]?$/.test(tok.words[i + 1].w) ? smallNumber(tok.plain[i + 1]) : null;
    const label = countLabel(tok.plain[i]);
    if (after !== null && after <= 99 && label) return { label, value: after, length: 2 };
  }
  return null;
}

const PASS_WORDS = new Set(["passes", "passed", "pass", "passing", "carries", "carried", "adopted", "approved", "published", "amended", "introduced"]);
const FAIL_WORDS = new Set(["fails", "failed", "fail", "defeated", "lost", "rejected", "denied"]);
/** Words that may sit between "has" and the result word. */
const RESULT_LEAD = new Set(["has", "have", "had", "is", "are", "was", "be", "been", "not", "ordered", "do", "does", "may", "motion", "now"]);

/** The first words in a stretch that say how the vote came out. */
export function resultIn(tok: Tokens, from: number, to: number): { result: "passed" | "failed"; words: string; at: number } | null {
  for (let i = from; i < to; i++) {
    const word = tok.plain[i];
    const passes = PASS_WORDS.has(word);
    const fails = FAIL_WORDS.has(word);
    if (!passes && !fails) continue;
    // "as amended" describes the bill; it is not the outcome of this vote.
    if (word === "amended" && i > from && tok.plain[i - 1] === "as") continue;
    // "pass" counts only as "do pass" or "does not pass"; "introduced" only as "may be introduced".
    if (word === "pass" && !(i > from && ["do", "does", "not", "shall"].includes(tok.plain[i - 1]))) continue;
    if (word === "introduced" && !(i > from && tok.plain[i - 1] === "be")) continue;
    // "passing" counts only as "passing with": "the consent calendar passing with a vote of 7 ayes".
    if (word === "passing" && !(i + 1 < to && tok.plain[i + 1] === "with")) continue;
    if (word === "lost" && !(i > from && ["is", "has", "motion"].includes(tok.plain[i - 1]))) continue;
    let start = i;
    let negated = false;
    while (start > from && i - start < 4 && RESULT_LEAD.has(tok.plain[start - 1]) && !tok.end[start - 1]) {
      start--;
      if (tok.plain[start] === "not") negated = true;
    }
    const passed = passes !== negated;
    return { result: passed ? "passed" : "failed", words: textOf(tok.words, start, i + 1).replace(/[.,;:?!]+$/, ""), at: i };
  }
  return null;
}

/** A number that names an item rather than counting votes: "2026-1123", "1124", "6.5". */
function itemNumber(raw: string): string | null {
  if (!isNumeric(raw)) return null;
  const cleaned = raw.replace(/^[#(]/, "").replace(/[.,;:?!)]+$/, "");
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length >= 3 || /\d[.\-–]\d/.test(cleaned)) return cleaned;
  return null;
}

/** Words that may stand between "on" and the number of the item a count is for: "1 no on Bill 1117". */
const AFTER_ON = new Set(["bill", "bills", "item", "items", "number", "file", "resolution", "ordinance"]);

/** Words that take the meeting to its next business. A sentence with one of them is not the name of the item just voted on. */
const MOVING_ON = new Set(["next", "moving", "move", "now", "item", "items", "screens", "okay", "thank", "thanks", "turning", "going"]);

/**
 * Whether a sentence between the counts and the result only says which item the result is about:
 * the item's number and nothing else, or up to sixteen words with no number and no word that moves
 * the meeting on.
 */
function namesTheItem(tok: Tokens, from: number, to: number, hasNumber: boolean): boolean {
  if (to - from === 1) return itemNumber(tok.words[from].w) !== null;
  if (hasNumber || to - from > 16) return false;
  for (let i = from; i < to; i++) if (MOVING_ON.has(tok.plain[i])) return false;
  return true;
}

/**
 * What became of a vote on a postponement, which the chair states as what became of the item: "8 ayes.
 * 8 ayes. Council Bill 261435 has been postponed to November 9th." The motion carried. Looked for only
 * when the roll call's own words say it is on a postponement: the same sentence is said of an item
 * postponed with no vote at all.
 */
export function postponementResult(tok: Tokens, from: number, limit: number): { result: "passed" | "failed"; words: string; to: number } | null {
  const end = Math.min(limit, from + 30, tok.words.length);
  for (let i = from; i < end; i++) {
    if (tok.plain[i] !== "postponed") continue;
    let k = i - 1;
    let negated = false;
    while (k >= from && i - k <= 3 && ["has", "have", "been", "not", "is", "was"].includes(tok.plain[k])) {
      if (tok.plain[k] === "not") negated = true;
      k--;
    }
    if (k === i - 1) continue;
    return { result: negated ? "failed" : "passed", words: textOf(tok.words, k + 1, i + 1).replace(/[.,;:?!]+$/, ""), to: Math.min(sentenceEnd(tok, i), limit) };
  }
  return null;
}

export type ReadAnnouncement = {
  announcement: Announcement;
  /** Members the clerk names after a count: "7 ayes, 1 no. Gallo." */
  named: { answer: Answer; memberIds: string[]; complete?: boolean }[];
  /** Anything about the announcement that did not read cleanly. */
  notes: string[];
  /** When a count was heard two different ways: each way it could be. Empty when the counts are plain. */
  alternatives: Counts[];
};

/** How far past the last answer the announcement may begin, in words. */
const SEARCH = 80;

/**
 * Read the announcement that follows a roll call. `from` is the word after the last answer; `limit` is
 * where the next roll call's own words begin (or the end of the transcript).
 */
export function readAnnouncement(tok: Tokens, names: NameIndex, from: number, limit: number): ReadAnnouncement | null {
  const windowEnd = Math.min(limit, from + SEARCH, tok.words.length);
  let first = -1;
  for (let i = from; i < windowEnd; i++) {
    if (countAt(tok, i, windowEnd)) {
      first = i;
      break;
    }
  }
  const counts: Record<CountLabel, number | null> = { ayes: null, noes: null, abstain: null, excused: null, absent: null, present: null };
  const byRef: { ref: string; ayes: number | null; noes: number | null }[] = [];
  const named: { answer: Answer; memberIds: string[]; complete?: boolean }[] = [];
  const notes: string[] = [];
  const disputed = new Set<CountLabel>();
  const heardValues: Record<CountLabel, number[]> = { ayes: [], noes: [], abstain: [], excused: [], absent: [], present: [] };
  let result: { result: "passed" | "failed"; words: string } | null = null;
  let start: number;
  let end: number;

  if (first < 0) {
    // No count was caught. A bare result still counts: "Motion carries."
    const alone = resultIn(tok, from, Math.min(windowEnd, from + 30));
    if (!alone) return null;
    start = Math.max(from, tok.sentStart[alone.at]);
    end = Math.min(sentenceEnd(tok, alone.at), windowEnd);
    // A sentence that runs on after the result ("Motion passes ... going to item 6.6") is cut there.
    if (end - (alone.at + 1) > 4) end = alone.at + 1;
    result = alone;
  } else {
    start = Math.max(from, tok.sentStart[first]);
    end = start;
    let s = start;
    let skipped = 0;
    let lastCount: { label: CountLabel; value: number; at: number; to: number } | null = null;
    // Whether a count of ayes has been said label first ("Ayes, 8").
    let labelFirstAyes = false;
    while (s < windowEnd) {
      const e = Math.min(sentenceEnd(tok, s), windowEnd);
      const found: { label: CountLabel; value: number; at: number; to: number }[] = [];
      // How many of the counts, from the first, are not for the item named: see below.
      let ofTheWhole = 0;
      let ref: string | null = null;
      // Every item the count is stated for: "And on bills 982, 983, 984 and 994, 9 ayes."
      const listed: string[] = [];
      let others = false;
      let hasNumber = false;
      let lastMark = s;
      for (let i = s; i < e; i++) {
        let count = countAt(tok, i, e);
        // "Ayes, 8. No, 0." and "Aye seven no zero.": the clerk says the label first. "No" is too
        // common a word to be read so by itself; after a count of ayes said that way it is the noes.
        if (!count && labelFirstAyes && (tok.plain[i] === "no" || tok.plain[i] === "nos") && !tok.end[i] && i + 1 < e) {
          const told = /^\d{1,3}[.,;:?!]?$/.test(tok.words[i + 1].w) || /^[A-Za-z]+[.,;:?!]?$/.test(tok.words[i + 1].w) ? smallNumber(tok.plain[i + 1]) : null;
          if (told !== null && told <= 99) count = { label: "noes", value: told, length: 2 };
        }
        if (count && count.label === "ayes" && LABEL_FIRST.has(tok.plain[i])) labelFirstAyes = true;
        if (count) {
          found.push({ label: count.label, value: count.value, at: i, to: i + count.length });
          lastMark = i + count.length;
          i += count.length - 1;
          continue;
        }
        if (isNumeric(tok.words[i].w)) hasNumber = true;
        if (found.length === 0) {
          const item = itemNumber(tok.words[i].w);
          if (item && ref === null) ref = item;
          if (item && !listed.includes(item)) listed.push(item);
          if (["other", "others", "remaining", "rest", "remainder", "balance"].includes(tok.plain[i])) others = true;
        }
      }
      // "8 ayes and 1 no on 1117": the item the counts are for may be named after them. "9 ayes on all
      // other bills" names none, and stays the count of the rest. Only the counts joined to the last by
      // "and" are that item's: in "8 ayes, noting 1 no on item 6.9" the ayes are the whole vote's.
      if (ref === null && found.length > 0) {
        let k = lastMark;
        // "…noting the 1 no vote on item 6.9": "vote" or "votes" may stand between the count and the item.
        if (k < e && (tok.plain[k] === "vote" || tok.plain[k] === "votes") && !tok.end[k]) k++;
        if (k < e && tok.plain[k] === "on") {
          k++;
          while (k < e && AFTER_ON.has(tok.plain[k])) k++;
          // One item, and the words go no further with it, or a list: "on 1117, I believe", "on Bills
          // 258, 259, 261, and 262." A list is numbers each followed by a comma or the end of the
          // sentence, with "and" allowed between them. "On items 6.1 through 6.9" is a run, and is not
          // read here.
          // "On Bills 1190 and 1191.": two bills joined by "and", the first with no comma after it.
          const joinedByAnd = on("TAKE_ONE_LIST_JOINED_BY_AND") && k + 2 < e && !tok.end[k] && !tok.comma[k] && tok.plain[k + 1] === "and" && itemNumber(tok.words[k + 2].w) !== null && (tok.end[k + 2] || tok.comma[k + 2]);
          const item = k < e && (tok.end[k] || tok.comma[k] || joinedByAnd) ? itemNumber(tok.words[k].w) : null;
          if (item) {
            ref = item;
            listed.push(item);
            lastMark = k + 1;
            if (!tok.end[k]) {
              for (let j = k + 1; j < e; j++) {
                if (tok.plain[j] === "and") continue;
                const more = tok.end[j] || tok.comma[j] ? itemNumber(tok.words[j].w) : null;
                if (!more) break;
                if (!listed.includes(more)) listed.push(more);
                lastMark = j + 1;
                if (tok.end[j]) break;
              }
            }
            ofTheWhole = found.length - 1;
            while (ofTheWhole > 0 && tok.plain.slice(found[ofTheWhole - 1].to, found[ofTheWhole].at).every((word) => word === "and")) ofTheWhole--;
          }
        }
      }
      // An aside that only repeats an item the counts were just given for: "1 no on 1117. 1117, yes."
      const repeats = hasNumber && found.length === 0 && tok.words.slice(s, e).every((word) => !isNumeric(word.w) || byRef.some((entry) => entry.ref === itemNumber(word.w)));
      const outcome = resultIn(tok, s, e);
      // Once the count and the result have both been announced, a later sentence with no count in it
      // is about something else, whatever result word it holds: "Motion passes with a vote of 8 ayes.
      // Going to your next item, which is item 5.4, adopt a resolution … approved by the commission."
      if (found.length === 0 && result !== null && lastCount !== null) break;
      if (found.length === 0 && !outcome) {
        // One short aside ("Thank you.") may sit between the counts and the result.
        if (e - s <= 3 && skipped === 0 && (!hasNumber || repeats)) {
          skipped++;
          s = e;
          continue;
        }
        // So may the item the result is about, when the very next sentence states that result: its
        // number alone ("10 ayes. 26-16-73. Councilmember ... has passed."), or its name where the
        // speech model ended the sentence early ("Seven ayes. ... amendment number one to the mayor's
        // proposed. 2027 budget has passed."). Not a sentence that moves the meeting on.
        if (skipped === 0 && e < windowEnd && namesTheItem(tok, s, e, hasNumber)) {
          const next = resultIn(tok, e, Math.min(sentenceEnd(tok, e), windowEnd));
          if (next !== null && next.words.includes(" ")) {
            skipped++;
            s = e;
            continue;
          }
        }
        break;
      }
      skipped = 0;
      if (found.length > 0) {
        const forTheItem = ref !== null && !others;
        if (ref !== null && !others) {
          const entry = { ref, ayes: null as number | null, noes: null as number | null };
          for (const count of found.slice(ofTheWhole)) {
            if (count.label === "ayes" && entry.ayes === null) entry.ayes = count.value;
            if (count.label === "noes" && entry.noes === null) entry.noes = count.value;
          }
          byRef.push(entry);
          // The same count for each of the other items listed with it.
          for (const other of listed) if (other !== ref) byRef.push({ ...entry, ref: other });
        }
        if (!forTheItem || ofTheWhole > 0) {
          for (const count of forTheItem ? found.slice(0, ofTheWhole) : found) {
            const seen = heardValues[count.label];
            if (!seen.includes(count.value)) seen.push(count.value);
            if (disputed.has(count.label)) continue;
            if (counts[count.label] === null) counts[count.label] = count.value;
            else if (counts[count.label] !== count.value) {
              // The count is usually said twice, by the clerk and then the chair. Two different numbers
              // mean one of them was misheard, so neither is given as the count.
              notes.push(`Two different counts of ${count.label} were heard (${counts[count.label]} and ${count.value}); neither is used alone.`);
              counts[count.label] = null;
              disputed.add(count.label);
            }
          }
        }
        lastCount = found[found.length - 1];
      }
      if (outcome && !result) result = outcome;
      if (outcome) lastMark = Math.max(lastMark, outcome.at + 1);
      // A sentence that runs on after the counts ("...1 excused, 5— So we're going to reorder") is cut there.
      // So is one whose next words move the meeting on, however few they are ("…six ayes going to item 5.27").
      const movesOn = lastMark > s && lastMark < e && ["going", "moving"].includes(tok.plain[lastMark]) && lastMark + 1 < e && tok.plain[lastMark + 1] === "to";
      end = e - lastMark > 4 || movesOn ? lastMark : e;
      s = e;
    }
    // "1 no. Gallo.": the clerk names who it was.
    if (lastCount && lastCount.label !== "ayes" && lastCount.label !== "present" && lastCount.value >= 1 && lastCount.value <= 3) {
      const answer: Answer = lastCount.label === "noes" ? "no" : lastCount.label === "abstain" ? "abstain" : lastCount.label === "excused" ? "excused" : "absent";
      const memberIds: string[] = [];
      // After the announcement, or inside its last sentence straight after the count: "…1 excused, Houston."
      let at = lastCount.to < end && tok.comma[lastCount.to - 1] ? lastCount.to : end;
      while (memberIds.length < lastCount.value && at < Math.min(limit, tok.words.length) && (at === 0 || tok.end[at - 1] || tok.comma[at - 1])) {
        const shape = tryCall(tok, names, at, Math.min(limit, tok.words.length));
        if (!shape || !shape.match || !shape.match.strong || shape.hasTitle) break;
        memberIds.push(shape.match.memberId);
        at = shape.next;
      }
      if (memberIds.length > 0) {
        // `complete`: as many names as were counted, so these are all the members of that kind.
        named.push({ answer, memberIds, complete: memberIds.length === lastCount.value });
        end = Math.max(end, at);
      }
    }
  }

  const span = spanOf(tok.words, start, end);
  const announcement: Announcement = {
    span,
    text: textOf(tok.words, start, end),
    ayes: counts.ayes,
    noes: counts.noes,
    abstain: counts.abstain,
    excused: counts.excused,
    absent: counts.absent,
    present: counts.present,
    result: result ? result.result : null,
    resultWords: result ? result.words : null,
    byRef,
  };
  if (named.length > 0) announcement.named = named;
  // Each way a disputed count could be, with the undisputed counts as they are.
  let alternatives: Counts[] = [];
  if (disputed.size > 0) {
    alternatives = [{ ayes: counts.ayes, noes: counts.noes, abstain: counts.abstain, excused: counts.excused, absent: counts.absent, present: counts.present }];
    for (const label of disputed) {
      const next: Counts[] = [];
      for (const base of alternatives) for (const value of heardValues[label].slice(0, 3)) next.push({ ...base, [label]: value });
      alternatives = next.slice(0, 9);
    }
  }
  return { announcement, named, notes, alternatives };
}
