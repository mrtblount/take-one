// What a motion on the consent calendar is on.
//
// A consent calendar is a section of the agenda, passed by one roll call. The motion is on the whole
// section as the agenda prints it, less what the meeting took out of it: an item voted on by itself,
// an item the motion excepts, and an item said to be continued, withdrawn, removed or pulled. Which
// items the speech model happened to write down while members of the public were speaking says
// nothing about what the motion is on.
//
// The motion itself often names a few items by number: "to approve the consent calendar, which also
// includes continuing item 6.5 to the next council meeting, and with item 6.6 as amended". Each such
// number is read by the clerk's formula for it. One that fits no formula puts that one item in doubt,
// and that item is left out. It does not cost the calendar.

import type { PutOff, Span } from "./types";
import { agendaNumber, sectionLines, undotted, type AgendaIndex } from "./agenda";
import { sentenceEnd, spanOf, type Tokens } from "./text";
import { on } from "./switches";

/** The agenda's consent section: the lines under the heading that says "consent" and has the most items, and that heading's own number. */
export function consentHeading(index: AgendaIndex): { number: string | null; section: string[] } {
  let section: string[] = [];
  let number: string | null = null;
  for (const candidate of index.lines) {
    if (candidate.fileNumber || !/consent/i.test(candidate.title)) continue;
    const under = sectionLines(index, candidate);
    if (under.length > section.length) {
      section = under;
      number = agendaNumber(candidate.agendaNumber);
    }
  }
  return { number, section };
}

/**
 * Whether what was announced names the consent calendar by its place on the agenda as what passed:
 * "Item 6 was approved as amended with 8 ayes", "Item number 6, the consent calendar is approved".
 * `number` is the agenda number of the consent heading. An urgency finding is announced as such.
 */
export function announcesTheCalendar(text: string, number: string | null): boolean {
  if (number === null || /\burgency\b/i.test(text)) return false;
  return new RegExp(`\\bitem (number )?${number.replace(/\./g, "\\.")}(?![.\\d])[^.]*\\b(approved|adopted|passes|passed|carries|carried)\\b`, "i").test(text);
}

const THE_CALENDAR = "(?:the |our |this |today's |tonight's )?(?:(?:remainder|balance|rest) of the )?consent (?:calendar|agenda)";

/**
 * What in a roll call's own words makes it the vote that adopts the consent calendar, or null when
 * nothing does. Naming the calendar is not enough: "For item 5.21 to be withdrawn from the consent
 * calendar, moved by …" is a vote about one item, and so is a motion to remove, move, add, continue
 * or reorder something on the calendar, to suspend the rules for it, or to hear the public on it.
 * Three things say the calendar itself is adopted:
 *
 * "announced": the calendar is what the result is said of. "The consent calendar has been approved
 * with 8 ayes", "Consent calendar passes as amended", or by its place on the agenda, "Item 6 was
 * approved". Not "the motion to pull it from the consent calendar passes": there the calendar is
 * where something is taken from.
 *
 * "moved": the motion's own verb is to approve, adopt, pass or accept, and what it approves is the
 * calendar. "To approve the consent calendar, noting…", "approval of the consent agenda as amended".
 *
 * "put": the clerk puts the calendar to the vote in the formula that states a motion or calls the
 * roll. "On the consent calendar, moved by …", "a motion by …, seconded by … on the consent
 * calendar", "On roll for the consent calendar". This is the weakest of the three, and it does not
 * count when the same words take something from the calendar or move it to the non-consent part.
 */
export function adoptsTheCalendar(leadText: string, announcementText: string, announcedResult: boolean, number: string | null): "announced" | "moved" | "put" | null {
  const lead = leadText.toLowerCase().replace(/\s+/g, " ");
  const announced = announcementText.toLowerCase().replace(/\s+/g, " ");
  if (announcedResult) {
    if (announcesTheCalendar(announcementText, number)) return "announced";
    // The calendar as the subject of the result, not something a preposition hangs on.
    const subject = new RegExp(`(?:^|[^a-z'])(?:(from|off|of|to|on|in|for|about|regarding|onto|into) )?(${THE_CALENDAR})(?: has| have| had| is| was| be| been| now| hereby)* (?:approved|adopted|passes|passed|passing|carries|carried)\\b`, "g");
    for (const match of announced.matchAll(subject)) {
      if (match[1] === undefined && !/\burgency\b/.test(announced)) return "announced";
    }
  }
  if (new RegExp(`\\b(?:to (?:approve|adopt|pass|accept)|(?:approval|adoption|passage|acceptance) of) ${THE_CALENDAR}\\b`).test(lead)) return "moved";
  const put =
    new RegExp(`\\bon ${THE_CALENDAR},? (?:we have |there is |there was |was |is |i have |i had )?(?:a )?(?:motion|moved)\\b`).test(lead) ||
    new RegExp(`\\b(?:seconded|second) by(?: [^ ]+){1,4}? on ${THE_CALENDAR}\\b`).test(lead) ||
    new RegExp(`\\b(?:roll|roll call|vote|voting) (?:on|for) ${THE_CALENDAR}\\b`).test(lead);
  const takesFromIt = new RegExp(`\\b(?:from|off|out of) ${THE_CALENDAR}\\b`).test(lead) || /\bto (?:the )?non-?consent\b/.test(lead);
  return put && !takesFromIt ? "put" : null;
}

/**
 * Whether a motion's own words say it does something to the calendar other than adopt it: takes an
 * item from it or off it, moves one to the non-consent part, adds one to it, continues or postpones
 * one of its items, reorders it, suspends the rules, or takes comment on it. "For item 5.21 to be
 * withdrawn from the consent calendar", "to add the ferry contract to the consent calendar". What an
 * adopting motion notes in passing ("noting that item 6.5 was removed from the consent calendar") is
 * not the motion's own act: the act is said as "to …".
 */
/** Up to eighty characters that do not end a sentence. The dot inside a number ("item 5.21") does not. */
const WITHIN_THE_SENTENCE = "(?:[^.?!]|\\.(?=\\d)){0,80}";

export function takesFromTheCalendar(leadText: string): boolean {
  const lead = leadText.toLowerCase().replace(/\s+/g, " ");
  const calendar = "(?:the |our |this |today's |tonight's )?(?:non-?)?consent(?: (?:calendar|agenda))?";
  return (
    new RegExp(`\\bto (?:be )?(?:withdraw|withdrawn|remove|removed|pull|pulled|take|taken|move|moved|add|added|continue|continued|postpone|postponed|defer|deferred|table|tabled|reschedule|rescheduled)\\b${WITHIN_THE_SENTENCE}\\b(?:from|off|out of|to|onto|on|in) ${calendar}\\b`).test(lead) ||
    new RegExp(`\\bto (?:reorder|rearrange)\\b${WITHIN_THE_SENTENCE}\\b${calendar}\\b`).test(lead) ||
    (/\bsuspend(?:ed|ing|s)? (?:the )?rules\b/.test(lead) && /\bconsent (?:calendar|agenda)\b/.test(lead))
  );
}

/** An item of the consent section named by its agenda number, as spoken. */
type Named = { at: number; to: number; number: string; lineIds: string[] };

/**
 * The agenda number a word, or two, says: "6.5", "6.5,", "S6.28", "S.6.30", and "item 6. 5", which
 * is how a speech model sometimes writes "item 6.5". Null when the words there are not such a number.
 */
function numberAt(tok: Tokens, at: number, limit: number, index?: AgendaIndex, section?: Set<string>): { number: string; length: number } | null {
  const raw = tok.words[at].w;
  const whole = /^[A-Za-z]?\.?(\d{1,2})\.(\d{1,2})[.,;:?!)]*[—–-]*$/.exec(raw);
  if (whole) return { number: `${whole[1]}.${whole[2]}`, length: 1 };
  // "item 525", "item S541": the dot left out. Read only as an item of this calendar, so that it can
  // take that one item out of what is stated and can never make the motion unreadable.
  const bare = index && section ? /^[A-Za-z]?(\d{2,4})[.,;:?!)]*[—–-]*$/.exec(raw) : null;
  if (bare && index && section && at > 0 && (tok.plain[at - 1] === "item" || tok.plain[at - 1] === "items")) {
    const number = undotted(index, bare[1]);
    if (number !== null && (index.numbered.get(number) ?? []).some((lineId) => section.has(lineId))) return { number, length: 1 };
  }
  const head = /^(\d{1,2})\.$/.exec(raw);
  if (head && at + 1 < limit && at > 0 && (tok.plain[at - 1] === "item" || tok.plain[at - 1] === "items")) {
    const rest = /^(\d{1,2})[.,;:?!)]*$/.exec(tok.words[at + 1].w);
    if (rest) return { number: `${head[1]}.${rest[1]}`, length: 2 };
  }
  return null;
}

/** Words a speaker puts between a number said wrong and the number meant: "6.5— I'm sorry, 6.12". */
const PUTTING_RIGHT = new Set(["i'm", "im", "i", "am", "sorry", "pardon", "excuse", "me", "rather", "correction", "apologies", "or", "no", "not", "um", "uh"]);

/**
 * Where the number is that a speaker says after breaking one off, from `at` (the word after the one
 * broken off): straight away ("6.25— 6.5"), or after a few words that put it right ("6.5— I'm sorry,
 * 6.12"). Null when no number follows that way.
 */
function saidAgainAt(tok: Tokens, at: number, limit: number): number | null {
  for (let k = at; k < Math.min(limit, at + 5); k++) {
    if (numberAt(tok, k, limit) !== null) return k;
    if (!PUTTING_RIGHT.has(tok.plain[k])) return null;
  }
  return null;
}

/**
 * Every agenda number said between `from` and `to`: those of `section` in `named`, those of other
 * parts of the agenda in `strangers`. A number the speaker broke off and said again ("6.25— 6.5") is
 * passed over.
 */
function namedIn(tok: Tokens, index: AgendaIndex, section: Set<string>, from: number, to: number): { named: Named[]; strangers: Named[] } {
  const named: Named[] = [];
  const strangers: Named[] = [];
  for (let i = from; i < to; i++) {
    const found = numberAt(tok, i, to, index, section);
    if (!found) continue;
    const end = i + found.length;
    const brokenOff = tok.dash[end - 1] && saidAgainAt(tok, end, to) !== null;
    if (!brokenOff) {
      const lineIds = (index.numbered.get(found.number) ?? []).filter((lineId) => section.has(lineId));
      if (lineIds.length > 0) named.push({ at: i, to: end, number: found.number, lineIds });
      else if (index.numbers.has(found.number)) strangers.push({ at: i, to: end, number: found.number, lineIds: [] });
    }
    i = end - 1;
  }
  return { named, strangers };
}

/** To take an item out: said before its number ("continuing item 6.5", "pull 6.21"). */
const TAKING_OUT = new Set(["continue", "continuing", "withdraw", "withdrawing", "remove", "removing", "pull", "pulling", "postpone", "postponing", "table", "tabling", "reschedule", "rescheduling", "defer", "deferring"]);
/**
 * Of those verbs, the ones that put the item off to another day, with the word for what they do. A
 * motion that says it does this ("which includes continuing item 6.5 to the next meeting") is voted
 * on with the calendar, and the roll call is a vote on that too. To withdraw, remove or pull an item
 * takes it off the calendar and decides nothing about it.
 */
const PUTTING_OFF = new Map<string, PutOff>([
  ["continue", "continued"],
  ["continuing", "continued"],
  ["reschedule", "rescheduled"],
  ["rescheduling", "rescheduled"],
  ["postpone", "postponed"],
  ["postponing", "postponed"],
]);
/** Taken out: said after its number with "is", "was", "be" and the like ("6.5 was removed", "be continued"). */
const TAKEN_OUT = new Set(["continued", "withdrawn", "removed", "pulled", "postponed", "tabled", "rescheduled", "deferred"]);
const IS_OR_BE = new Set(["is", "was", "are", "were", "be", "been", "being"]);
/** Words that may stand between the verb and the number: "continue the item as 6.25". */
const BEFORE_A_NUMBER = new Set(["the", "item", "items", "number", "of", "on", "as", "and"]);
/** Words that say an item is adopted in a changed form. It stays in the calendar. */
const AS_AMENDED = new Set(["amended", "amendment", "amendments"]);
/** Words that lead from "amendment" to the number of the item amended: "the amendments made to item 6.12". */
const TO_AN_ITEM = new Set(["made", "to", "for", "in"]);
/** Words that carry a run of numbers from one to another: "items 6.28 through 6.30". */
const THROUGH = new Set(["through", "thru", "to"]);

/** How far before a number its verb may stand, and how far after it what is said of it may run. */
const BEFORE = 5;
const AFTER = 20;

/**
 * Whether the words say the item named at `at`..`to` is being taken out: "continuing item 6.5",
 * "6.5 was removed from the consent calendar", "item 6.40, the agreement for signage, be continued
 * until the next meeting", "6.5 … moved to non-consent". `floor` and `ceiling` bound its clause.
 *
 * Null when they do not. Otherwise `verb` is the verb said before the number that does it
 * ("continuing"), or null when it is said of the number afterwards ("was removed", "be continued"):
 * those words report that the item is out, and do not say this motion puts it out.
 */
function takenOut(tok: Tokens, at: number, to: number, floor: number, ceiling: number): { verb: string | null } | null {
  for (let i = at - 1; i >= Math.max(floor, at - BEFORE); i--) {
    if (TAKING_OUT.has(tok.plain[i])) return { verb: tok.plain[i] };
    if (!BEFORE_A_NUMBER.has(tok.plain[i]) && !TAKEN_OUT.has(tok.plain[i])) break;
  }
  for (let i = to; i < Math.min(ceiling, to + AFTER); i++) {
    if (tok.plain[i] === "nonconsent") return { verb: null };
    if (!TAKEN_OUT.has(tok.plain[i])) continue;
    // "6.7 continued to the next meeting": said straight after the number. Further on it needs "is", "was" or "be":
    // "Item 5.4, declaring a continued homeless emergency" says nothing of the kind.
    if (i === to) return { verb: null };
    for (let k = i - 1; k >= Math.max(to, i - 3); k--) if (IS_OR_BE.has(tok.plain[k])) return { verb: null };
  }
  return null;
}

/** Of the words for an item taken out, those that also say an item was put off to today: "…which was continued from the June 2nd meeting". */
const PUT_OFF_TO_TODAY = new Set(["continued", "postponed", "rescheduled", "deferred", "tabled"]);
/** "Is", "was", "has been": words that state it as done. "Be" does when "will" or "shall" stands before it; "should be pulled" asks for it. */
const IS_DONE = new Set(["is", "was", "are", "were", "been", "being"]);

/**
 * Whether the clerk, reading the calendar out, states that the item whose number ends at `to` is not
 * on it: "Item 6.2, the Oakland Area annual budget for fiscal year '26 and '27, has been
 * removed from this agenda", "items 6.1 and 6.2 have been removed", "6.7 continued to the next
 * meeting", "item 6.40 will be continued". What is said of a number runs to the end of its sentence, or
 * to `ceiling`, where the next number stands.
 *
 * Narrower than `takenOut`, which also takes a request for a doubt ("I would like to pull 6.21", "that
 * item 6.40 be continued"): here the words have to state it as done or settled. And an item "continued
 * from the last meeting" was put off to today, and is here.
 */
export function statedAsTakenOut(tok: Tokens, to: number, ceiling: number): boolean {
  const end = Math.min(ceiling, sentenceEnd(tok, to - 1));
  for (let i = to; i < Math.min(end, to + AFTER); i++) {
    if (!TAKEN_OUT.has(tok.plain[i])) continue;
    if (PUT_OFF_TO_TODAY.has(tok.plain[i]) && i + 1 < tok.words.length && tok.plain[i + 1] === "from") continue;
    if (i === to) return true;
    for (let k = i - 1; k >= Math.max(to, i - 3); k--) {
      if (IS_DONE.has(tok.plain[k])) return true;
      if (tok.plain[k] === "be" && k > to && (tok.plain[k - 1] === "will" || tok.plain[k - 1] === "shall")) return true;
    }
  }
  return false;
}

/** What the numbers named in a consent motion do to it. */
export type ConsentMotion = {
  /** Lines the motion takes out of the calendar, or leaves in doubt: not decided by this roll call. */
  leaveOut: string[];
  /** Those of them the motion takes out in words that were read ("continuing item 6.5"). */
  takenOut: string[];
  /**
   * Those of them the motion itself puts off to another day, by a verb said before the number ("which
   * includes continuing item 6.5, 6.6, and 6.7"), with the word for what it does and where the number
   * is said. The roll call on the motion is the vote on that as well.
   */
  putOff: { lineId: string; word: PutOff; evidence: Span }[];
  /** Where the numbers are said: they qualify the motion and do not name it. */
  spans: Span[];
  /** What was done with each number that is left out, in plain words. */
  notes: string[];
  /** Why the motion cannot be read at all, or null. */
  refuse: string | null;
};

/**
 * Read the item numbers in a motion on the consent calendar, between `from` and `to`. `skip`: stretches
 * already read as a noted vote or an item the motion excepts.
 *
 * "Continuing item 6.5 to the next meeting", "item 6.5 was removed from the consent calendar": the item
 * is not adopted by this roll call, and is left out. "Item 6.6 as amended", "item 6.25 as amended, as
 * well as items 6.28 through 6.30": the item is adopted with the calendar, and stays. Any other number
 * was said for a reason the words do not show: that item alone is left out. A number that is on the
 * agenda and not in the consent section is another matter: the motion is then on more than the
 * calendar, or on something else, and it is not read.
 */
export function readConsentMotion(tok: Tokens, index: AgendaIndex, section: string[], from: number, to: number, skip: Span[], adopted = false): ConsentMotion {
  const free = (at: number) => !skip.some((span) => at >= span.from && at < span.to);
  const all = namedIn(tok, index, new Set(section), from, to);
  const named = all.named.filter((one) => free(one.at));
  const strangers = all.strangers.filter((one) => free(one.at));
  const out: ConsentMotion = { leaveOut: [], takenOut: [], putOff: [], spans: [], notes: [], refuse: null };
  if (strangers.length > 0) {
    // An item of another part of the agenda. When the roll call's own words adopt the calendar ("On
    // roll for the consent calendar, moved by …", "to approve the consent calendar"), it is the
    // calendar's vote whatever else it names: the calendar is decided and nothing is said of that
    // item. When they do not, this may be a vote on that item and not on the calendar at all.
    if (!adopted) {
      out.refuse = `The motion names ${strangers.map((one) => one.number).join(", ")}, which is not on the consent calendar: this may be a vote on that item and not on the calendar, and then every vote in it would be printed on items it was not cast on.`;
      return out;
    }
    for (const one of strangers) {
      out.spans.push(spanOf(tok.words, one.at, one.to));
      out.notes.push(`The motion names ${one.number}, which is in another part of the agenda; nothing is stated about it from this roll call.`);
    }
  }
  // A number alone, or a run from one to another: "items 6.28 through 6.30".
  const groups: { first: Named; last: Named }[] = [];
  for (let k = 0; k < named.length; k++) {
    const first = named[k];
    const next = k + 1 < named.length ? named[k + 1] : null;
    if (next && next.at === first.to + 1 && THROUGH.has(tok.plain[first.to])) {
      groups.push({ first, last: next });
      k++;
    } else groups.push({ first, last: first });
  }
  const order = section.map((lineId) => index.numberOf.get(lineId) ?? "");
  let before: "out" | "amended" | "unread" | null = null;
  // The verb that took the number before out, when one said before that number did.
  let verbBefore: string | null = null;
  const amended = new Set<string>();
  const said: { lineIds: string[]; out: boolean; putOff: PutOff | null; evidence: Span; note: string }[] = [];
  for (let g = 0; g < groups.length; g++) {
    const { first, last } = groups[g];
    let lineIds = [...first.lineIds];
    if (last !== first) {
      const a = order.indexOf(first.number);
      const b = order.lastIndexOf(last.number);
      // "Items 4.12 through 4.2": the two ends are items of the calendar, said the wrong way round.
      // The run is the items between them.
      const low = order.indexOf(last.number);
      const high = order.lastIndexOf(first.number);
      if (a >= 0 && b < a && low >= 0 && high >= low) {
        lineIds = section.slice(low, high + 1);
      } else if (a < 0 || b < a) {
        out.refuse = `The motion names items ${first.number} through ${last.number}, which is not a run of consent items.`;
        return out;
      } else lineIds = section.slice(a, b + 1);
    }
    // What is said of a number runs from the number before it to the next one, inside its sentence.
    const floor = Math.max(from, tok.sentStart[first.at], g > 0 ? groups[g - 1].last.to : from);
    const ceiling = Math.min(to, sentenceEnd(tok, last.to - 1), g + 1 < groups.length ? groups[g + 1].first.at : to);
    out.spans.push(spanOf(tok.words, first.at, last.to));
    let status: "out" | "amended" | "unread" = "unread";
    let verb: string | null = null;
    const how = takenOut(tok, first.at, last.to, floor, ceiling);
    // "Continuing item 6.5, 6.6, and 6.7": a number said straight after one that a verb takes out, with
    // nothing between them but "and" or "or", is in that verb's list. Not when it is said to be amended
    // ("continuing item 6.5 and 6.6 as amended" does not say which of the two is meant for 6.6).
    const previous = g > 0 ? groups[g - 1].last : null;
    const between = previous ? tok.plain.slice(previous.to, first.at) : [];
    let amendedAfter = false;
    for (let i = last.to; i < Math.min(ceiling, last.to + AFTER); i++) if (tok.plain[i] === "amended") amendedAfter = true;
    const listed = how === null && verbBefore !== null && previous !== null && between.length <= 1 && between.every((word) => word === "and" || word === "or") && tok.sentStart[first.at] === tok.sentStart[previous.at] && !amendedAfter;
    if (how !== null) {
      status = "out";
      verb = how.verb;
    } else if (listed) {
      status = "out";
      verb = verbBefore;
    } else {
      for (let i = last.to; i < Math.min(ceiling, last.to + AFTER); i++) if (AS_AMENDED.has(tok.plain[i])) status = "amended";
      // "the amendment to item 6.21", "the amendments made to item 6.5— I'm sorry, 6.12": said before
      // the number, with nothing between them but the words that lead to a number, a number broken
      // off and the words that put it right.
      for (let i = first.at - 1; i >= floor && status === "unread"; i--) {
        if (AS_AMENDED.has(tok.plain[i])) status = "amended";
        else if (!BEFORE_A_NUMBER.has(tok.plain[i]) && !TO_AN_ITEM.has(tok.plain[i]) && tok.plain[i] !== "read" && !PUTTING_RIGHT.has(tok.plain[i]) && !(tok.dash[i] && numberAt(tok, i, to) !== null)) break;
      }
      // "…as amended, as well as items 6.28 through 6.30", "…and item 6.7": what was said of the
      // number before, in the same sentence, goes for this one.
      let joined = false;
      for (let i = Math.max(floor, first.at - BEFORE); i < first.at; i++) if (["and", "also", "well", "plus"].includes(tok.plain[i])) joined = true;
      if (status === "unread" && before !== null && joined && g > 0 && tok.sentStart[first.at] === tok.sentStart[groups[g - 1].last.at]) status = before;
    }
    before = status;
    verbBefore = status === "out" ? verb : null;
    if (status === "amended") {
      for (const lineId of lineIds) amended.add(lineId);
      continue;
    }
    const label = last === first ? first.number : `${first.number} through ${last.number}`;
    const putOff = status === "out" && verb !== null ? (PUTTING_OFF.get(verb) ?? null) : null;
    const note =
      putOff !== null
        ? `The motion puts ${label} off to another day (“${verb}”). It is not adopted by this roll call; the vote is stated for it as “${putOff}”.`
        : status === "out"
          ? `The motion takes ${label} out of the consent calendar; it is not decided by this roll call.`
          : `The motion names ${label} in words that were not read; nothing is stated about it from this roll call.`;
    said.push({ lineIds, out: status === "out", putOff, evidence: spanOf(tok.words, first.at, last.to), note });
  }
  for (const one of said) {
    // An item named twice, once in words that were not read and once as amended ("the amendment read in
    // for item 5.7. 5.5. Oh yes, the removal of 5.5 and the amendments made to item 5.7"), is adopted as
    // amended. An item the motion takes out is out, whatever else is said of it.
    const lineIds = one.out ? one.lineIds : one.lineIds.filter((lineId) => !amended.has(lineId));
    if (lineIds.length === 0) continue;
    for (const lineId of lineIds) if (!out.leaveOut.includes(lineId)) out.leaveOut.push(lineId);
    if (one.out) for (const lineId of lineIds) if (!out.takenOut.includes(lineId)) out.takenOut.push(lineId);
    if (one.putOff !== null) for (const lineId of lineIds) if (!out.putOff.some((other) => other.lineId === lineId)) out.putOff.push({ lineId, word: one.putOff, evidence: one.evidence });
    out.notes.push(one.note);
  }
  return out;
}

/** Whom a speaker asks to take an item off: "ask you to pull", "urge the council to continue". */
const ASKED = new Set(["you", "council", "councilmembers", "councilmember", "members", "body", "yall", "everyone"]);

/**
 * Whether the verb that takes the item at `at` out is something the speaker asks of the council: "we
 * ask the Council to pull and continue the item as 6.25", "I urge you to pull item 6.10", "please
 * pull 6.10". Not "I would like to pull 6.21", which a member says of an item she pulls herself, and
 * not anything said of the item after its number ("that item 6.40 be continued").
 */
function askedOfTheCouncil(tok: Tokens, at: number, floor: number): boolean {
  let verb = -1;
  for (let i = at - 1; i >= Math.max(floor, at - BEFORE); i--) {
    if (TAKING_OUT.has(tok.plain[i])) {
      verb = i;
      break;
    }
    if (!BEFORE_A_NUMBER.has(tok.plain[i]) && !TAKEN_OUT.has(tok.plain[i])) break;
  }
  if (verb < 0) return false;
  // "to pull and continue": back over the verbs joined to it.
  let k = verb - 1;
  while (k >= floor && (tok.plain[k] === "and" || tok.plain[k] === "or" || TAKING_OUT.has(tok.plain[k]))) k--;
  if (k < floor) return false;
  if (tok.plain[k] === "please" || tok.plain[k] === "you") return true;
  return tok.plain[k] === "to" && k - 1 >= floor && ASKED.has(tok.plain[k - 1]);
}

/**
 * Items of the consent section that the meeting said were continued, withdrawn, removed or pulled, in
 * the words between `from` and `to` (before the motion): "the administration is requesting that item
 * 6.40, the agreement for signage, be continued until the next meeting", "I would like to pull 6.21".
 * Whoever said it, and whether or not it was done, the item is in doubt, and it is left out.
 */
export function takenOutBefore(tok: Tokens, index: AgendaIndex, section: string[], from: number, to: number): { lineIds: string[]; notes: string[] } {
  const lineIds: string[] = [];
  const notes: string[] = [];
  const { named } = namedIn(tok, index, new Set(section), from, to);
  for (let k = 0; k < named.length; k++) {
    const one = named[k];
    const floor = Math.max(from, tok.sentStart[one.at], k > 0 ? named[k - 1].to : from);
    const ceiling = Math.min(to, sentenceEnd(tok, one.to - 1), k + 1 < named.length ? named[k + 1].at : to);
    if (takenOut(tok, one.at, one.to, floor, ceiling) === null) continue;
    // "…we ask the Council to pull and continue the item as 6.25": somebody asks the council to do it.
    // The council may not, and when it does the clerk or the motion says so.
    if (on("TAKE_ONE_ASKED_OF_THE_COUNCIL") && askedOfTheCouncil(tok, one.at, floor)) continue;
    let added = false;
    for (const lineId of one.lineIds) {
      if (lineIds.includes(lineId)) continue;
      lineIds.push(lineId);
      added = true;
    }
    if (added) notes.push(`${one.number} was said to be continued, withdrawn, removed or pulled before the consent calendar was voted on; it is left out.`);
  }
  return { lineIds, notes };
}

/**
 * The lines of items the agenda marks as supplemental: added after the agenda was first posted, and
 * numbered with a letter in front ("S5.6", "S6.28").
 */
export function supplementalLines(index: AgendaIndex): Set<string> {
  const numbers = new Set<string>();
  for (const line of index.lines) {
    const raw = (line.agendaNumber ?? "").trim();
    const number = agendaNumber(line.agendaNumber);
    if (number !== null && /^[A-Za-z]/.test(raw)) numbers.add(number);
  }
  const lines = new Set<string>();
  for (const line of index.lines) {
    const number = index.numberOf.get(line.id);
    if (number !== undefined && numbers.has(number)) lines.add(line.id);
  }
  return lines;
}

/** Whether the roll call is on an urgency finding: the finding that lets a late item be taken up at all. */
export function isUrgencyFinding(leadText: string, announcementText: string): boolean {
  if (/\b(urgency (motion|finding|findings|statement|vote)|urgencies)\b/i.test(leadText) || /\b(urgency (finding|findings)|urgencies)\b[^.]*\b(approved|adopted|passes|passed)\b/i.test(announcementText)) return true;
  // "…moved by …, seconded by …, with the urgency stated." "Urgency passes with a vote of six ayes."
  // The finding is said without the word "finding". Not "the urgency ordinance", which is an item.
  return /\b(with|for|on|of) the urgency\b(?! (ordinance|ordinances|measure|measures|item|items|legislation))/i.test(leadText) || /\burgency stated\b/i.test(leadText) || /\b(the )?urgency (is |was |has been )?(approved|adopted|passes|passed)\b/i.test(announcementText);
}

/** Whether the words of an urgency finding say which items it is for: "the urgencies for items S5.42, 5.43 and 5.44", "the urgency vote for item 6.15". */
export function urgencyNamesItems(leadText: string, announcementText: string): boolean {
  const pattern = /\burgenc(y|ies)\b[^.?!]{0,60}\b(for|on) (the )?items?\b/i;
  return pattern.test(leadText) || pattern.test(announcementText);
}
