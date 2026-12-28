// Tying a roll call to the agenda lines it was on.
//
// In order of trust: the item named in the words that introduce the roll call ("roll call on Council
// Bill 26-1762"), the item named in the announcement ("Council Bill 26-1762 has been ordered
// published"), a list of numbers read into the motion (a block vote), the consent calendar, and
// last the item the meeting most recently took up. A roll call none of these reach is left unlinked.

import type { AgendaLine, LinkHow, MotionKind, PutOff, RollCall, Span, TurnedDown } from "./types";
import { committeeSection, findHeadings, findReadings, findRefs, presentsOthers, RECOMMENDED, spokenSuffixLines, undotted, type AgendaIndex, type Heading, type Ref } from "./agenda";
import { countAt, resultIn } from "./announcement";
import { isTitle, similarity, STRONG } from "./names";
import { adoptsTheCalendar, announcesTheCalendar, consentHeading, isUrgencyFinding, readConsentMotion, statedAsTakenOut, supplementalLines, takenOutBefore, takesFromTheCalendar, urgencyNamesItems, type ConsentMotion } from "./consent";
import { cleanNumber, readItemList } from "./noted";
import { on } from "./switches";
import { isNumeric, plain, sentenceEnd, smallNumber, spanOf, startsSentence, textOf, type Tokens } from "./text";

export type LinkedItem = { lineId: string; fileNumber: string | null; how: LinkHow; evidence: Span };

export type Link = {
  motion: MotionKind;
  /** Set when the motion's own words put the item off to another day ("to continue this item to …"). */
  putOff?: PutOff;
  /**
   * Lines a motion on the consent calendar itself puts off to another day ("which includes continuing
   * item 6.5"), by the word for what it does. They are not among `items`: the roll call adopts those,
   * and is stated on these as a vote that continued them.
   */
  alsoPutsOff?: { word: PutOff; items: LinkedItem[] }[];
  /** Set when the motion is to reject or deny, and every line in `items` is what it turns down. */
  turnedDown?: TurnedDown;
  /**
   * Lines the same motion turns down while it adopts the lines in `items`: "a motion to reject the
   * slate", on an item with one resolution that accepts the slate and one that rejects it.
   */
  alsoTurnsDown?: { word: TurnedDown; items: LinkedItem[] }[];
  motionText: string;
  items: LinkedItem[];
  /** Where this item reached the floor: the start of the debate that ends at the roll call. */
  floorFrom: number;
  notes: string[];
  /**
   * Lines of the consent calendar this roll call is on that were left out of it in doubt: named in the
   * motion in words that were not read, said by somebody earlier to be continued or pulled, or not
   * heard when the calendar was read out. Not lines an earlier roll call decided, and not lines the
   * motion itself takes out. A vote noted on one of them is about that line, and takes nothing from
   * the others.
   */
  setAside?: string[];
};

/** Everything about the agenda's traces in one transcript, found once per meeting. */
export type AgendaTraces = { refs: Ref[]; headings: Heading[] };

export function traceAgenda(tok: Tokens, index: AgendaIndex): AgendaTraces {
  const refs = findRefs(tok, index, 0, tok.words.length);
  // Numbers said with their dot left out take no part in finding the headings: those are found as if
  // such numbers had not been read at all. Each then stands as a heading of its own, marked, which
  // only the reading-out of the consent calendar looks at.
  const headings = findHeadings(
    tok,
    index,
    refs.filter((ref) => !ref.undotted),
    findReadings(tok, index),
  );
  for (const ref of refs) {
    if (ref.undotted && ref.lineIds.length > 0) headings.push({ at: ref.at, to: ref.to, lineIds: ref.lineIds, how: "agenda-number", strength: 0, dispensed: false, opens: false, undotted: true });
  }
  headings.sort((a, b) => a.at - b.at);
  return { refs, headings };
}

const DOC_WORDS = new Set(["bill", "bills", "resolution", "resolutions", "ordinance", "ordinances", "proclamation", "proclamations", "item", "items"]);

/** A document word earlier in the same sentence: "Proclamation 26— I'm going to say 1900 has been adopted." */
function docWordBefore(tok: Tokens, at: number): boolean {
  for (let i = at - 1; i >= tok.sentStart[at]; i--) if (DOC_WORDS.has(tok.plain[i])) return true;
  return false;
}

/** A document word straight before the number, as a number is said in talk: "Council Bill 0230", "Bill Number 0230". */
function saidWithWhatItIs(tok: Tokens, at: number): boolean {
  for (let i = at - 1; i >= Math.max(0, at - 3); i--) {
    if (tok.end[i]) return false;
    if (DOC_WORDS.has(tok.plain[i])) return true;
  }
  return false;
}

function inside(ref: Ref, spans: Span[]): boolean {
  return spans.some((span) => ref.at >= span.from && ref.at < span.to);
}

/** The motion's kind, from the words that state it and the words that announce its result. */
/**
 * Whether a motion is about the meeting itself and not about anything on the agenda: to extend the
 * meeting past its hour, to adjourn or recess it, to go into closed session. Such a vote is tied to an
 * item only when its own words name one. The item that was on the floor when it was made is not what
 * it decides ("…to extend the meeting for an hour after 9:30. On roll." while a consent item waits).
 */
export function aboutTheMeeting(leadText: string): boolean {
  const lead = leadText.toLowerCase();
  return (
    /\b(extend|extending|adjourn|adjourning|recess|recessing) (the |this |our |tonight's |today's )?(meeting|session)\b/.test(lead) ||
    /\b(motion|move|moves|moved|moving) to (adjourn|recess)\b/.test(lead) ||
    /\b(enter|go|move|adjourn) into (closed|executive) session\b/.test(lead) ||
    // "On roll to suspend a portion of Rule 29 so we can further discuss this item."
    /\bsuspend(ed|ing|s)? (a |the |this )?((portion|part) of )?(the |our )?rules?\b/.test(lead)
  );
}

/** Words in which a motion says what it does to an item. A roll call whose words have none of them states no action. */
const STATES_AN_ACTION = /\b(to|for) (approve|adopt|pass|accept|receive|file|open|close|introduce|deny|reject|refer|continue|schedule|reschedule|amend|table|postpone|reconsider|suspend|extend|adjourn|recess|confirm|appoint|withdraw|remove|waive|authorize)\b|\b(approval|adoption|passage|introduction)\b/i;
/** A roll call that says it is the vote on removing the item: "a roll call vote to remove this item", "a motion to withdraw this item". */
const VOTE_TO_REMOVE = /\b(vote|motion|roll call) (vote )?to (remove|withdraw|pull) (this|that|the) (item|matter|one)\b/i;
/** The same as the clerk states it, with who moved it between: "a motion by …, seconded by …, to remove, withdraw item 5.1". */
const MOTION_TO_WITHDRAW = /\b(?:motion|moved|move|moves|seconded|second)\b[^.?!]*?\bto (?:(?:remove|withdraw|pull),? )+(?:this |that |the )?(?:item|matter)\b/i;

/** Words that say a motion is being stated in a sentence. */
const MOTION_SAID = new Set(["motion", "moved", "move", "moves", "moving", "second", "seconded"]);
/** A motion's verb that turns something down, and the word for what became of the thing. */
const TURNS_DOWN: Record<string, TurnedDown> = { reject: "rejected", deny: "denied" };
/** After such a verb, words that stand for the item itself and not for something the item is about. */
const THE_ITEM_ITSELF = new Set(["item", "items", "resolution", "resolutions", "ordinance", "ordinances", "legislation", "bill", "bills", "matter", "measure", "it", "this", "that", "them", "number"]);
/** Words of what is turned down that say nothing by themselves. */
const SMALL_WORDS = new Set(["the", "a", "an", "of", "on", "for", "to", "and", "in", "its", "their", "his", "her", "our", "all", "both"]);
/** What a title says its item would do to a thing: "A Resolution Accepting The … Slate", "A Resolution Rejecting The … Slate". */
const WOULD_ACCEPT = new Set(["accepting", "approving", "adopting", "confirming", "appointing", "granting", "upholding", "affirming", "sustaining", "authorizing", "ratifying", "supporting", "awarding"]);
const WOULD_REJECT = new Set(["rejecting", "denying", "disapproving", "opposing", "overturning", "reversing"]);
/** How far after such a word in a title the thing may be named: "Accepting The Police Commission Selection Panel’s Slate". */
const GOVERNS = 12;

/** A motion to turn something down, as the words between `from` and `to` last state it. */
type TurnDown = { word: TurnedDown; about: string[]; at: number };

/**
 * The last motion to reject or deny that the words state: "moved by …, seconded by …, to reject the
 * slate", "I'll make a motion to reject the slate". The verb has to stand in a sentence that states a
 * motion; "I would hate to deny these people" states none. `about` is what it turns down: the words
 * after the verb, to the end of their clause.
 */
function turnsDownIn(tok: Tokens, from: number, to: number): TurnDown | null {
  let found: TurnDown | null = null;
  for (let i = from; i + 1 < to; i++) {
    if (tok.plain[i] !== "to") continue;
    const word = TURNS_DOWN[tok.plain[i + 1]];
    if (word === undefined) continue;
    let stated = false;
    for (let k = Math.max(tok.sentStart[i], from); k < i; k++) if (MOTION_SAID.has(tok.plain[k])) stated = true;
    if (!stated) continue;
    const about: string[] = [];
    for (let k = i + 2; k < to && about.length < 8; k++) {
      about.push(tok.plain[k]);
      if (tok.end[k] || tok.comma[k]) break;
    }
    found = { word, about, at: i };
  }
  return found;
}

/** Whether a later sentence states another motion, one that is not to reject or deny: "…to reject the slate. Second. On the motion to adopt item two, moved by …". */
function anotherMotionAfter(tok: Tokens, at: number, to: number): boolean {
  for (let i = Math.min(sentenceEnd(tok, at), to); i + 1 < to; i++) {
    if (tok.plain[i] !== "to" || TURNS_DOWN[tok.plain[i + 1]] !== undefined) continue;
    if (!STATES_AN_ACTION.test(`to ${tok.plain[i + 1]}`)) continue;
    for (let k = Math.max(tok.sentStart[i], at); k < i; k++) if (MOTION_SAID.has(tok.plain[k])) return true;
  }
  return false;
}

/**
 * What a carried motion to turn something down does to one line of the agenda.
 *
 * "turned-down": the thing is the item itself ("to reject this item", "to deny the resolution"), or the
 * line's own title says the item would accept, approve, confirm or grant the thing ("A Resolution
 * Accepting The … Slate" and "to reject the slate"). "adopted": the title says the item rejects or
 * denies that same thing ("A Resolution Rejecting The … Slate"), so the motion is that line's passage.
 * "unsettled": the title says neither, and what the motion did to this line is not known.
 */
function becomesOf(title: string, about: string[], ownNumbers: Set<string>): "turned-down" | "adopted" | "unsettled" {
  const things = about.filter((word) => !SMALL_WORDS.has(word));
  const others = things.filter((word) => !THE_ITEM_ITSELF.has(word) && !ownNumbers.has(word));
  if (others.length === 0) return "turned-down";
  // A number that is not the item's own ("to reject item two") names something the words do not settle.
  if (others.some((word) => /^\d/.test(word) || smallNumber(word) !== null)) return "unsettled";
  const wanted = new Set(others.flatMap((word) => [word, word.replace(/s$/, ""), `${word}s`]));
  let last: "accept" | "reject" | null = null;
  let since = 0;
  for (const raw of title.toLowerCase().split(/\s+/)) {
    const word = raw.replace(/[’']s\b/, "").replace(/[^a-z0-9]/g, "");
    if (WOULD_ACCEPT.has(word)) {
      last = "accept";
      since = 0;
    } else if (WOULD_REJECT.has(word)) {
      last = "reject";
      since = 0;
    } else {
      since++;
      if (last !== null && since <= GOVERNS && wanted.has(word)) return last === "accept" ? "turned-down" : "adopted";
    }
    // The next piece of legislation in the same title is another clause: "…; Or".
    if (/[;.]$/.test(raw)) last = null;
  }
  return "unsettled";
}

/** The mark a piece of legislation carries in an agenda title when an item has several: "2) A Resolution …", "B) A Resolution …", "…Legislation: 1) A Resolution …". */
function pieceMark(title: string): string | null {
  const leading = /^\W*(\d{1,2}|[A-Za-z])\)\s/.exec(title);
  if (leading) return leading[1].toUpperCase();
  const inside = /:\s*(\d{1,2}|[A-Z])\)\s/.exec(title);
  return inside ? inside[1].toUpperCase() : null;
}

/** Whether a title ends by saying the next piece is an alternative to it: "…To Serve On The Oakland Police Commission; Or". */
function endsWithOr(title: string): boolean {
  return /;\s*or\s*$/i.test(title.trim());
}

/**
 * The option a motion says it adopts, as an agenda title would mark it: "to approve Item 5.1, Option
 * Number 1" (1), "to adopt Option B" (B), "On the motion to adopt item two" (2). Null when the words
 * name none, or name two different ones.
 */
function optionNamed(text: string): string | null {
  const found = new Set<string>();
  for (const match of text.matchAll(/\b[Oo]ption (?:[Nn]umber |[Nn]o\.? )?([A-Z]|\d{1,2})\b(?![a-z])/g)) found.add(match[1]);
  for (const match of text.matchAll(/\b(?:[Oo]ption (?:[Nn]umber )?|(?:adopt|approve|adopting|approving) item )(one|two|three|four|five|six)\b/gi)) {
    const value = smallNumber(match[1].toLowerCase());
    if (value !== null) found.add(String(value));
  }
  return found.size === 1 ? [...found][0] : null;
}

/** "…to schedule this item to the 12/16 agenda on non-consent", "to continue this item to the January 5th meeting": the item is put off, not passed. */
const PUTS_THE_ITEM_OFF = /\bto (schedule|reschedule|continue|postpone|refer) (this|that|the) (item|matter)\b/;
/** The same with a word broken off and said again: "to continue this meet— this item to the next City Council meeting". */
const PUTS_THE_ITEM_OFF_SAID_AGAIN = /\bto (schedule|reschedule|continue|postpone|refer) (?:this|that|the) \S+[—–-]+,? (this|that|the) (item|matter)\b/;
/** "Roll call on the postponement of Council Bill 26-1540". */
const ON_THE_POSTPONEMENT = /\b(roll call|vote|voting) on (the |a |this )?(postponement|motion to postpone)\b/;

/** An announced result that says the item was postponed: "Council Resolution 0562 has been postponed to May 18th". */
const ANNOUNCED_AS_POSTPONED = /\bha(?:s|ve) been postponed\b/i;

/** Where lower-case words say a motion puts the item off, with the verb first among what is caught. */
function putsTheItemOff(text: string): RegExpExecArray | null {
  return PUTS_THE_ITEM_OFF.exec(text) ?? PUTS_THE_ITEM_OFF_SAID_AGAIN.exec(text);
}

/** "On the motion to continue item 6.1 and 6.2 to your next meeting": the verb, whether "item" is said, and the list of numbers the verb acts on. */
const PUTS_NUMBERED_ITEMS_OFF = /\bto (schedule|reschedule|continue|postpone|refer) (items? )?(?:number )?((?:(?:and |or |items? )?[a-z]?\d{1,3}(?:\.\d{1,3})?,? ?)+)/;
/** An agenda number as it is written: "6.1", "s5.41". */
const A_NUMBER_WITH_ITS_DOT = /\b[a-z]?\d{1,3}\.\d{1,3}\b/g;

/**
 * The verb of a motion that puts off the items it names by number, in lower-case words: "to continue
 * item 6.1 and 6.2 to your next meeting", "a motion to continue 6.1 and 6.2". With no "item" before
 * them, the numbers have to be written as an agenda's are ("6.1"): "to continue 30 days" names none.
 *
 * Null when the words name another item anywhere outside the verb's list ("to continue item 6.5 and
 * to approve item 6.6"): the motion then does two things, and the roll call's items are not all put
 * off. The same items named again elsewhere in the words are the same items.
 */
function putsNumberedItemsOff(text: string): string | null {
  const moved = PUTS_NUMBERED_ITEMS_OFF.exec(text);
  if (!moved) return null;
  const listed = new Set((moved[3].match(A_NUMBER_WITH_ITS_DOT) ?? []).map((number) => number));
  if (moved[2] === undefined && listed.size === 0) return null;
  const from = moved.index;
  const to = moved.index + moved[0].length;
  for (const number of text.matchAll(A_NUMBER_WITH_ITS_DOT)) if ((number.index < from || number.index >= to) && !listed.has(number[0])) return null;
  return moved[1];
}

/**
 * What a motion that puts the item off does to it, from the motion's own words or the words that
 * announce its result: "continued", "scheduled", "postponed". Null for every other motion.
 *
 * The item has to be what the verb acts on. "A motion to continue", with nothing after it, is a step
 * on the way and no more is known about it: it could be the discussion that is continued.
 */
export function putOffBy(leadText: string, announcementText: string): PutOff | null {
  const word = (verb: string): PutOff => (verb === "schedule" ? "scheduled" : verb === "reschedule" ? "rescheduled" : verb === "continue" ? "continued" : verb === "refer" ? "referred" : "postponed");
  const lead = leadText.toLowerCase();
  const moved = putsTheItemOff(lead);
  if (moved) return word(moved[1]);
  if (ON_THE_POSTPONEMENT.test(lead)) return "postponed";
  const numbered = putsNumberedItemsOff(lead);
  if (numbered !== null) return word(numbered);
  const announced = putsTheItemOff(announcementText.toLowerCase());
  if (announced) return word(announced[1]);
  // "11 ayes. Council Resolution 0562 has been postponed to May 18th": the result says what was voted on.
  return ANNOUNCED_AS_POSTPONED.test(announcementText) ? "postponed" : null;
}

export function motionKind(leadText: string, announcementText: string): MotionKind {
  const lead = leadText.toLowerCase();
  const announced = announcementText.toLowerCase();
  if (/\bha(s|ve) (not )?been amended\b/.test(announced)) return "amendment";
  if (/\bamendment\s+(number\s+|no\.?\s+)?\d+\s+to\b/.test(lead)) return "amendment";
  if (/\b(roll call|vote|voting) on (the |this |that |a )?([a-z]+ ){0,3}amendment\b/.test(lead) && !/\bas amended\b/.test(lead)) return "amendment";
  if (/\b(motion|move|moves|moved|moving) to amend\b/.test(lead) && !/\bamend the agenda\b/.test(lead)) return "amendment";

  if (/\bmay be introduced\b/.test(announced)) return "procedural";
  const procedural = [
    /\bout of order\b/,
    /\bsuspend(ed|ing|s)? (the )?rules\b/,
    /\brules( of procedure)? be suspended\b/,
    /\bsuspension of (the )?rules\b/,
    /\blate filing\b/,
    /\burgency (motion|finding|findings|statement|vote|item)\b/,
    /\burgencies\b/,
    /\bscheduling (motion|request)\b/,
    /\b(motion|move|moves|moved|moving) (to|for) ([a-z]+ ){0,4}(adjourn|recess|postpone|reconsider|table|continue|refer|extend)\b/,
    // "roll call on the postponement to Council Bill 26-1435"
    ON_THE_POSTPONEMENT,
    /\bcall(ing)? (for )?the (previous )?question\b/,
    /\bprevious question\b/,
    // "For item 5.21 to be withdrawn from the consent calendar", "a motion to remove item 7 from the agenda":
    // the motion takes an item off; it does not adopt it.
    /\bto (be )?(withdraw|withdrawn|remove|removed|pull|pulled|take|taken) ([a-z0-9.]+ ){0,4}(from|off) (the |this |our |tonight's |today's )?(consent )?(calendar|agenda)\b/,
    /\b(approve|adopt|amend|modify|reorder) the agenda\b/,
    PUTS_THE_ITEM_OFF,
    /\bmodifications? to the agenda\b/,
    /\b(enter|go|move|adjourn) into (closed|executive) session\b/,
    /\bexcus(e|ing) (the )?(absence|absences)\b/,
  ];
  if (procedural.some((pattern) => pattern.test(lead))) return "procedural";
  // The same with a word broken off and said again, and the same said when the result is announced:
  // "5 ayes … to schedule this item to the 12/16 agenda".
  if (putsTheItemOff(lead) !== null || putsTheItemOff(announced) !== null) return "procedural";
  // "…moved by …, seconded by …, to continue items 6.5 and 6.6 to the next meeting": the same of items named by number.
  if (putsNumberedItemsOff(lead) !== null) return "procedural";
  if (ANNOUNCED_AS_POSTPONED.test(announced)) return "procedural";
  if (isUrgencyFinding(leadText, announcementText)) return "procedural";
  // Opening a hearing is a step on the way; closing it together with adopting the item is the decision.
  if (/\bopen(ing)? (the|a|this) (public )?hearing\b/.test(lead) && !/\b(close|adopt|approve|pass)\b/.test(lead.slice(lead.search(/\bopen(ing)? (the|a|this) (public )?hearing\b/)))) {
    return "procedural";
  }
  return "passage";
}

/** Sounds a speaker makes while finding their place. They say nothing, so a list of numbers runs on through them. */
const HESITATIONS = new Set(["uh", "um", "er", "ah", "erm", "hmm"]);

/**
 * Words that take the number after them out of a motion when they stand in its sentence: "0335,
 * holding 0370", "skip 0370". Said in a sentence of their own they are an aside ("Hold on."), which is
 * why they are not among SAYS_NO.
 */
const TAKES_OUT = new Set([
  "skip", "skipping", "omit", "omitting", "less", "save", "barring", "pull", "pulling", "pulled", "hold", "holding", "held",
  "remove", "removing", "removed", "drop", "dropping", "leaving", "exclude", "strike", "striking", "postpone", "postponing",
  "postponed", "table", "tabling", "defer", "deferring", "withdraw", "withdrawing", "withdrawn",
]);

/** How many words may stand between two numbers of a list where the reader of the motion starts again or says something aside. */
const LIST_GAP = 12;

/** What a number may be said as, in a list: "the proclamation, 0643". Each as the agenda would write it. */
const KINDS_OF_ITEM = new Map([
  ["proclamation", "proclamation"],
  ["proclamations", "proclamation"],
  ["resolution", "resolution"],
  ["resolutions", "resolution"],
  ["bill", "bill"],
  ["bills", "bill"],
  ["ordinance", "ordinance"],
  ["ordinances", "ordinance"],
]);

/** Words that say no. A list is never read on past one of them: what follows may be what the motion leaves out. */
const SAYS_NO = new Set(["not", "no", "nor", "neither", "but", "except", "excepting", "excluding", "without", "minus", "separately", "apart"]);

/** The longest run of `places` that only goes up, as the positions kept. A list read from the agenda goes down the agenda. */
function inAgendaOrder(places: number[]): Set<number> {
  const best: number[] = places.map(() => 1);
  const back: number[] = places.map(() => -1);
  let last = -1;
  for (let i = 0; i < places.length; i++) {
    for (let j = 0; j < i; j++) {
      if (places[j] < places[i] && best[j] + 1 > best[i]) {
        best[i] = best[j] + 1;
        back[i] = j;
      }
    }
    if (last < 0 || best[i] > best[last]) last = i;
  }
  const kept = new Set<number>();
  for (let i = last; i >= 0; i = back[i]) kept.add(i);
  return kept;
}

/**
 * The file numbers read into a motion: "...in a block for the following items: all of Series 26, 1830,
 * 1785, ...".
 *
 * When the motion says where its list begins ("for the following items"), the list does not end at
 * the first word that is not a number. Somebody reading thirty numbers aloud breaks one off and says
 * it again ("26-1621, 26-6— 26-1584"), starts the list over ("26-1685, a series of 26-1685, 1686"),
 * and says something aside in a sentence of its own ("1741. See back of page. 1728"). The list goes
 * on past each of these, and the agenda checks what it then holds: a motion reads its items in the
 * agenda's order, so a number that steps out of that order was misheard, and is left out and said so
 * (`outOfOrder`). The rest stand.
 *
 * A list is started over, too, where its series is named again ("26-685, a series of 26-1685, 1686"),
 * whatever was made of the number before, and goes on where the series is said again before bare
 * numbers ("26-0263, the rest series of 26, 0264"). A number said again is listed once, in the place
 * where it goes down the agenda.
 *
 * It goes on, too, past words of the reader's own, up to a list's gap of them ("0402, getting stuck
 * here, 0403", "1729, and hallelujah 1730."), and past a number broken off with such words after it
 * ("0366, 18— oh, 25, 1861"). Four things are asked. None of the words says no (SAYS_NO) or takes a
 * number out (TAKES_OUT). The number before them ended its clause: a comma or a full stop after it,
 * or "and"; "0415 goes with 0395" carries on what is said of 0415. Nothing is said about the number
 * after them: it ends its sentence, or the next number follows; "then 0395 is for next week" is about
 * 0395. And the words hold the meeting from its opening roll call (`refs`), because the last check
 * needs all of it: a number after such words whose item the meeting names somewhere else is left
 * out and said so (`doubted`). An item the meeting takes out of a block is named where it is taken
 * out, by the chair's recap, by the member who postpones it, by its own roll call, and the words
 * before its number may be what does it here. The list goes on after it; what follows is judged by
 * itself.
 *
 * The list ends at words that say no, at words that say something about a number, and at more words
 * than a list's gap. What follows is not listed; that it is there is said (`cutShort`).
 *
 * The numbers are read as the speech model writes them: two or more run together ("14041407",
 * "0326047304740493049404950496") as the numbers, when each is on the agenda; a file number with its
 * dashes wherever they were put ("26-14-74", "2614-74"); a series said with its number in a list of
 * another series ("25, 1861" for 25-1861).
 *
 * `refused` holds the lines the list has a reason against: out of the agenda's order, in doubt, or
 * after a word that says no. linkRollCall ties numbers named one by one before the roll call beside
 * the list, and not those.
 *
 * When the motion does not say where its list begins, nothing marks the list off from numbers said
 * before it, so only an unbroken run of numbers is taken: the last run of four or more.
 */
function findBlockList(
  tok: Tokens,
  index: AgendaIndex,
  from: number,
  to: number,
  // Every place the meeting names an agenda line by number, when the words hold the meeting from its
  // opening roll call; null otherwise. It is asked of a number that follows a word inside the list.
  refs: Ref[] | null = null,
): {
  items: { lineId: string; at: number }[];
  from: number;
  to: number;
  unknown: string[];
  outOfOrder: string[];
  cutShort: { words: string; numbers: number; lineIds: string[] } | null;
  announced: boolean;
  /** Numbers left out because they follow words inside the list and the meeting names their items elsewhere too. */
  doubted: string[];
  /** Numbers left out because words straight after them carry on their own clause, and so say something about them. */
  saidAbout: string[];
  /** The lines the list has a reason against: out of the agenda's order, doubted, or after a word that says no. */
  refused: string[];
} | null {
  // `piece`: one or two digits standing alone inside the list. A speech model sometimes writes a file
  // number as two of them ("14, 14," for 1414), and sometimes leaves a stray one behind ("1380, 13, and 1370").
  // `saidAs`: the kind of document said straight before the number ("the proclamation, 0643"), if any.
  type Token = { at: number; digits: string; piece: boolean; saidAs?: string };
  type Run = { numbers: Token[]; prefix: string | null };
  // The motion says where its list begins: "...do pass in a block for the following items: Series 26, 1403, ...".
  // When it does, the list is what follows those words, and nothing before them.
  let cue = -1;
  for (let i = from; i + 1 < to; i++) if (tok.plain[i] === "following" && (tok.plain[i + 1] === "items" || tok.plain[i + 1] === "item")) cue = i + 2;
  // A whole file number as it may be written: bare ("1830"), in full ("26-1830"), or with its dashes
  // where the speech model put them ("2614-74", "26-14-74"). Three to six digits in all.
  const isWhole = (number: string) => /^\d{3,6}$/.test(number) || (/^\d+([-–]\d+){1,2}$/.test(number) && /^\d{4,6}$/.test(number.replace(/\D/g, "")));
  // A whole file number at `i`: its digits, or null.
  const whole = (i: number): string | null => {
    if (!isNumeric(tok.words[i].w)) return null;
    const number = cleanNumber(tok.words[i].w);
    return isWhole(number) ? number.replace(/\D/g, "") : null;
  };
  // Inside a list the motion announced, at a word that is not a number: where the list picks up again,
  // or -1 when it ends here.
  const resumesAt = (i: number): number => {
    // A number broken off, with the number said again after it: "26-6— 26-1584".
    if (/^\d/.test(tok.words[i].w) && tok.dash[i] && i + 1 < to && whole(i + 1) !== null) return i + 1;
    // A number broken off with words after it stands with those words: "0366, 18— oh, 25, 1861".
    const brokenOff = (k: number) => tok.dash[k] && /^\d/.test(tok.words[k].w);
    let j = i;
    while (j < to && j - i <= LIST_GAP && (!/\d/.test(tok.words[j].w) || brokenOff(j))) j++;
    if (j === i || j >= to || j - i > LIST_GAP) return -1;
    // Not past a word that says no: "0415, but not 0415 or 0395", "0415. Not those. 0395".
    for (let k = i; k < j; k++) if (SAYS_NO.has(tok.plain[k])) return -1;
    const small = (k: number) => k < to && isNumeric(tok.words[k].w) && /^\d{1,2}$/.test(cleanNumber(tok.words[k].w));
    // The series said again before bare numbers: "26-0263, the rest series of 26, 0264, 0265".
    if (small(j) && j + 1 < to && whole(j + 1) !== null && tok.plain.slice(i, j).includes("series")) {
      prefix = cleanNumber(tok.words[j].w);
      return j + 1;
    }
    // A series said with its number, after words: "18— oh, 25, 1861". The loop reads the two.
    if (small(j) && j + 1 < to && whole(j + 1) !== null && index.fullDigits.has(cleanNumber(tok.words[j].w) + (whole(j + 1) ?? "")) && !tok.plain.slice(i, j).some((word) => TAKES_OUT.has(word))) return j;
    const next = whole(j);
    if (next === null) return -1;
    // The list started over from a number already read: "26-1685, a series of 26-1685, 1686".
    if (run.some((token) => !token.piece && (token.digits.endsWith(next) || next.endsWith(token.digits)))) return j;
    // Or started over by naming its series again, whatever was made of the number read before that:
    // "26-685, a series of 26-1685, 1686".
    for (let k = i; k < j; k++) if (tok.plain[k] === "series") return j;
    // Something said aside, in a sentence of its own with no number in it: "1741. See back of page. 1728".
    let before = i - 1;
    while (before >= 0 && HESITATIONS.has(tok.plain[before])) before--;
    if (before >= 0 && tok.end[before] && tok.end[j - 1]) return j;
    // Words of the reader's own, and a number straight after them with nothing said about it: the
    // number ends its sentence, or another number follows ("and hallelujah 1730.", "getting stuck
    // here, 0403, 0404"). It is one of the list when nothing else in the meeting names its item.
    if (elsewhere !== null && !tok.plain.slice(i, j).some((word) => TAKES_OUT.has(word))) {
      let after = j + 1;
      while (after < to && !tok.end[after - 1] && (tok.plain[after] === "and" || tok.plain[after] === "or")) after++;
      const nothingSaid = tok.end[j] || (after < to && !tok.end[after - 1] && /^\d/.test(tok.words[after].w));
      const lines = onAgenda(next);
      // The number before the words ended its clause: a comma or a full stop after it, or "and".
      let before = i - 1;
      while (before >= 0 && (tok.plain[before] === "and" || tok.plain[before] === "or" || HESITATIONS.has(tok.plain[before]))) before--;
      const clauseEnded = before < i - 1 || (before >= 0 && (tok.comma[before] || tok.end[before]));
      if (!nothingSaid || !clauseEnded || lines === undefined || lines.length !== 1) return -1;
      if (!elsewhere.has(lines[0])) return j;
      // The meeting names this item elsewhere too, so these words may be what takes it out of the
      // motion. It is left out and said so; what the list reads after it is judged by itself.
      const doubt = (lineId: string) => {
        const file = index.byId.get(lineId)?.fileNumber ?? lineId;
        if (!doubted.includes(file)) doubted.push(file);
        refused.add(lineId);
      };
      doubt(lines[0]);
      // The words may cover more than one number: "setting aside 0395 and 0396, 0335". The numbers
      // said straight after the one in doubt are in doubt with it for as long as the meeting names
      // their items elsewhere too. The first that nothing else names is the list again.
      let resume = j + 1;
      for (;;) {
        let n = resume;
        while (n < to && (tok.plain[n] === "and" || tok.plain[n] === "or")) n++;
        const digits = n < to ? whole(n) : null;
        const more = digits === null ? undefined : onAgenda(digits);
        if (!more || more.length !== 1 || !elsewhere.has(more[0])) break;
        doubt(more[0]);
        resume = n + 1;
      }
      return resume;
    }
    return -1;
  };
  const runs: Run[] = [];
  let run: Token[] = [];
  let prefix: string | null = null;
  let stoppedAt = -1;
  const doubted: string[] = [];
  const saidAbout: string[] = [];
  const refused = new Set<string>();
  // The agenda lines a number names, as far as the list has told how its numbers are written.
  const onAgenda = (digits: string): string[] | undefined => {
    const full = index.fullDigits.get(digits) ?? (prefix !== null ? index.fullDigits.get(prefix + digits) : undefined);
    if (full) return full;
    const bySuffix = index.suffix.get(digits);
    return bySuffix && bySuffix.length === 1 ? bySuffix : undefined;
  };
  // The kind of document said just before the number at `i`, in its own words: "And the proclamation, 0643."
  const kindBefore = (i: number): string | undefined => {
    for (let k = i - 1; k >= Math.max(0, i - 2); k--) {
      if (tok.end[k]) return undefined;
      const kind = KINDS_OF_ITEM.get(tok.plain[k]);
      if (kind) return kind;
    }
    return undefined;
  };
  // The items the meeting names by number outside this motion.
  const elsewhere: Set<string> | null = refs === null || cue < 0 ? null : new Set(refs.filter((ref) => ref.at < cue - 2 || ref.at >= to).flatMap((ref) => ref.lineIds));
  const close = () => {
    if (run.some((token) => !token.piece)) runs.push({ numbers: run, prefix });
    run = [];
    prefix = null;
  };
  for (let i = Math.max(from, cue); i < to; i++) {
    const raw = tok.words[i].w;
    if (isNumeric(raw)) {
      const number = cleanNumber(raw);
      // A bare number ("1830") or a whole file number ("26-1830", "26-18-30").
      if (isWhole(number)) {
        if (run.length === 0 && i >= 2) {
          // "Series 26, 1830, ..." and "all 26 series: 1585, ...".
          const one = cleanNumber(tok.words[i - 1].w);
          const two = cleanNumber(tok.words[i - 2].w);
          if (/^\d{1,2}$/.test(one) && tok.plain[i - 2] === "series") prefix = one;
          else if (tok.plain[i - 1] === "series" && /^\d{1,2}$/.test(two)) prefix = two;
        }
        run.push({ at: i, digits: number.replace(/\D/g, ""), piece: false, saidAs: kindBefore(i) });
        continue;
      }
      // A piece of a number, once the list has begun. It does not end the list.
      if (run.length > 0 && /^\d{1,2}$/.test(number)) {
        run.push({ at: i, digits: number, piece: true });
        continue;
      }
      // Two numbers run together, once the list has begun: "14041407", "261404261407". Read as the
      // two when each half is a number on the agenda.
      if (run.length > 0 && /^\d+$/.test(number) && (number.length === 8 || number.length === 12)) {
        const halves = [number.slice(0, number.length / 2), number.slice(number.length / 2)];
        if (halves.every((half) => onAgenda(half) !== undefined)) {
          for (const half of halves) run.push({ at: i, digits: half, piece: false });
          continue;
        }
      }
      // Or more than two: "0326047304740493049404950496". Cut into numbers of four digits, or of six,
      // and read when every one of them is on the agenda.
      if (run.length > 0 && /^\d+$/.test(number) && number.length >= 12) {
        const cut = (size: number) => (number.length % size === 0 ? (number.match(new RegExp(`\\d{${size}}`, "g")) ?? []) : []);
        const parts = [cut(4), cut(6)].find((numbers) => numbers.length > 2 && numbers.every((one) => onAgenda(one) !== undefined));
        if (parts) {
          for (const one of parts) run.push({ at: i, digits: one, piece: false });
          continue;
        }
      }
    }
    if (run.length > 0 && (tok.plain[i] === "and" || tok.plain[i] === "or")) continue;
    // A hesitation in the middle of the list does not end it: "...1606, 1575, uh, 1583, 1334...".
    if (run.length > 0 && HESITATIONS.has(tok.plain[i])) continue;
    // In a list the motion announced, a number with words straight after it that carry on its own
    // clause, with no comma and no full stop between ("0335 is held for now", "0396. 0335 has a
    // hearing next week."): something is said about it, and what is not for this code to read. It is
    // in doubt, and is not listed.
    if (cue >= 0 && run.length > 0) {
      const last = run[run.length - 1];
      if (!last.piece && last.at === i - 1 && !tok.comma[i - 1] && !tok.end[i - 1] && !tok.dash[i - 1]) {
        const lines = onAgenda(last.digits);
        run.pop();
        if (lines && lines.length === 1) {
          const file = index.byId.get(lines[0])?.fileNumber ?? lines[0];
          if (!saidAbout.includes(file)) saidAbout.push(file);
          refused.add(lines[0]);
        }
      }
    }
    // In a list the motion announced: a number broken off, the list started over, or something said aside.
    if (cue >= 0 && run.length > 0) {
      const next = resumesAt(i);
      if (next > i) {
        i = next - 1;
        continue;
      }
      // Where the announced list ended, for saying so if numbers go on after it.
      if (runs.length === 0 && stoppedAt < 0) stoppedAt = i;
    }
    close();
  }
  close();
  if (runs.length === 0) return null;
  // Which run is the list: the first after the motion's own words for it, or, when the motion does not
  // say where its list begins, the last run of four or more.
  let chosenAt = -1;
  if (cue >= 0) chosenAt = 0;
  else for (let r = 0; r < runs.length; r++) if (runs[r].numbers.filter((token) => !token.piece).length >= 4) chosenAt = r;
  if (chosenAt < 0) return null;
  const listPrefix = runs[chosenAt].prefix;
  const linesFor = (digits: string): string[] | undefined => {
    let lines = index.fullDigits.get(digits);
    if (!lines && listPrefix !== null) lines = index.fullDigits.get(listPrefix + digits);
    if (!lines) {
      const bySuffix = index.suffix.get(digits);
      if (bySuffix && bySuffix.length === 1) lines = bySuffix;
    }
    return lines;
  };
  const placeOf = (lineId: string) => index.lines.findIndex((candidate) => candidate.id === lineId);
  const items: { lineId: string; at: number; saidAs?: string }[] = [];
  const unknown: string[] = [];
  let wholeNumbers = 0;
  let saidAgain = 0;
  let lastPlace = -1;
  let lastAt = runs[chosenAt].numbers[0].at;
  const readRun = (numbers: Token[]) => {
    for (let n = 0; n < numbers.length; n++) {
      const number = numbers[n];
      if (number.piece) {
        // Two pieces in a row make one number when that number is on the agenda, is not in the list yet,
        // and falls where the list has got to: after the number read before it and before the next whole
        // number, in the agenda's order. A motion reads its items in that order. A piece that makes
        // nothing is left out and said so; the numbers around it are still the motion's.
        const next = n + 1 < numbers.length ? numbers[n + 1] : null;
        // A series said with its number, in a list of another series: "25, 1861" for 25-1861. Only when
        // the number is not on the agenda as the list's own series would make it.
        const other = next !== null && !next.piece && next.at - number.at === 1 && /^\d{3,4}$/.test(next.digits) && linesFor(next.digits) === undefined ? index.fullDigits.get(number.digits + next.digits) : undefined;
        if (other && other.length === 1) {
          wholeNumbers++;
          if (items.some((item) => item.lineId === other[0])) saidAgain++;
          items.push({ lineId: other[0], at: number.at });
          lastPlace = placeOf(other[0]);
          n++;
          lastAt = numbers[n].at;
          continue;
        }
        // The same, when the number is on the agenda by itself and its file number begins with what
        // was said before it: the series, and nothing to report as a piece that made no number.
        const own = next !== null && !next.piece && next.at - number.at === 1 ? linesFor(next.digits) : undefined;
        if (own && own.length === 1 && next !== null && (index.byId.get(own[0])?.fileNumber ?? "").replace(/\D/g, "") === number.digits + next.digits) {
          lastAt = number.at;
          continue;
        }
        const joined = next !== null && next.piece && next.at - number.at <= 2 ? linesFor(number.digits + next.digits) : undefined;
        const following = numbers.slice(n + 2).find((token) => !token.piece);
        const followingLines = following ? linesFor(following.digits) : undefined;
        const nextPlace = followingLines ? placeOf(followingLines[0]) : Infinity;
        if (joined && joined.length === 1 && !items.some((item) => item.lineId === joined[0]) && lastPlace >= 0 && placeOf(joined[0]) > lastPlace && placeOf(joined[0]) < nextPlace) {
          items.push({ lineId: joined[0], at: number.at });
          lastPlace = placeOf(joined[0]);
          n++;
        } else if (!unknown.includes(number.digits)) {
          unknown.push(number.digits);
        }
        lastAt = numbers[n].at;
        continue;
      }
      wholeNumbers++;
      lastAt = number.at;
      const lines = linesFor(number.digits);
      if (!lines) {
        if (!unknown.includes(number.digits)) unknown.push(number.digits);
        continue;
      }
      // In a list the motion announces, a number said again is kept in both places until the agenda's
      // order has chosen between them (below): the list may have started over after it was misheard.
      if (items.some((item) => item.lineId === lines[0])) saidAgain++;
      for (const lineId of lines) if (cue >= 0 || !items.some((item) => item.lineId === lineId)) items.push({ lineId, at: number.at, saidAs: number.saidAs });
      lastPlace = placeOf(lines[0]);
    }
  };
  readRun(runs[chosenAt].numbers);
  // The agenda checks a list read past other words: what it names goes down the agenda. The run kept
  // only goes up, so a number said twice is listed once, where it falls in that order.
  const outOfOrder: string[] = [];
  if (cue >= 0) {
    // A number said with what it is, where the agenda agrees ("And the proclamation, 0643", and
    // 26-0643 is a proclamation), was not misheard: it is from another part of the agenda, read out
    // of its turn. It is listed, and the agenda's order is asked of the rest.
    const namedRight = (item: { lineId: string; saidAs?: string }) => {
      const agendaLine = index.byId.get(item.lineId);
      return item.saidAs !== undefined && agendaLine !== undefined && new RegExp(`\\b${item.saidAs}\\b`, "i").test(`${agendaLine.matterType ?? ""} ${agendaLine.title}`);
    };
    const ordered = items.map((item, i) => (namedRight(item) ? -1 : i)).filter((i) => i >= 0);
    const keptOfOrdered = inAgendaOrder(ordered.map((i) => placeOf(items[i].lineId)));
    const kept = new Set<number>(items.map((item, i) => (namedRight(item) ? i : -1)).filter((i) => i >= 0));
    ordered.forEach((i, position) => keptOfOrdered.has(position) && kept.add(i));
    const listed = new Set(items.filter((_, i) => kept.has(i)).map((item) => item.lineId));
    for (let i = items.length - 1; i >= 0; i--) {
      if (kept.has(i)) continue;
      const file = index.byId.get(items[i].lineId)?.fileNumber ?? items[i].lineId;
      if (!listed.has(items[i].lineId) && !outOfOrder.includes(file)) {
        outOfOrder.unshift(file);
        refused.add(items[i].lineId);
      }
      items.splice(i, 1);
    }
  }
  // (Numbers said again count once here, as they do in the list.)
  if (items.length < 3 || items.length < (wholeNumbers - saidAgain) * 0.6) return null;
  // Numbers that go down the agenda from where the list stopped, after words this code does not read
  // past ("and hallelujah 1730", "but not 0395"). They are not listed: the words may take them out.
  // That they are there is said, so that a list cut short does not pass in silence.
  let cutShort: { words: string; numbers: number; lineIds: string[] } | null = null;
  if (cue >= 0 && stoppedAt >= 0) {
    let numbers = 0;
    let place = lastPlace;
    const after: string[] = [];
    for (let i = stoppedAt; i < to; i++) {
      const digits = whole(i);
      const lines = digits === null ? undefined : linesFor(digits);
      if (!lines || placeOf(lines[0]) <= place || items.some((item) => item.lineId === lines[0])) continue;
      numbers++;
      after.push(lines[0]);
      place = placeOf(lines[0]);
    }
    // The words it stopped at, as far as the next number.
    let until = stoppedAt;
    while (until < to && until - stoppedAt < 4 && !/\d/.test(tok.words[until].w)) until++;
    if (numbers > 0) cutShort = { words: textOf(tok.words, stoppedAt, Math.max(until, stoppedAt + 1)), numbers, lineIds: after };
    // From a word that says no, or takes a number out, the numbers that follow are refused for a reason.
    let saidNo = false;
    for (let i = stoppedAt; i < to; i++) {
      if (SAYS_NO.has(tok.plain[i]) || TAKES_OUT.has(tok.plain[i])) saidNo = true;
      const digits = saidNo ? whole(i) : null;
      const lines = digits === null ? undefined : linesFor(digits);
      if (lines) for (const lineId of lines) if (!items.some((item) => item.lineId === lineId)) refused.add(lineId);
    }
  }
  // A number in doubt is not listed, wherever else the list may have read it.
  for (let i = items.length - 1; i >= 0; i--) if ((doubted.length > 0 || saidAbout.length > 0) && refused.has(items[i].lineId)) items.splice(i, 1);
  return { items, from: runs[chosenAt].numbers[0].at, to: lastAt + 1, unknown, outOfOrder, cutShort, announced: cue >= 0, doubted, saidAbout, refused: [...refused] };
}

/**
 * The items of the part of the agenda a block motion covers that its list, as it could be read, does
 * not name, and that nothing else in the meeting names either.
 *
 * A block vote passes a part of the agenda in one roll call, less what the meeting took out of it:
 * every item taken out is named, by the chair who recaps what was called out, by the member who
 * postpones it, by the roll call it gets of its own. So an item of that part which nothing in the
 * whole meeting names by number, outside the motion itself, was very likely passed in the block: its
 * number was lost in the reading or the writing down ("1779, 1784" where the agenda has 1771 between
 * them), or stands after words the list was not read past ("and hallelujah 1730").
 *
 * Very likely is not heard. Nobody was heard to read these numbers into the motion, and the reader
 * states only what the words say, so NO DECISION IS STATED ON THEM. They are named in a note on the
 * roll call, which tells a person where to listen. (On 2026-12-28 they were stated as part of the
 * block for a quarter of an hour, in the pull request that made this change; that was taken out
 * before it was merged. eval/README.md has the figures.)
 *
 * A part of the agenda is what stands under one of its main headings: the headings written in
 * capitals where the agenda has such, otherwise every heading.
 *
 * Nothing is noted when: the words do not hold the meeting from its opening roll call, since an item
 * may have been taken out before they begin; the motion has a word that says no after its list ("but
 * not 0395"); the list holds fewer than three of a part's items, or less than three quarters of what
 * the part has left once the items named elsewhere are set aside. An item named by number anywhere
 * else in the meeting, whatever is said of it there, is never one of these.
 *
 * A part of which the list read nothing at all is noted too, when the motion names it in its own
 * words: "I move that resolutions be adopted and bills on final consideration be placed upon final
 * consideration and do pass in a block for the following items", then the resolutions, "0674, 0675,
 * Oh my gosh, that's it", and none of the bills (Denver 12718). The words of the part's heading have
 * to stand in the sentence that announces the list, and nothing else in the meeting may name any
 * item of the part.
 */
function unnamedInThePart(tok: Tokens, index: AgendaIndex, refs: Ref[], listed: string[], listFrom: number, listTo: number, motionTo: number): string[] {
  for (let i = listTo; i < motionTo; i++) if (SAYS_NO.has(tok.plain[i])) return [];
  const capitals = (candidate: AgendaLine) => !candidate.fileNumber && /[A-Z]{3}/.test(candidate.title) && !/[a-z]/.test(candidate.title);
  const hasCapitals = index.lines.some(capitals);
  const opensPart = (candidate: AgendaLine) => (hasCapitals ? capitals(candidate) : !candidate.fileNumber);
  // Named by number anywhere in the meeting outside this motion.
  const named = new Set<string>();
  for (const ref of refs) if (ref.at < listFrom || ref.at >= motionTo) for (const lineId of ref.lineIds) named.add(lineId);
  const inList = new Set(listed);
  // The motion's own words, up to where it announces its list: "I move that resolutions be adopted and
  // bills on final consideration be placed upon final consideration and do pass in a block for the
  // following items."
  let cue = -1;
  for (let i = Math.max(0, listFrom - 40); i + 1 <= listFrom; i++) if (tok.plain[i] === "following" && (tok.plain[i + 1] === "items" || tok.plain[i + 1] === "item")) cue = i;
  const motionWords = new Set(cue < 0 ? [] : tok.plain.slice(tok.sentStart[cue], cue));
  const small = new Set(["for", "of", "the", "and", "on", "to", "a", "an"]);
  const motionNames = (heading: AgendaLine | null) => {
    if (heading === null) return false;
    const headingWords = heading.title.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 0 && !small.has(word));
    return headingWords.length >= 2 && headingWords.every((word) => motionWords.has(word));
  };
  const rest: string[] = [];
  let part: AgendaLine[] = [];
  let heading: AgendaLine | null = null;
  const closePart = () => {
    const held = part.filter((candidate) => inList.has(candidate.id));
    const left = part.filter((candidate) => !inList.has(candidate.id) && !named.has(candidate.id));
    if (held.length >= 3 && left.length > 0 && held.length >= 3 * left.length) for (const candidate of left) rest.push(candidate.id);
    // A part the motion names in its own words, of which the list read nothing ("0674, 0675, Oh my
    // gosh, that's it", and the bills on final consideration were not read; Denver 12718).
    else if (held.length === 0 && left.length > 0 && left.length === part.length && motionNames(heading)) for (const candidate of left) rest.push(candidate.id);
    part = [];
  };
  for (const candidate of index.lines) {
    if (opensPart(candidate)) {
      closePart();
      heading = candidate;
    } else if (candidate.fileNumber) part.push(candidate);
  }
  closePart();
  return rest;
}

/** Items the motion leaves out: "approve the consent calendar except item 6.12". Returns the lines and where they are named. */
function leftOut(tok: Tokens, index: AgendaIndex, from: number, to: number): { lineIds: string[]; spans: Span[] } {
  const lineIds: string[] = [];
  const spans: Span[] = [];
  for (let i = from; i < to; i++) {
    const word = tok.plain[i];
    const marks = word === "except" || word === "excepting" || word === "excluding" || word === "minus" || word === "without" || (word === "exception" && i + 1 < to && tok.plain[i + 1] === "of");
    if (!marks) continue;
    let at = i + 1;
    while (at < to && ["of", "for", "the"].includes(tok.plain[at])) at++;
    const list = readItemList(tok, at, to);
    if (list.refs.length === 0) continue;
    spans.push(spanOf(tok.words, i, list.to));
    for (const ref of list.refs) {
      for (const lineId of index.numbered.get(ref) ?? []) lineIds.push(lineId);
      const digits = ref.replace(/\D/g, "");
      for (const lineId of index.fullDigits.get(digits) ?? index.suffix.get(digits) ?? []) lineIds.push(lineId);
    }
  }
  return { lineIds, spans };
}

/** A sentence that announces a count and nothing else: "8 ayes.", "Uh, 6 ayes, 6 nays." */
function isCountSentence(tok: Tokens, at: number): boolean {
  const end = sentenceEnd(tok, at);
  if (end - at > 8) return false;
  let counts = 0;
  let i = at;
  while (i < end) {
    const count = countAt(tok, i, end);
    if (count) {
      counts++;
      i += count.length;
    } else if (HESITATIONS.has(tok.plain[i]) || tok.plain[i] === "and") {
      i++;
    } else {
      return false;
    }
  }
  return counts > 0;
}

const MOTION_OUTCOMES = new Set(["passes", "passed", "carries", "carried", "fails", "failed"]);

/**
 * Whether the sentence starting at `at` closes a vote the way a clerk does: a count and nothing else
 * ("8 ayes."), or "Motion passes with a vote of 6 ayes, 1 excused". A count in the middle of somebody's
 * remarks ("it left committee with 3 ayes") is neither.
 */
function closesVote(tok: Tokens, at: number): boolean {
  if (isCountSentence(tok, at)) return true;
  const end = sentenceEnd(tok, at);
  let i = at;
  while (i < end && (tok.plain[i] === "the" || tok.plain[i] === "and" || HESITATIONS.has(tok.plain[i]))) i++;
  if (i + 1 >= end || tok.plain[i] !== "motion" || !MOTION_OUTCOMES.has(tok.plain[i + 1])) return false;
  for (let k = i + 2; k < end; k++) if (countAt(tok, k, end)) return true;
  return false;
}

/** Position just past the last sentence between `from` and `to` that closes a vote, or `from` when there is none. */
function lastVoteClose(tok: Tokens, from: number, to: number): number {
  let closed = from;
  for (let i = from; i < to; i++) {
    if (startsSentence(tok, i) && closesVote(tok, i)) closed = Math.min(sentenceEnd(tok, i), to);
  }
  return closed;
}

/** "Withdraw" and "pull" as something a member does, and as something that has been done. */
const TAKES_BACK = new Set(["withdraw", "withdraws", "withdrew", "withdrawing", "pull", "pulls", "pulled", "pulling"]);
const TAKEN_BACK = new Set(["withdrawn", "pulled"]);
const WHOSE = new Set(["this", "that", "the", "my", "our", "your", "his", "her", "their"]);
const ITEM_WORDS = new Set(["amendment", "motion", "item", "bill", "resolution", "ordinance", "proclamation"]);

/** How many words at `at` name the item on the floor: "this amendment", "the motion", "that one" (2), or none (0). */
function itemNamedAt(tok: Tokens, at: number, to: number): number {
  if (at + 1 >= to) return 0;
  if (WHOSE.has(tok.plain[at]) && ITEM_WORDS.has(tok.plain[at + 1])) return 2;
  if ((tok.plain[at] === "this" || tok.plain[at] === "that") && tok.plain[at + 1] === "one") return 2;
  return 0;
}

/**
 * Where, between `from` and `to`, the item on the floor is taken back: "I'd like to withdraw this
 * amendment", "I withdraw the motion", "we'll end up pulling this, correct?", "She can just pull it.",
 * "We have that one pulled." Null when nobody does. The thing taken back has to be the item: money
 * withdrawn from a fund ("withdraw $26,660", "pull it from an SRF") is not it, nor is a lawsuit.
 */
function withdrawnAt(tok: Tokens, from: number, to: number): number | null {
  for (let i = from; i < to; i++) {
    const word = tok.plain[i];
    if (TAKES_BACK.has(word) && i + 1 < to) {
      if (itemNamedAt(tok, i + 1, to) > 0) return i;
      // "pull it.", "pulling this, correct?", "pulling this as well": a bare "it" or "this" only where the clause ends on it.
      const next = tok.plain[i + 1];
      if ((next === "it" || next === "this" || next === "that") && (tok.end[i + 1] || tok.comma[i + 1] || tok.dash[i + 1] || (i + 3 < to && tok.plain[i + 2] === "as" && tok.plain[i + 3] === "well"))) return i;
    }
    if (TAKEN_BACK.has(word)) {
      // "that one pulled", "the amendment has been withdrawn", "it was withdrawn"
      for (let k = Math.max(from, i - 5); k < i; k++) {
        const length = itemNamedAt(tok, k, i);
        if (length > 0 && i - (k + length) <= 3) return i;
      }
      if (i >= from + 2 && tok.plain[i - 2] === "it" && ["is", "was"].includes(tok.plain[i - 1])) return i;
      if (i >= from + 3 && tok.plain[i - 3] === "it" && tok.plain[i - 2] === "has" && tok.plain[i - 1] === "been") return i;
    }
  }
  return null;
}

/** What a title or a motion says of an amendment: its number, and the names in front of the word. */
type AmendmentName = { number: number | null; sponsors: string[] };

/**
 * "Gonzales-Gutierrez, Lewis, and Alvidrez Amendment #2 to the Mayor's Proposed 2027 Budget" -> number
 * 2 and the three names. Null when the title does not begin that way: names (or nothing), then
 * "Amendment" and a number. "A bill ... approving Amendment 3 to a contract" is not such a title.
 */
export function amendmentOfTitle(title: string): AmendmentName | null {
  const match = /^((?:[A-ZÀ-Ý][\p{L}'’-]*,?\s+(?:and\s+)?)*)Amendment\s+(?:#\s*|No\.?\s*|Number\s+)?(\d{1,3})\b/u.exec(title.trim());
  if (!match) return null;
  const sponsors = match[1]
    .split(/[^\p{L}'’]+/u)
    .map((word) => plain(word.replace(/['’]s$/i, "")))
    .filter((word) => word.length > 1 && word !== "and");
  return { number: Number(match[2]), sponsors };
}

/** Words of a motion that stand before a member's name and are not part of it. */
function isOfficeWord(word: string): boolean {
  return isTitle(word) || word === "and" || word === "the";
}

/**
 * The amendment a roll call's own words name: "roll call on Council Member Watson and Alvidrez's
 * Amendment Number 1 to the mayor's proposed 2027 budget" -> number 1, Watson and Alvidrez. Null when
 * the words name no numbered amendment. The names are the capitalised words between "on" and
 * "amendment"; when there is no "on" within twelve words, no names are taken.
 */
function amendmentSaid(tok: Tokens, from: number, to: number): AmendmentName | null {
  for (let i = to - 1; i >= from; i--) {
    if (tok.plain[i] !== "amendment") continue;
    let k = i + 1;
    if (k < to && (tok.plain[k] === "number" || tok.plain[k] === "no")) k++;
    const number = k < to ? smallNumber(tok.plain[k]) : null;
    if (number === null) continue;
    const sponsors: string[] = [];
    let reachedOn = false;
    for (let j = i - 1; j >= Math.max(from, i - 12); j--) {
      const word = tok.plain[j];
      if (word === "on") {
        reachedOn = true;
        break;
      }
      if (word.length === 0 || isOfficeWord(word)) continue;
      // Anything that is not a capitalised word ends the names.
      if (!tok.cap[j]) break;
      const possessive = /['’]s[.,;:?!]*$/i.test(tok.words[j].w);
      sponsors.unshift(possessive ? word.replace(/s$/, "") : word);
    }
    return { number, sponsors: reachedOn ? sponsors : [] };
  }
  return null;
}

/** Whether what the motion says of an amendment fits what a line's title says: the same number, the same names. */
function sameAmendment(said: AmendmentName, title: AmendmentName): boolean {
  if (said.number !== null && title.number !== null && said.number !== title.number) return false;
  if (said.sponsors.length === 0 || title.sponsors.length === 0) return true;
  const near = (name: string, list: string[]) => list.some((other) => similarity(name, other) >= STRONG);
  return said.sponsors.every((name) => near(name, title.sponsors)) && title.sponsors.every((name) => near(name, said.sponsors));
}

/** Words that may stand between "roll call on" and the title of what is voted on. */
const BEFORE_A_TITLE = new Set(["the", "a", "motion", "to", "adopt", "approve", "pass", "on"]);

/** A title as it is spoken: a possessive is one word ("Mayor's" is "mayors", not "mayor" and "s"). */
function spokenTitle(index: AgendaIndex, lineId: string): string[] {
  const out: string[] = [];
  for (const word of index.titleWords.get(lineId) ?? []) {
    if (word === "s" && out.length > 0) out[out.length - 1] += "s";
    else out.push(word);
  }
  return out;
}

/**
 * The lines whose whole title stands at `from`, after words like "the motion to adopt". Only titles of
 * three to twelve words: a shorter one is a common word, and nobody says a longer one in full.
 */
function titledAt(tok: Tokens, index: AgendaIndex, from: number, to: number): string[] {
  let at = from;
  while (at < to && BEFORE_A_TITLE.has(tok.plain[at])) at++;
  const found: string[] = [];
  for (const candidate of index.lines) {
    if (!candidate.fileNumber) continue;
    const title = spokenTitle(index, candidate.id);
    if (title.length < 3 || title.length > 12 || at + title.length > to) continue;
    let k = 0;
    while (k < title.length && tok.plain[at + k] === title[k]) k++;
    if (k === title.length) found.push(candidate.id);
  }
  return found;
}

/** Words that may stand between two numbers named together: "Council Bills 1844 and 1845", "26-1348 through 26-1357". */
const NAMED_TOGETHER = new Set(["and", "or", "through", "thru", "council", "series", "also", "plus", ...DOC_WORDS]);

/**
 * Whether the words "roll call on ..." before a roll call name items in more than one place: two of
 * the numbers after "roll call on" have a word between them that does not just join them.
 */
function namedInTwoPlaces(tok: Tokens, refs: Ref[], from: number, to: number): boolean {
  let on = -1;
  for (let i = from; i + 2 < to; i++) if (tok.plain[i] === "roll" && tok.plain[i + 1] === "call" && tok.plain[i + 2] === "on") on = i + 3;
  if (on < 0) return false;
  const named = refs.filter((ref) => ref.at >= on);
  for (let k = 0; k + 1 < named.length; k++) {
    for (let i = named[k].to; i < named[k + 1].at; i++) if (!NAMED_TOGETHER.has(tok.plain[i]) && !/^\d/.test(tok.words[i].w)) return true;
  }
  return false;
}

/** Whether the words before a roll call say what it is on: "roll call on ...", "vote on ...", with something after the "on". */
function saysWhatItIsOn(tok: Tokens, from: number, to: number): boolean {
  for (let i = from + 1; i + 1 < to; i++) {
    if (tok.plain[i] !== "on" || tok.end[i]) continue;
    const before = tok.plain[i - 1];
    if (before === "call" || before === "vote" || before === "voting" || before === "roll") return true;
  }
  return false;
}

/**
 * The lines whose whole title is said between `from` and `to` with its words close together, in any
 * order: every word of the title inside a stretch two words longer than the title. Only titles of
 * three to eight words. "The mayor's proposed budget for 2027" says "Mayor's Proposed 2027 Budget".
 */
function titlesSaidIn(tok: Tokens, index: AgendaIndex, from: number, to: number): string[] {
  const found: string[] = [];
  for (const candidate of index.lines) {
    if (!candidate.fileNumber) continue;
    const title = spokenTitle(index, candidate.id);
    if (title.length < 3 || title.length > 8) continue;
    const span = title.length + 2;
    for (let at = from; at + title.length <= to; at++) {
      const stretch = tok.plain.slice(at, Math.min(to, at + span));
      if (title.every((word) => stretch.includes(word))) {
        found.push(candidate.id);
        break;
      }
    }
  }
  return found;
}

/** The digit groups of a file number: "26-1348" -> ["26", "1348"]. */
function numberGroups(fileNumber: string | null | undefined): string[] {
  return (fileNumber ?? "").match(/\d+/g) ?? [];
}

/**
 * The agenda lines numbered between two file numbers that are joined by "through": "Council Resolution
 * 261348 through 261357" names 26-1349 to 26-1356 as well. Both ends have to be whole file numbers of
 * one line each, in the same series, the second higher than the first, with nothing but "through"
 * between them. Only lines that are on the agenda are returned.
 */
function linesThrough(tok: Tokens, index: AgendaIndex, first: Ref, second: Ref): string[] {
  if (first.kind !== "file" || second.kind !== "file" || first.lineIds.length !== 1 || second.lineIds.length !== 1) return [];
  if (second.at - first.to !== 1 || (tok.plain[first.to] !== "through" && tok.plain[first.to] !== "thru")) return [];
  const from = numberGroups(index.byId.get(first.lineIds[0])?.fileNumber);
  const to = numberGroups(index.byId.get(second.lineIds[0])?.fileNumber);
  if (from.length < 2 || from.length !== to.length || from.slice(0, -1).join("-") !== to.slice(0, -1).join("-")) return [];
  const low = Number(from[from.length - 1]);
  const high = Number(to[to.length - 1]);
  if (!(high > low) || high - low > 60) return [];
  const between: string[] = [];
  for (const candidate of index.lines) {
    const groups = numberGroups(candidate.fileNumber);
    if (groups.length !== from.length || groups.slice(0, -1).join("-") !== from.slice(0, -1).join("-")) continue;
    const number = Number(groups[groups.length - 1]);
    if (number > low && number < high) between.push(candidate.id);
  }
  return between;
}

/**
 * The agenda itself says which bills a committee's report presents: they are listed with it under one
 * heading. When the report's own number is not caught ("presents the 1255, report of the Committee on
 * Finance and Law", "presents 1209, Report of the Committee…"), the batch still begins where that
 * committee's bills begin: what was read before them belongs to other parts of the agenda (bills
 * presented and referred, communications received and filed) and is not voted on here.
 *
 * `run` is the list read out before a roll call, in order. The committee is the one whose bill was
 * read last with its title; a number with no title after it may be a slip, so then two of the last
 * three bills have to agree. Walking back from the roll call, the batch ends where two bills in a row
 * belong elsewhere; one stray bill inside the committee's own reading is left as it is. Returns the
 * run from the committee's first bill on, or the run unchanged when the agenda has no such group for
 * these bills or the committee's own report was heard and already starts the run.
 */
function fromItsCommittee(index: AgendaIndex, run: Heading[]): Heading[] {
  if (run.length < 2) return run;
  const within = (heading: Heading, section: Set<string>) => heading.lineIds.length > 0 && heading.lineIds.every((lineId) => section.has(lineId));
  const sectionOf = (heading: Heading) => (heading.lineIds.length > 0 ? committeeSection(index, heading.lineIds[0]) : null);
  // The bill read last with its title. A bill that stands in no committee's group (a paper presented,
  // matched by a number or a title that was misread) cannot say which committee this is; the one
  // before it is asked.
  let anchor = run.length - 1;
  while (anchor > 0 && run[anchor].strength === 2 && sectionOf(run[anchor]) === null && run.slice(0, anchor).some((heading) => sectionOf(heading) !== null)) anchor--;
  const last = run[anchor];
  let section: Set<string> | null = last.strength === 2 ? sectionOf(last) : null;
  if (section === null && last.strength !== 2) {
    const tail = run.slice(-3);
    for (const heading of tail) {
      const candidate = sectionOf(heading);
      if (candidate !== null && tail.filter((other) => within(other, candidate)).length >= 2) {
        section = candidate;
        break;
      }
    }
  }
  if (section === null && index.lines.some((agendaLine) => presentsOthers(agendaLine))) {
    const groups = run.map((heading) => sectionOf(heading));
    // No bill of the list stands in a committee's group, on an agenda that has such groups: the list
    // is papers presented and referred, which are not voted on together. The roll call is on the bill
    // read last, and the others are not stated.
    if (groups.every((group) => group === null)) return [run[run.length - 1]];
    // The list ends in a bill of a committee's group, heard without its title, and no bill of any
    // other committee is in the list: papers, then this committee. The batch is this committee's.
    const lastGroup = groups[groups.length - 1];
    if (lastGroup !== null && groups.every((group, at) => group === null || within(run[at], lastGroup))) section = lastGroup;
  }
  if (section === null) return run;
  const inGroup = section;
  // A bill of another part of the agenda inside the committee's batch is a number or a title misread:
  // the agenda lists every bill a committee presents under that committee. It is left out.
  const withoutStrays = (kept: Heading[]) => kept.filter((heading) => within(heading, inGroup));
  // The report that was heard is this committee's own: the run already starts where it should. A
  // report of another committee at the head of the run is that committee's, whose own roll call was
  // not found; its bills are not put under this one.
  const reportHeard = run[0].lineIds.some((lineId) => {
    const agendaLine = index.byId.get(lineId);
    return agendaLine !== undefined && presentsOthers(agendaLine);
  });
  if (reportHeard && within(run[0], section)) return withoutStrays(run);
  let earliest = -1;
  let elsewhere = 0;
  for (let j = run.length - 1; j >= 0; j--) {
    if (within(run[j], section)) {
      earliest = j;
      elsewhere = 0;
    } else if (++elsewhere >= 2) {
      break;
    }
  }
  return withoutStrays(earliest > 0 ? run.slice(earliest) : run);
}

/**
 * Bills sent back or put off between the reading of a batch and its roll call: "I am motioning to
 * recommit Bill 2026-0414 so it reappears on standing committee. Second. All those in favor say aye.
 * Aye. Any opposed? Bill 0414 will be on tomorrow's standing committee agenda." The bill left the
 * batch by a vote by voice and is not voted on in the roll call that follows.
 *
 * A bill counts as sent back when a sentence that names it says so: "recommit" in any form; "held",
 * "tabled" or "postponed" after the number; "to hold", "to table" or "to postpone" before it; or
 * "committee agenda" after it. Not when the words that follow say the motion failed. Returns the
 * lines, each with where it is said.
 */
function sentBack(tok: Tokens, refs: Ref[], from: number, to: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const ref of refs) {
    if (ref.kind !== "file" || ref.at < from || ref.at >= to || ref.lineIds.length !== 1) continue;
    const start = tok.sentStart[ref.at];
    const end = Math.min(sentenceEnd(tok, ref.at), to);
    let said = false;
    for (let i = start; i < end; i++) {
      const word = tok.plain[i];
      if (word.startsWith("recommit")) said = true;
      if (i >= ref.to && (word === "held" || word === "tabled" || word === "postponed")) said = true;
      if (i >= ref.to && i + 1 < end && word === "committee" && tok.plain[i + 1] === "agenda") said = true;
      if (i + 1 < ref.at && word === "to" && (tok.plain[i + 1] === "hold" || tok.plain[i + 1] === "table" || tok.plain[i + 1] === "postpone")) said = true;
    }
    if (!said) continue;
    let failed = false;
    for (let i = end; i < Math.min(to, end + 30); i++) if (tok.plain[i] === "fails" || tok.plain[i] === "failed" || tok.plain[i] === "defeated") failed = true;
    if (!failed && !out.has(ref.lineIds[0])) out.set(ref.lineIds[0], ref.at);
  }
  return out;
}

/**
 * Where, between `from` and `to`, a committee's report is presented in the words the agenda gives its
 * own report lines: "Report of the Committee on Parks for May 5th, 2031, with an affirmative
 * recommendation". Returns where it stands, or null. "Committee on" (which is also written "committee
 * of") has to be followed by the first word of the name of a committee that has a report line on this
 * agenda, and one of the formula's two fixed ends has to stand with it: a word beginning "report" just
 * before (a speech model writes "reported to Committee on Finance and Law" as often as "Report of the
 * Committee on…"), or the recommendation soon after. "Referred to the Committee on Parks" presents no
 * report, and neither does talk of a recommendation with no committee named ("this received a negative
 * recommendation").
 */
function reportPresentedAt(tok: Tokens, index: AgendaIndex, from: number, to: number): number | null {
  const names = new Set<string>();
  for (const agendaLine of index.lines) {
    if (!presentsOthers(agendaLine)) continue;
    const title = agendaLine.title.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 0);
    const at = title.indexOf("committee");
    if (at >= 0 && title[at + 1] === "on" && title[at + 2] !== undefined) names.add(title[at + 2]);
  }
  if (names.size === 0) return null;
  for (let i = Math.max(0, from); i + 2 < to; i++) {
    if (tok.plain[i] !== "committee" || (tok.plain[i + 1] !== "on" && tok.plain[i + 1] !== "of") || !names.has(tok.plain[i + 2])) continue;
    for (let k = Math.max(from, i - 3); k < i; k++) if (tok.plain[k].startsWith("report")) return k;
    for (let k = i + 3; k + 1 < Math.min(to, i + 18); k++) if (RECOMMENDED.has(tok.plain[k]) && tok.plain[k + 1] === "recommendation") return i;
  }
  return null;
}

/** Headings further apart than this, in words, are not one reading of a list of items. */
const RUN_GAP = 160;

/**
 * The part of the agenda some lines stand in: the number of the heading they are listed under ("6" for
 * 6.5 and 6.6). Null when the agenda does not number its items that way, or when the lines stand in
 * more than one part.
 */
function partOfAgenda(index: AgendaIndex, lineIds: string[]): string | null {
  let part: string | null = null;
  for (const lineId of lineIds) {
    const number = index.numberOf.get(lineId);
    const dot = number === undefined ? -1 : number.indexOf(".");
    if (number === undefined || dot <= 0) return null;
    const own = number.slice(0, dot);
    if (part !== null && part !== own) return null;
    part = own;
  }
  return part;
}

/** Two parts that are not known to differ. An agenda with no such numbering says nothing, and nothing is refused on it. */
function samePart(a: string | null, b: string | null): boolean {
  return a === null || b === null || a === b;
}

type State = {
  /** Lines already decided by a vote on the item itself. */
  decided: Set<string>;
  /** The link of the roll call just before, when that was a vote. */
  previous: Link | null;
  /**
   * The roll calls read as the vote that adopts the consent calendar, by index, whether or not any of
   * its items were left for them to decide. A calendar is voted on once (read.ts).
   */
  calendarVotes: number[];
  /**
   * The opening roll call has gone by: the words hold the meeting from its start. What nothing in the
   * meeting names (unnamedInThePart) can only be said of a meeting that was heard from the start.
   */
  opened: boolean;
  /** Whether the vote roll call just before was an urgency finding, and where its words ended. */
  urgencyBefore: { endedAt: number } | null;
};

export function newLinkState(): State {
  return { decided: new Set(), previous: null, calendarVotes: [], opened: false, urgencyBefore: null };
}

/**
 * Find the agenda lines one vote roll call was on, or null when the words do not show it.
 * `floorStart` is where the previous roll call (with its announcement) ended.
 */
export function linkRollCall(tok: Tokens, index: AgendaIndex, traces: AgendaTraces, rollCall: RollCall, floorStart: number, state: State, why: string[] = []): Link | null {
  const words = tok.words;
  const lead = rollCall.lead;
  const announcement = rollCall.announcement;
  const notes: string[] = [];
  const line = (lineId: string): AgendaLine | undefined => index.byId.get(lineId);
  const item = (lineId: string, how: LinkHow, evidence: Span): LinkedItem => ({ lineId, fileNumber: line(lineId)?.fileNumber ?? null, how, evidence });
  // A number said with its dot left out is never what a motion or an announcement names: it could
  // refuse a roll call, or change what one is tied to, and it may only ever add.
  const refsBetween = (from: number, to: number) => traces.refs.filter((ref) => !ref.undotted && ref.at >= from && ref.at < to);
  // The consent calendar is a section of the agenda. A roll call announced as that section passing
  // ("Item 6 was approved as amended with 8 ayes") is the vote on its items, whatever else was said
  // while the motion was stated ("…An urgency finding was stated on the record.").
  const consent = consentHeading(index);
  const announcedAsCalendar = announcement !== null && announcement.result !== null && announcesTheCalendar(announcement.text, consent.number);
  // A roll call is on the consent calendar when its words name the calendar, or announce it as passed
  // by its place on the agenda. Naming it is not always voting on it: "For item 5.21 to be withdrawn
  // from the consent calendar, moved by …" is a vote about one item. So the motion is refused as the
  // calendar's vote by what it says it does: its own words take something from the calendar, add to
  // it, move, continue or reorder it, or are about the meeting itself (consent.ts,
  // takesFromTheCalendar). A motion whose own verb adopts the calendar, or a calendar announced as
  // passed, is the calendar's vote all the same (consent.ts, adoptsTheCalendar).
  //
  // Requiring those adopting words of every calendar vote was tried and taken out again: on meetings
  // nobody had studied it refused a real calendar (eval/README.md, 2026-12-28).
  const adopts = consent.section.length > 0 ? adoptsTheCalendar(rollCall.leadText, announcement ? announcement.text : "", announcement !== null && announcement.result !== null, consent.number) : null;
  const namesTheCalendar = /\bconsent (calendar|agenda)\b/i.test(rollCall.leadText) || announcedAsCalendar;
  let onConsent = namesTheCalendar;
  if (onConsent && consent.section.length > 0 && adopts !== "moved" && adopts !== "announced" && (takesFromTheCalendar(rollCall.leadText) || aboutTheMeeting(rollCall.leadText))) onConsent = false;
  const meetingBusiness = !onConsent && aboutTheMeeting(rollCall.leadText);
  // An urgency finding by its own words, or by its place: it follows an urgency finding with nothing
  // between them but the next item being named, and its own words say who moved and seconded and
  // state no action ("Urgency passes with a vote of six ayes going to item 5.27. Moved by …, second
  // by …"). The clerk is taking the same vote on the next late item.
  const urgencyInWords = isUrgencyFinding(rollCall.leadText, announcement ? announcement.text : "");
  const urgencyByPlace = !urgencyInWords && !onConsent && !meetingBusiness && state.urgencyBefore !== null && lead.from - floorStart <= 12 && !STATES_AN_ACTION.test(rollCall.leadText);
  const urgency = urgencyInWords || urgencyByPlace;
  state.urgencyBefore = urgency ? { endedAt: lead.to } : null;
  // A roll call taken again from the top whose own words state no motion ("Going to the vote."): its
  // motion is the one stated before the roll call it starts over.
  const restated = rollCall.startedOver !== undefined && !onConsent && !STATES_AN_ACTION.test(rollCall.leadText) ? rollCall.startedOver.leadText : null;
  const motionWords = restated ?? rollCall.leadText;
  // A vote to remove or withdraw the item on the floor ("So we will do a roll call vote to remove this
  // item", "a motion by …, seconded by …, to remove, withdraw item 5.1").
  const voteToRemove = !onConsent && (VOTE_TO_REMOVE.test(motionWords) || MOTION_TO_WITHDRAW.test(motionWords));
  const motion = onConsent && announcedAsCalendar ? "passage" : meetingBusiness || urgencyByPlace || voteToRemove ? "procedural" : motionKind(motionWords, announcement ? announcement.text : "");
  // A vote to continue, schedule, postpone or refer the item is a vote on the item, stated as what it
  // does: the item is continued, and nothing says it passed.
  const putOff = motion === "procedural" && !onConsent && !meetingBusiness && !urgency && !voteToRemove ? putOffBy(motionWords, announcement ? announcement.text : "") : null;

  let items: LinkedItem[] = [];
  // The motion in the chair's or clerk's words: where it was stated before a roll call that was
  // started over, those words, and then this roll call's own.
  let motionText = restated === null ? rollCall.leadText : `${restated} … ${rollCall.leadText}`;
  let floorFrom = floorStart;
  let votedBefore = false;
  // For the rule that a calendar is voted on once (read.ts): a roll call on the calendar that is not
  // an urgency finding, whether it is then read, refused for words in its motion, or left with nothing.
  const countsAsTheCalendarsVote = onConsent && consent.section.length > 0 && !(isUrgencyFinding(rollCall.leadText, announcement ? announcement.text : "") && !announcedAsCalendar);
  const add = (lineIds: string[], how: LinkHow, evidence: Span) => {
    for (const lineId of lineIds) {
      if (!line(lineId)?.fileNumber) continue;
      if (!items.some((existing) => existing.lineId === lineId)) items.push(item(lineId, how, evidence));
    }
  };

  // 1. Named in the lead or in the announcement. Numbers inside a noted exception ("Houston's no on
  //    item 6.5") say how someone voted, not what the motion is. That holds as well for a note whose
  //    members could not be read ("nos on item 6.33 from Council Member Ramachandran").
  //    The same goes for items a motion leaves out ("except item 6.12"), and for any number in a motion
  //    on the consent calendar: the calendar is the motion, the numbers qualify it.
  const out = leftOut(tok, index, lead.from, lead.to);
  const partialSpans = (rollCall.partialNotes ?? []).map((note) => note.evidence);
  const notedSpans = [...rollCall.exceptions.map((exception) => exception.evidence), ...partialSpans, ...out.spans];
  // The agenda's consent section, and what the numbers named in a motion on it do to it (consent.ts).
  const section = onConsent ? consent.section : [];
  let consentMotion: ConsentMotion | null = null;
  if (onConsent) {
    // A second fence, which does not lean on the motion's words. The calendar is voted on after it
    // has been read out: by the time of its vote the meeting has named its items, one after another.
    // A roll call that comes before that (a motion about one item while the agenda is being modified)
    // is not its vote, whatever its words seem to say.
    const namedBefore = new Set<string>();
    for (const heading of traces.headings) {
      if (heading.at >= lead.from) break;
      for (const lineId of heading.lineIds) if (section.includes(lineId)) namedBefore.add(lineId);
    }
    if (section.length > 0 && namedBefore.size * 2 < section.length) {
      why.push(`The consent calendar has ${section.length} lines, and ${namedBefore.size} of them had been named in the meeting before this roll call: the calendar had not been read out yet, so this is not taken to be the vote on it.`);
      return null;
    }
    // Every item number in a motion on the consent calendar qualifies it: a vote noted on an item, an
    // item left out, an item continued or taken off the calendar, an item adopted as amended. One that
    // is none of these puts that item in doubt, and only that item.
    consentMotion = readConsentMotion(tok, index, section, lead.from, lead.to, notedSpans, adopts !== null);
    if (consentMotion.refuse !== null) {
      why.push(consentMotion.refuse);
      if (countsAsTheCalendarsVote) state.calendarVotes.push(rollCall.index);
      return null;
    }
    // A number the consent reading did not take: a file number, or one from another part of the agenda.
    // The number of the calendar's own heading ("item 6, the consent calendar") names the calendar.
    const loose = refsBetween(lead.from, lead.to).filter((ref) => !inside(ref, notedSpans) && !inside(ref, consentMotion ? consentMotion.spans : []) && !(ref.kind === "agenda" && ref.lineIds.length === 0));
    // A number nothing placed (a file number, say). When it is an item of the calendar, the doubt is
    // about that item: it is set aside and the rest is decided. When it is an item of another part of
    // the agenda, it is as a number of another part always is: nothing is said of it when the roll
    // call's own words adopt the calendar, and otherwise this may not be the calendar's vote.
    const unplaced = loose.filter((ref) => !ref.lineIds.every((lineId) => section.includes(lineId)) && adopts === null);
    if (unplaced.length > 0) {
      why.push(`The motion names ${unplaced.map((ref) => textOf(words, ref.at, ref.to)).join(", ")} in words that could not be read as a noted vote or an item left out.`);
      if (countsAsTheCalendarsVote) state.calendarVotes.push(rollCall.index);
      return null;
    }
    for (const ref of loose) {
      const ofTheCalendar = ref.lineIds.every((lineId) => section.includes(lineId));
      if (ofTheCalendar) for (const lineId of ref.lineIds) if (!consentMotion.leaveOut.includes(lineId)) consentMotion.leaveOut.push(lineId);
      consentMotion.notes.push(ofTheCalendar ? `The motion names ${textOf(words, ref.at, ref.to)} in words that were not read; nothing is stated about it from this roll call.` : `The motion names ${textOf(words, ref.at, ref.to)}, which is in another part of the agenda; nothing is stated about it from this roll call.`);
    }
  }
  // "Bill 290 has been amended. Any further discussion on the bills? If not, the bills are now ready
  // for final action…": a bill that is the subject of a result said before the roll is asked for
  // closes a vote by voice on it. It does not name what this roll call is on; the bills read out do.
  // A result, as it is announced ("has been", "is", "was"): "be ordered published" and "do pass" are
  // how a motion is stated.
  const closesAVoteByVoice = (ref: Ref): boolean => {
    const outcome = resultIn(tok, ref.to, Math.min(sentenceEnd(tok, ref.at), lead.to));
    return outcome !== null && /^(has|have|had|is|are|was|were)\b/i.test(outcome.words);
  };
  // Nor does a bill that was sent back since the last roll call ("Bill 1180 is held. Seeing no further
  // discussion, the bill is now ready for final action"): from the sentence that sends it back on, its
  // number names nothing this roll call is on.
  // Sent back by a vote by voice, that is: "All those in favor say aye" stands between the words that
  // send it back and the roll call. Without one, this roll call may itself be the vote on sending it
  // back ("…that consideration of Council Bill 26-1843 be postponed… Madam Secretary, roll call").
  const sentBackSince = onConsent || !on("TAKE_ONE_SENT_BACK_IN_THE_LEAD") ? new Map<string, number>() : sentBack(tok, traces.refs, floorStart, lead.to);
  const votedByVoiceAfter = (at: number): boolean => {
    for (let i = at; i + 1 < lead.to; i++) if ((tok.plain[i] === "say" || tok.plain[i] === "saying") && tok.plain[i + 1] === "aye") return true;
    return false;
  };
  const alreadySentBack = (ref: Ref): boolean =>
    ref.kind === "file" &&
    ref.lineIds.every((lineId) => {
      const at = sentBackSince.get(lineId);
      return at !== undefined && tok.sentStart[at] <= ref.at && votedByVoiceAfter(at);
    });
  const leadRefs = onConsent
    ? []
    : refsBetween(lead.from, lead.to).filter((ref) => ref.lineIds.length > 0 && !inside(ref, notedSpans) && (ref.kind === "file" ? ref.whole || ref.cued || docWordBefore(tok, ref.at) : ref.cued) && !closesAVoteByVoice(ref) && !alreadySentBack(ref));
  // A committee's report presented after a paper was read starts what the roll call is on: a paper
  // named in these words before the report is presented in them is not it.
  const isPaper = (ref: Ref): boolean => ref.kind === "file" && ref.lineIds.length === 1 && committeeSection(index, ref.lineIds[0]) === null;
  if (on("TAKE_ONE_REPORT_AFTER_THE_PAPERS") && leadRefs.some(isPaper)) {
    const kept = leadRefs.filter((ref) => !isPaper(ref) || reportPresentedAt(tok, index, ref.to, lead.to) === null);
    if (kept.length < leadRefs.length) {
      notes.push("A bill presented and referred is named before a committee's report is presented in the words that introduce this roll call; it is not taken as what the roll call is on.");
      leadRefs.length = 0;
      leadRefs.push(...kept);
    }
  }
  // Papers presented are not voted on together (fromItsCommittee, below, for a list read out). The
  // same holds when the papers stand inside the words that introduce the roll call: on an agenda that
  // groups each committee's bills with its report, bills named there that are all papers, more than
  // one of them, leave the roll call on the one named last.
  if (on("TAKE_ONE_PAPERS_IN_THE_LEAD") && leadRefs.length > 1 && index.lines.some((agendaLine) => presentsOthers(agendaLine))) {
    const named = new Set(leadRefs.flatMap((ref) => ref.lineIds));
    const allPapers = leadRefs.every((ref) => ref.kind === "file" && ref.lineIds.length === 1 && committeeSection(index, ref.lineIds[0]) === null);
    if (allPapers && named.size > 1) {
      const lastNamed = leadRefs[leadRefs.length - 1].lineIds[0];
      const kept = leadRefs.filter((ref) => ref.lineIds[0] === lastNamed);
      leadRefs.length = 0;
      leadRefs.push(...kept);
    }
  }
  // A block motion says where its list begins ("...do pass in a block for the following items: Series
  // 26, 1403, ..."). Its numbers are read as that list, with the list's care for numbers written in
  // pieces, even when the list is short enough to stand inside the words that introduce the roll call.
  // There its numbers are also numbers named one by one before the roll call. Until 2026-12-28 that
  // reading was taken in place of the list whenever it had more items, with every number in it, so a
  // number the list left out came back ("0412, 0413, 0414, 0415, but not 0395, 0396" stated all six).
  // Making the list the whole reading closed that and cost every number named after words the list
  // reader does not read past: thirty decisions on meetings nobody had opened.
  const blockFrom = Math.max(floorStart, lead.from - 260);
  let listCued = false;
  for (let i = blockFrom; i + 1 < lead.to; i++) if (tok.plain[i] === "following" && (tok.plain[i + 1] === "items" || tok.plain[i + 1] === "item")) listCued = true;
  // With the list, when it stands next to the roll call: the numbers named one by one that the list
  // did not take, unless the list has a reason against them (they step out of the agenda's order, or
  // follow a word that says no) or they are said with what they are ("Council Bill 0230"), as a
  // number is in talk and not in a list. A list cut short by words of the reader's own ("0402, getting
  // stuck here, 0403, ...") then costs the numbers nobody reads, and not the ones named after them.
  let listAndNamed = false;
  if (listCued && !onConsent && leadRefs.length > 0) {
    const cued = findBlockList(tok, index, blockFrom, lead.to, state.opened ? traces.refs : null);
    if (cued && cued.to >= lead.from - 60) {
      listAndNamed = true;
      const against = new Set([...cued.items.map((entry) => entry.lineId), ...cued.refused]);
      // (The agenda's order is not asked of these numbers. A guard that kept only those standing later
      // on the agenda than everything the list reads was measured and left out: it refused six
      // decisions on unseen meetings that are found and right without it. eval/README.md, 2026-12-28
      // 06:45, and a test under "known, not fixed".)
      const kept = leadRefs.filter((ref) => ref.kind === "file" && ref.at >= cued.from && !saidWithWhatItIs(tok, ref.at) && !ref.lineIds.some((lineId) => against.has(lineId)));
      leadRefs.length = 0;
      leadRefs.push(...kept);
    }
  }
  // An item named in these words and then taken back in them ("Our next one is 26-1667 ... I'd like to
  // withdraw this amendment ... roll call.") is not what the roll call is on.
  const takenBackInLead = leadRefs.length > 0 ? withdrawnAt(tok, leadRefs[leadRefs.length - 1].to, lead.to) : null;
  if (takenBackInLead !== null) {
    why.push(`The item named before this roll call seems to have been taken back (“${textOf(words, Math.max(lead.from, takenBackInLead - 4), Math.min(lead.to, takenBackInLead + 5))}”).`);
    leadRefs.length = 0;
  }
  // In the announcement the item is the subject of the result: "Council Bill 26-1762 has been ordered
  // published". A number after the result words belongs to whatever comes next.
  // The number may also end the sentence before the one with the result: "11 ayes, 26-16-62. Council
  // Member Lewis, Amendment Number 3 to the mayor's proposed 2027 budget has passed."
  const subjectOfResult = (ref: Ref): boolean => {
    const stop = Math.min(sentenceEnd(tok, ref.at), tok.words.length);
    const outcome = resultIn(tok, tok.sentStart[ref.at], stop);
    if (outcome !== null) return ref.at < outcome.at;
    if (ref.to !== stop || stop >= tok.words.length) return false;
    const next = resultIn(tok, stop, Math.min(sentenceEnd(tok, stop), tok.words.length));
    return next !== null && next.words.includes(" ");
  };
  // A number inside a vote noted after the roll call says how someone voted, here too.
  const namedInAnnouncement = announcement
    ? refsBetween(announcement.span.from, announcement.span.to).filter((ref) => ref.lineIds.length > 0 && !inside(ref, notedSpans) && subjectOfResult(ref) && (ref.kind === "file" ? ref.whole || ref.cued || docWordBefore(tok, ref.at) : ref.cued))
    : [];
  // An announcement that gives a count for each of several items ("On Bill 847, 5 ayes, 4 nos. And on
  // bills 982, 983 and 994, 9 ayes.") does not name the motion by them: they are read with the list.
  // Nor does a number in the announcement of a vote on the consent calendar name the motion ("…for
  // item S5.41, but the consent calendar is approved"): the calendar is the motion.
  const announcedRefs = announcement && announcement.byRef.length === 0 && !onConsent ? namedInAnnouncement : [];
  // The announcement gives its count with the item it names ("Item 5.2 … approved with 7 ayes, 1 no"),
  // and the words before the roll call name only other items: one of the two was misheard, or the
  // item before the roll call was named in passing, and the words do not say which.
  if (leadRefs.length > 0 && announcedRefs.length === 0 && namedInAnnouncement.length > 0) {
    const announced = new Set(namedInAnnouncement.flatMap((ref) => ref.lineIds));
    if (!leadRefs.some((ref) => ref.lineIds.some((lineId) => announced.has(lineId)))) {
      why.push("The item named before the roll call and the item named in the announcement are different.");
      return null;
    }
  }
  if (leadRefs.length > 0 || announcedRefs.length > 0) {
    const leadLines = new Set(leadRefs.flatMap((ref) => ref.lineIds));
    const announcedLines = new Set(announcedRefs.flatMap((ref) => ref.lineIds));
    const both = [...announcedLines].filter((lineId) => leadLines.has(lineId));
    let use: Ref[];
    if (leadRefs.length > 0 && announcedRefs.length > 0) {
      if (both.length > 0) {
        // The announcement names the item the motion acts on; the lead may mention others in passing.
        use = announcedRefs.filter((ref) => ref.lineIds.some((lineId) => both.includes(lineId)));
      } else {
        // One of the two was misheard, and the words do not say which.
        why.push("The item named before the roll call and the item named in the announcement are different.");
        return null;
      }
    } else {
      use = leadRefs.length > 0 ? leadRefs : announcedRefs;
      // The roll call's own words say what it is on, and name items in more than one place of what
      // they say: "roll call on the motion to take Council Bill 1843 out of order to after the public
      // hearing and vote on Council Bills 1844 and 1845." The motion acts on one of those places and
      // says the other in passing, and with no result that names an item the words do not say which.
      if (announcedRefs.length === 0 && namedInTwoPlaces(tok, leadRefs, lead.from, lead.to)) {
        why.push("The words that say what this roll call is on name items in more than one place, and its result names none of them: the words do not say which the roll call is on.");
        return null;
      }
    }
    use.forEach((ref, k) => {
      add(ref.lineIds, ref.kind === "agenda" ? "agenda-number" : "file-number", spanOf(words, ref.at, ref.to));
      // "Council Resolution 261348 through 261357": every line numbered between the two.
      const next = k + 1 < use.length ? use[k + 1] : null;
      if (next) add(linesThrough(tok, index, ref, next), "file-number", spanOf(words, ref.at, next.to));
    });
  }

  // 1b. No number, but the whole title of exactly one agenda line stands as what the roll call is on
  //     ("roll call on the motion to adopt the mayor's proposed 2027 budget") or as the subject of the
  //     result ("The mayor's proposed 2027 budget has been adopted."). A title that only ends such a
  //     phrase ("...Amendment Number 4 to the mayor's proposed 2027 budget") is not what is voted on.
  if (items.length === 0 && !onConsent) {
    const titled = new Set<string>();
    for (let i = lead.from; i + 2 < lead.to; i++) {
      if (tok.plain[i] === "roll" && tok.plain[i + 1] === "call" && tok.plain[i + 2] === "on") for (const lineId of titledAt(tok, index, i + 3, lead.to)) titled.add(lineId);
    }
    if (announcement) {
      const outcome = resultIn(tok, announcement.span.from, announcement.span.to);
      if (outcome) for (const lineId of titledAt(tok, index, Math.max(announcement.span.from, tok.sentStart[outcome.at]), outcome.at)) titled.add(lineId);
    }
    if (titled.size === 1) add([...titled], "title", spanOf(words, lead.from, lead.to));
  }

  // 2. A list of numbers read into the motion just before the roll call. Not the numbers of a note
  //    whose members could not be read: they say what somebody voted differently on, not what the motion is.
  if (items.length === 0 || listAndNamed) {
    const block = findBlockList(tok, index, Math.max(floorStart, lead.from - 260), lead.to, state.opened ? traces.refs : null);
    if (block && block.to >= lead.from - 60 && !partialSpans.some((span) => block.from < span.to && block.to > span.from)) {
      for (const entry of block.items) add([entry.lineId], "block-list", spanOf(words, entry.at, entry.at + 1));
      for (const number of block.unknown) notes.push(number.length <= 2 ? `“${number}” was read in the list of items and could not be made out as a file number; the item it stood for, if any, is not listed.` : `${number} was read in the list of items but is not on the agenda.`);
      for (const file of block.outOfOrder) notes.push(`${file} was read in the list of items out of the agenda's order, which the rest of the list follows; it is not listed.`);
      for (const file of block.doubted) notes.push(`${file} was read in the list of items after words that are not numbers, and the meeting names it somewhere else as well, where it may have been taken out of this motion; it is not listed.`);
      for (const file of block.saidAbout) notes.push(`${file} was read in the list of items with words straight after it that say something about it; it is not listed.`);
      // The numbers after the place where the list stopped that are tied to nothing after all: some
      // may have been named one by one before the roll call, and tied that way.
      const left = block.cutShort ? block.cutShort.lineIds.filter((lineId) => !items.some((existing) => existing.lineId === lineId)).length : 0;
      if (block.cutShort && left > 0) {
        notes.push(
          `The list of items was read as far as “${block.cutShort.words}…”. ${left === 1 ? "One more number that is on the agenda follows those words and is" : `${left} more numbers that are on the agenda follow those words and are`} not listed: the words may take ${left === 1 ? "it" : "them"} out of the motion.`,
        );
      }
      // Items of the part of the agenda the list covers that the list does not name and nothing else in
      // the meeting names. Said in a note; no decision is stated on them.
      const unnamed =
        block.announced && state.opened
          ? unnamedInThePart(
            tok,
            index,
            traces.refs,
            block.items.map((entry) => entry.lineId),
            block.from,
            block.to,
            lead.to,
          )
        : [];
      // Not the numbers that were heard and left out for a reason, or heard after the place where the
      // list stopped: those have their own notes, and somebody did read them.
      const heard = new Set([...block.refused, ...(block.cutShort ? block.cutShort.lineIds : [])]);
      const rest = unnamed.filter((lineId) => !heard.has(lineId));
      if (rest.length > 0) {
        const files = rest.map((lineId) => line(lineId)?.fileNumber ?? lineId).join(", ");
        const one = rest.length === 1;
        notes.push(
          `The part of the agenda this block covers has ${one ? "one item" : `${rest.length} items`} the list did not name as it could be read: ${files}. Nothing else in the meeting names ${one ? "it" : "them"} either. No decision is stated on ${one ? "it" : "them"}, because nobody was heard to read ${one ? "its number" : "their numbers"} into the motion.`,
        );
      }
      const start = tok.sentStart[block.from];
      motionText = textOf(words, start, Math.min(sentenceEnd(tok, block.to - 1), lead.to));
      floorFrom = Math.max(floorStart, start);
    }
  }

  // A motion that announces a list ("...in a block for the following items: ...") is on that list.
  // When the list could not be read as one, the roll call is tied to nothing: whatever was named
  // earlier in the meeting is not what this motion is on.
  if (items.length === 0 && listCued && !onConsent) {
    why.push("The motion announces a list of items (“for the following items”), and the list could not be read. The roll call is not tied to anything named before it.");
    return null;
  }

  // A count announced since the last roll call ("8 ayes.") closed a vote that is not this one: a roll
  // call whose names the transcript lost, or a vote by voice. What was taken up before it was decided
  // there, by answers the words do not show, and is not tied to this roll call.
  const closedAt = lastVoteClose(tok, floorStart, lead.from);
  const window = traces.headings.filter((heading) => !heading.undotted && heading.at >= closedAt && heading.at < lead.from);
  if (closedAt > floorStart && floorFrom === floorStart) floorFrom = closedAt;

  // The lines of the calendar on which this roll call's own words note a named member's vote: in the
  // motion, in a member's answer, or after the roll call ("Ramachandran, aye, but no on 5.41").
  const votedOn = new Set<string>();
  if (onConsent) {
    const linesOf = (ref: string): string[] => {
      if (/^\d{1,3}\.\d{1,3}$/.test(ref)) return index.numbered.get(ref) ?? [];
      const number = /^\d{2,4}$/.test(ref) ? undotted(index, ref) : null;
      return number === null ? [] : (index.numbered.get(number) ?? []);
    };
    for (const exception of [...rollCall.exceptions, ...rollCall.calls.flatMap((call) => call.exceptions)]) {
      for (const ref of exception.refs) for (const lineId of linesOf(ref)) if (section.includes(lineId) && !out.lineIds.includes(lineId)) votedOn.add(lineId);
    }
  }

  // 3. The consent calendar: every item under that heading of the agenda, as the clerk read them out.
  if (items.length === 0 && onConsent) {
    if (section.length > 0) {
      const read = window.filter((heading) => heading.lineIds.length > 0 && heading.lineIds.every((lineId) => section.includes(lineId)));
      const said = spanOf(words, lead.from, lead.to);
      // The clerk reading the calendar out just before the vote says what is on it better than the
      // printed agenda does. A few of its items heard since the last roll call, while the public
      // spoke, are not such a reading: the motion is then on the section as the agenda prints it, less
      // what the meeting said was continued, withdrawn, removed or pulled.
      const heard = new Set(read.flatMap((heading) => heading.lineIds));
      if (read.length >= 3 && heard.size * 2 >= section.length) {
        for (const heading of read) if (!heading.dispensed) add(heading.lineIds, heading.how, spanOf(words, heading.at, heading.to));
        // "Item 615 is …": an item whose number the speech model wrote without its dot while the
        // clerk read the calendar out. It adds that item to a reading that stands without it.
        for (const heading of traces.headings) {
          if (!heading.undotted || heading.at < closedAt || heading.at >= lead.from) continue;
          if (heading.lineIds.every((lineId) => section.includes(lineId))) add(heading.lineIds, heading.how, spanOf(words, heading.at, heading.to));
        }
        const skipped = read.filter((heading) => heading.dispensed).flatMap((heading) => heading.lineIds);
        items = items.filter((existing) => !skipped.includes(existing.lineId));
        // An item the clerk said was already dispensed with is not put back by a vote noted on it.
        for (const lineId of skipped) votedOn.delete(lineId);
        // "Item 6.2, the Oakland Area annual budget for fiscal year '26 and '27, has been removed from
        // this agenda": said of the number with its title between them, too far on for the heading to
        // carry it. "…noting that items 6.1 and 6.2 have been removed": said of a number that is no
        // heading at all. The item is named as the calendar is read out, and is stated not to be on
        // it. As for an item somebody asked to pull before the motion, a named member's vote noted on
        // it in this roll call says it was voted on all the same.
        const ours = traces.refs.filter((ref) => ref.at >= closedAt && ref.at < lead.from && ref.lineIds.length > 0 && ref.lineIds.every((lineId) => section.includes(lineId)));
        // Only in a sentence of the reading itself: one in which an item is read with its title, or
        // one of whose numbers already carries the word. A speaker who asks for an item to be pulled
        // reads no title.
        const reads = new Set(read.filter((heading) => heading.strength === 2 || heading.dispensed).map((heading) => tok.sentStart[heading.at]));
        for (const heading of traces.headings) if (heading.undotted && heading.at >= closedAt && heading.at < lead.from) reads.add(tok.sentStart[heading.at]);
        const gone: string[] = [];
        ours.forEach((ref, k) => {
          const ceiling = k + 1 < ours.length ? ours[k + 1].at : lead.from;
          if (!reads.has(tok.sentStart[ref.at]) || !statedAsTakenOut(tok, ref.to, ceiling)) return;
          for (const lineId of ref.lineIds) if (!votedOn.has(lineId) && !skipped.includes(lineId) && !gone.includes(lineId)) gone.push(lineId);
        });
        for (const lineId of gone) {
          if (items.some((existing) => existing.lineId === lineId)) notes.push(`${index.numberOf.get(lineId) ?? "An item"} was said to be continued, withdrawn, removed or pulled as the consent calendar was read out; it is left out.`);
        }
        items = items.filter((existing) => !gone.includes(existing.lineId));
        floorFrom = Math.max(floorStart, read[0].at);
      } else {
        add(section, "section", said);
        const taken = takenOutBefore(tok, index, section, 0, lead.from);
        // Somebody asked earlier for an item to be continued or pulled, and this roll call's own words
        // note a named member's vote on that item: it was not taken out, and is on the calendar.
        const gone = taken.lineIds.filter((lineId) => !votedOn.has(lineId));
        items = items.filter((existing) => !gone.includes(existing.lineId));
        for (const note of taken.notes) {
          const kept = taken.lineIds.find((lineId) => votedOn.has(lineId) && note.startsWith(`${index.numberOf.get(lineId) ?? ""} was said`));
          notes.push(kept === undefined ? note : `${index.numberOf.get(kept)} was said earlier to be continued, withdrawn, removed or pulled; a member's vote on it is noted in this roll call, so it is on the calendar.`);
        }
      }
      // An item that was not heard when the calendar was read out, and on which this roll call notes a
      // named member's vote, is on the calendar all the same.
      for (const lineId of votedOn) if (!state.decided.has(lineId) && !items.some((existing) => existing.lineId === lineId)) add([lineId], "section", said);
      const before = items.length;
      items = items.filter((existing) => !state.decided.has(existing.lineId));
      if (items.length < before) notes.push(`${before - items.length} consent items had already been voted on and are left out.`);
      // Every item it would decide was decided before it: a second vote on the calendar (read.ts).
      votedBefore = before > 0 && items.length === 0;
      items = items.filter((existing) => !out.lineIds.includes(existing.lineId));
      if (consentMotion) {
        const leaveOut = consentMotion.leaveOut;
        items = items.filter((existing) => !leaveOut.includes(existing.lineId));
        for (const note of consentMotion.notes) notes.push(note);
      }
    }
  }

  // 4. The item the meeting most recently took up. Not for a motion on the consent calendar: if its
  //    items could not be made out, one item mentioned nearby is not the calendar.
  const namedNearby = new Set<string>();
  // Whether the items were found by what was named before the roll call, and not by its own words.
  let byNearness = false;
  if (items.length === 0 && meetingBusiness) {
    why.push("This is a motion about the meeting itself (to extend, adjourn or recess it, or to suspend a rule), and its words name no item.");
    return null;
  }
  // "Going to 5.5, also moved by Houston, seconded by Unger.": the roll call's own words take the item
  // up, by a number that nothing marks as an item's ("item 5.5"), so it was not read as named in them.
  // It is the item the meeting took up last all the same.
  const ownHeadings =
    items.length === 0 && !onConsent
      ? traces.headings.filter((heading) => !heading.undotted && heading.how === "agenda-number" && heading.strength >= 1 && heading.lineIds.length > 0 && heading.at >= Math.max(closedAt, lead.from) && heading.at < lead.to)
      : [];
  const heads = ownHeadings.length > 0 ? [...window, ...ownHeadings] : window;
  if (items.length === 0 && !onConsent && heads.length > 0) {
    let pick = -1;
    for (let i = heads.length - 1; i >= 0; i--) {
      if (heads[i].strength < 1) continue;
      // "Going to item 5.3, as we've already dispensed with item 5.2": the item dispensed with is
      // named in passing, in the sentence that takes up the one before it.
      if (heads[i].dispensed && i > 0 && !heads[i - 1].dispensed && heads[i - 1].strength >= 1 && tok.sentStart[heads[i].at] === tok.sentStart[heads[i - 1].at]) continue;
      pick = i;
      break;
    }
    if (pick < 0) {
      // Numbers that only open a sentence count when there is a run of them: a list being read out.
      let i = heads.length - 1;
      while (i > 0 && heads[i].at - heads[i - 1].at <= RUN_GAP) i--;
      if (heads.length - i >= 3) pick = heads.length - 1;
    }
    // The clerk's announcement says what was decided ("Item 5.2 and all 3 pieces of legislation were
    // approved with 7 ayes, 1 no"). When the item named last before the roll call is another one, it
    // was named in passing, by a speaker during the debate, and the roll call is on the item the
    // announcement names, as long as the meeting took that item up since the last roll call. When it
    // did not, the two disagree and the words do not say which is right.
    let announcedPick = false;
    if (pick >= 0 && heads[pick].lineIds.length > 0 && namedInAnnouncement.length > 0) {
      const announced = new Set(namedInAnnouncement.flatMap((ref) => ref.lineIds));
      if (!heads[pick].lineIds.some((lineId) => announced.has(lineId))) {
        let takenUp = -1;
        for (let i = heads.length - 1; i >= 0; i--) {
          if (heads[i].lineIds.length > 0 && heads[i].lineIds.every((lineId) => announced.has(lineId))) {
            takenUp = i;
            break;
          }
        }
        const saidOf = namedInAnnouncement.map((ref) => textOf(words, ref.at, ref.to)).join(", ");
        if (takenUp >= 0) {
          notes.push(`The item named last before this roll call is not the one the announcement names (${saidOf}); the roll call is tied to the one announced, which was taken up before it.`);
          announcedPick = true;
        } else {
          why.push(`The announcement names ${saidOf}, and the item taken up before this roll call is another one.`);
        }
        pick = takenUp;
      }
    }
    if (pick >= 0 && heads[pick].lineIds.length > 0) {
      let first = pick;
      let last = pick;
      // A list read out for one vote is a list of neighbours on the agenda: items under one of its
      // headings. An item from another part of the agenda that was named nearby ("continue items 6.5
      // and 6.6 to the next meeting … skipping to item 5.2") is not part of the list.
      const part = partOfAgenda(index, heads[pick].lineIds);
      const joins = (heading: Heading) => heading.lineIds.length > 0 && samePart(part, partOfAgenda(index, heading.lineIds));
      while (!announcedPick && first > 0 && heads[first].at - heads[first - 1].at <= RUN_GAP && joins(heads[first - 1])) first--;
      while (!announcedPick && last + 1 < heads.length && heads[last + 1].at - heads[last].at <= RUN_GAP && joins(heads[last + 1])) last++;
      // Everything named close by, whatever part of the agenda it stands in: an urgency finding made
      // after several items were named together is not tied to one of them by where it stands (below).
      let low = pick;
      let high = pick;
      while (low > 0 && heads[low].at - heads[low - 1].at <= RUN_GAP && heads[low - 1].lineIds.length > 0) low--;
      while (high + 1 < heads.length && heads[high + 1].at - heads[high].at <= RUN_GAP && heads[high + 1].lineIds.length > 0) high++;
      if (high - low + 1 >= 3) for (const heading of heads.slice(low, high + 1)) for (const lineId of heading.lineIds) namedNearby.add(lineId);
      // Two headings close together may be two separate items; three or more are a list read as one batch.
      // Three different items, that is: one item named twice and the next one ("Council Resolution
      // 26-1708. ... Council Resolution 26-1708 has been postponed. ... Council Resolution 26-0502.")
      // are two items, the first of them already dealt with.
      const different = new Set(heads.slice(first, last + 1).flatMap((heading) => heading.lineIds)).size;
      let run = last - first + 1 >= 3 && different >= 3 ? heads.slice(first, last + 1) : [heads[pick]];
      // A committee's report read out inside the run starts the batch that is voted on. What was read
      // before it is other business: bills presented and referred, communications received and filed.
      for (let j = run.length - 1; j > 0; j--) {
        const report = run[j].lineIds.some((lineId) => {
          const agendaLine = line(lineId);
          return agendaLine !== undefined && presentsOthers(agendaLine);
        });
        if (report) {
          run = run.slice(j);
          break;
        }
      }
      // The bill read last, before any stray is left out of the batch: what is named "after" the batch
      // is counted from there, so that a stray left out is not then another item named after it.
      const readLast = run[run.length - 1];
      run = fromItsCommittee(index, run);
      const endOfReading = on("TAKE_ONE_STRAY_READ_LAST") && !run.includes(readLast) ? readLast : run[run.length - 1];
      // The item was taken back before the vote ("I'd like to withdraw this amendment"), or another
      // was taken up after it by a number that opens its sentence: the heading is not what this roll
      // call is on, and the words do not show what is.
      const picked = new Set(run.flatMap((heading) => heading.lineIds));
      // Not taken back when this very roll call is the vote on taking it back.
      const takenBack = voteToRemove ? null : withdrawnAt(tok, run[0].to, lead.to);
      // An item named after the one the announcement names was named in passing: the announcement settles it.
      const after = announcedPick ? undefined : heads.slice(heads.indexOf(endOfReading) + 1).find((heading) => heading.opens && heading.lineIds.length > 0 && !heading.lineIds.some((lineId) => picked.has(lineId)));
      // Or another was named after it by its whole number with what it is in front ("please read
      // Proclamation 26-1764", "I move that Proclamation 26-1764 be adopted"), anywhere up to the roll
      // call. The meeting has moved on from what was taken up, to an item these words do not tie.
      const namedAfter =
        after || announcedPick ? undefined : refsBetween(endOfReading.to, lead.to).find((ref) => ref.kind === "file" && ref.whole && ref.lineIds.length > 0 && docWordBefore(tok, ref.at) && !ref.lineIds.some((lineId) => picked.has(lineId)));
      // Bills presented and referred, and then a committee's report presented after them, with none of
      // that committee's bills heard: the roll call is on the committee's bills, which the words do not
      // show. The paper read last is not it.
      const papersOnly = run.every((heading) => heading.lineIds.length > 0 && heading.lineIds.every((lineId) => committeeSection(index, lineId) === null));
      const reportAfter = on("TAKE_ONE_REPORT_AFTER_THE_PAPERS") && papersOnly ? reportPresentedAt(tok, index, run[run.length - 1].to, lead.to) : null;
      if (takenBack !== null) {
        why.push(`The item taken up before this roll call seems to have been taken back (“${textOf(words, Math.max(run[0].to, takenBack - 4), Math.min(lead.to, takenBack + 5))}”).`);
      } else if (reportAfter !== null) {
        why.push(`A committee's report is presented after the bill read last before this roll call (“${textOf(words, reportAfter, Math.min(lead.to, reportAfter + 8))}”), and none of that committee's bills was heard: the roll call is on them, and the words do not show which they are.`);
      } else if (after || namedAfter) {
        why.push("Another item was named after the one taken up before this roll call, and the words do not say which the roll call is on.");
      } else {
        // A bill of the batch that was sent back to committee before the roll call is not voted on in it.
        const back = run.length > 1 ? sentBack(tok, traces.refs, run[0].to, lead.to) : new Map<string, number>();
        for (const [lineId, at] of back) {
          if (picked.has(lineId)) notes.push(`${line(lineId)?.fileNumber ?? lineId} was sent back or put off before the roll call (“${textOf(words, tok.sentStart[at], Math.min(sentenceEnd(tok, at), lead.to))}”) and is not listed as voted on.`);
        }
        for (const heading of run) {
          if (heading.dispensed) continue;
          add(
            heading.lineIds.filter((lineId) => !back.has(lineId)),
            heading.how,
            spanOf(words, heading.at, heading.to),
          );
        }
        floorFrom = Math.max(floorStart, run[0].at);
        byNearness = items.length > 0;
      }
    }
  }

  // 4b. No number anywhere, and the roll call's own words name nothing ("It has been moved and seconded.
  //     Madam Secretary, roll call."). The motion made on the floor since the last roll call ("I move
  //     that ...") says the whole title of exactly one agenda line, its words close together in any
  //     order ("the mayor's proposed budget for 2027" for "Mayor's Proposed 2027 Budget"), and no item
  //     has been named by number since that roll call.
  const namedByNumber = (ref: Ref) => ref.lineIds.length > 0 && (ref.kind === "file" ? ref.whole || ref.cued : ref.cued);
  if (items.length === 0 && !onConsent && window.length === 0 && !saysWhatItIsOn(tok, lead.from, lead.to) && !refsBetween(floorStart, lead.to).some(namedByNumber)) {
    let moved = -1;
    for (let i = Math.max(floorStart, lead.to - 400); i + 1 < lead.to; i++) if (tok.plain[i] === "i" && tok.plain[i + 1] === "move") moved = i;
    if (moved >= 0) {
      const named = titlesSaidIn(tok, index, moved, lead.to);
      if (named.length === 1) add(named, "title", spanOf(words, moved, Math.min(sentenceEnd(tok, moved), lead.to)));
    }
  }

  // 5. A step on the same item as the roll call just before: an amendment, then the bill; opening a
  //    hearing, then the vote. Only when nothing else has been named since that roll call, by any
  //    number in any form, and this roll call's own words do not say what it is on ("roll call on
  //    Council Member Watson Amendment Number 1" names something, and it is not a number).
  // Speakers called up "for item 5.7" while 5.7 is being debated name the same item, not something else.
  const sameAsBefore = (heading: Heading): boolean => heading.lineIds.length === 0 || (state.previous !== null && heading.lineIds.every((lineId) => (state.previous as Link).items.some((existing) => existing.lineId === lineId)));
  if (items.length === 0 && !onConsent && window.every(sameAsBefore) && state.previous && state.previous.motion !== "passage") {
    const previous = state.previous;
    const otherNamed = refsBetween(floorStart, lead.to).some((ref) => ref.lineIds.length > 0 && !ref.lineIds.some((lineId) => previous.items.some((existing) => existing.lineId === lineId)));
    if (otherNamed) {
      why.push("Another item was named since the roll call before this one, so this is not taken to be on the same item.");
    } else if (saysWhatItIsOn(tok, lead.from, lead.to)) {
      why.push("This roll call says what it is on in words, not a number, and they could not be tied to an agenda line.");
    } else {
      items = previous.items.map((existing) => ({ ...existing }));
      notes.push("No item is named here; it is taken to be on the same item as the roll call before it.");
    }
  }

  // 6. A nomination or an election, which has a line on the agenda and no number anybody says: "I
  //    nominate Councilmember Gonzalez Gutierrez to serve as acting president pro tem. ... It has been
  //    moved and seconded. Roll call." for the line "Nomination of Acting President Pro-Tem". Only when
  //    nothing else ties the roll call, no item has been named by number since the roll call before
  //    it, its own words do not say what it is on, and exactly one such line's office is said in a
  //    sentence that nominates or elects.
  if (items.length === 0 && !onConsent && !saysWhatItIsOn(tok, lead.from, lead.to) && !refsBetween(floorStart, lead.to).some(namedByNumber)) {
    const offices = index.lines
      .filter((candidate) => candidate.fileNumber && /^(nomination|election) of /i.test(candidate.title))
      .map((candidate) => ({ id: candidate.id, office: candidate.title.replace(/^(nomination|election) of /i, "").toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 0) }))
      .filter((candidate) => candidate.office.length > 0);
    const said: { id: string; words: number; at: number; to: number }[] = [];
    for (let start = floorStart; start < lead.to && offices.length > 0; start = Math.max(start + 1, sentenceEnd(tok, start))) {
      const end = Math.min(sentenceEnd(tok, start), lead.to);
      const plain: string[] = [];
      for (let i = start; i < end; i++) plain.push(...tok.plain[i].split(/[^a-z0-9]+/).filter((word) => word.length > 0));
      const nominates = plain.findIndex((word) => /^(nominate|nominates|nominated|nominating|nomination|nominations|elect|elects|elected|election)$/.test(word));
      if (nominates < 0) continue;
      for (const candidate of offices) {
        for (let k = nominates + 1; k + candidate.office.length <= plain.length; k++) {
          if (candidate.office.every((word, offset) => plain[k + offset] === word)) said.push({ id: candidate.id, words: candidate.office.length, at: start, to: end });
        }
      }
    }
    // "Council President Pro-Tem" also says "Council President": the longer office is the one meant.
    const longest = Math.max(0, ...said.map((one) => one.words));
    const named = [...new Set(said.filter((one) => one.words === longest).map((one) => one.id))];
    // Not when something else is moved after the sentence that nominates: the roll call may be on that.
    const lastSaid = Math.max(lead.from, ...said.filter((one) => named.includes(one.id)).map((one) => one.to));
    let movedAfter = false;
    for (let i = lastSaid; i + 1 < lead.to; i++) {
      if ((tok.plain[i] === "i" && tok.plain[i + 1] === "move") || (tok.plain[i] === "motion" && tok.plain[i + 1] === "to") || (tok.plain[i] === "move" && tok.plain[i + 1] === "that")) movedAfter = true;
    }
    if (named.length === 1 && !movedAfter) {
      const where = said.find((one) => one.id === named[0]);
      add(named, "title", spanOf(words, where ? where.at : lead.from, where ? where.to : lead.to));
      notes.push("No number is said for this roll call. It is taken to be on the nomination or election on the agenda whose office was named on the floor before it.");
    }
  }

  // The clerk counts bill by bill when the vote was not the same on all of them: "9 ayes on Bills 258,
  // 259, 261, and 262. 8 ayes, 1 abstention on Bill 260." With no count for "all other bills", the
  // bills counted are the bills of the vote. Each has to be one line of the agenda, and all of them
  // one committee's group, which is also the group of the bills already tied when there are any. They
  // are added; nothing is taken away for not being counted, because a number may have been lost.
  if (announcement && !onConsent && announcement.byRef.length >= 2 && announcement.ayes === null && announcement.noes === null) {
    const counted: string[] = [];
    let each = true;
    for (const entry of announcement.byRef) {
      const digits = entry.ref.replace(/\D/g, "");
      const lines = index.fullDigits.get(digits) ?? index.suffix.get(digits) ?? spokenSuffixLines(index, digits) ?? [];
      if (lines.length !== 1 || !line(lines[0])?.fileNumber) {
        each = false;
        break;
      }
      if (!counted.includes(lines[0])) counted.push(lines[0]);
    }
    const group = each && counted.length >= 2 ? committeeSection(index, counted[0]) : null;
    if (group !== null && counted.every((lineId) => group.has(lineId)) && (items.length === 0 || items.some((existing) => group.has(existing.lineId)))) {
      const before = items.length;
      add(counted, "file-number", announcement.span);
      if (items.length > before) notes.push(`${items.slice(before).map((existing) => existing.fileNumber).join(", ")}: named in the clerk's count bill by bill, and added to the bills of this vote.`);
    }
  }

  // A committee report read out at the head of a list presents the bills after it; the vote is on them.
  // It stays only when it is all there is.
  if (items.length > 1 && items.some((existing) => existing.how !== "block-list")) {
    const bills = items.filter((existing) => {
      const agendaLine = line(existing.lineId);
      return !(agendaLine && presentsOthers(agendaLine)) || existing.how === "block-list";
    });
    if (bills.length > 0 && bills.length < items.length) {
      const dropped = items.filter((existing) => !bills.includes(existing));
      notes.push(`${dropped.map((existing) => existing.fileNumber).join(", ")} is the committee report that presents the other items; it is not listed as voted on.`);
      items = bills;
    }
  }

  // An urgency finding is made for an item that was added after the agenda was posted, and the agenda
  // marks those ("S5.6"). Items that were on the agenda from the start are not what it is on. Nor is
  // a list of items that was read out before it: the finding is on the items its own words name
  // ("the urgency finding for item S6.54 was approved"), or on the one item taken up before it.
  if (urgencyByPlace && items.length > 0) notes.push("No motion is stated here. It follows an urgency finding with only the next item named in between, and is taken to be the urgency finding for that item.");
  if (items.length > 0 && !announcedAsCalendar && urgency) {
    const late = supplementalLines(index);
    if (late.size > 0) {
      const inItsOwnWords = (span: Span) => (span.from >= lead.from && span.from < lead.to) || (announcement !== null && span.from >= announcement.span.from && span.from < announcement.span.to);
      const kept = items.filter((existing) => late.has(existing.lineId));
      const named = kept.filter((existing) => inItsOwnWords(existing.evidence));
      const lateNearby = [...kept.map((existing) => existing.lineId), ...[...namedNearby].filter((lineId) => late.has(lineId))];
      const several = new Set(lateNearby.map((lineId) => index.numberOf.get(lineId) ?? lineId)).size > 1;
      // Its own words say which items it is for, and none of them could be read: the one item taken
      // up before it is then not what they name.
      const unreadNames = !onConsent && named.length === 0 && urgencyNamesItems(rollCall.leadText, announcement ? announcement.text : "");
      items = named.length > 0 ? named : several || unreadNames ? [] : kept;
      // Its own words name its items without their dots ("the urgencies for items S542, 543, 544, and
      // 545"): those of them that were added late are what it is on.
      if (items.length === 0 && unreadNames) {
        for (const ref of traces.refs) {
          if (!ref.undotted || ref.at < lead.from || ref.at >= lead.to) continue;
          for (const lineId of ref.lineIds) if (late.has(lineId) && !items.some((existing) => existing.lineId === lineId)) items.push(item(lineId, "agenda-number", spanOf(words, ref.at, ref.to)));
        }
        // Named by its own words now, and not by what was read out before it.
        if (items.length > 0) byNearness = false;
      }
      if (items.length === 0) why.push(unreadNames ? "An urgency finding is for an item added to the agenda late. This roll call's own words say which items it is for, in a form that could not be read." : "An urgency finding is for an item added to the agenda late. This roll call's own words name none, and no one such item was taken up before it.");
    }
  }

  // The items read out before this roll call are several items of the consent calendar, and this is
  // not the motion that adopts the calendar: a motion to reorder the agenda, to suspend the rules, to
  // hear the public, made after the calendar was read out. The calendar's items are adopted together
  // by one vote only, the calendar's. One of them taken up alone can be voted on by itself.
  if (byNearness && new Set(items.filter((existing) => consent.section.includes(existing.lineId)).map((existing) => index.numberOf.get(existing.lineId) ?? existing.lineId)).size > 1) {
    why.push("The items named before this roll call are items of the consent calendar, and its words are not a motion to adopt the calendar.");
    items = [];
  }

  // A roll call counts as the calendar's vote when it decides items of the calendar, or would have,
  // had they not all been decided before it. One that ends up tied to nothing is not counted.
  if (countsAsTheCalendarsVote && (votedBefore || items.some((existing) => section.includes(existing.lineId)))) state.calendarVotes.push(rollCall.index);

  // Tied to nothing so far, and refused by nothing: its own words name an item without its dot ("For
  // item 521 to be withdrawn from the consent calendar, moved by …"). Such a number adds a tie where
  // there was none; it never takes one away or changes one.
  if (items.length === 0 && !onConsent && why.length === 0) {
    for (const ref of traces.refs) {
      if (!ref.undotted || !ref.cued || ref.at < lead.from || ref.at >= lead.to || inside(ref, notedSpans)) continue;
      add(ref.lineIds, "agenda-number", spanOf(words, ref.at, ref.to));
    }
  }

  if (items.length === 0) return null;

  // The roll call's own words name an amendment by its number or its sponsors ("roll call on Council
  // Member Watson Amendment Number 1"), and the line found is another amendment: a different number,
  // or different names. The roll call is not tied to it. A row left out can be put right; a vote
  // printed under the wrong amendment cannot.
  const said = amendmentSaid(tok, lead.from, lead.to);
  if (said) {
    for (const existing of items) {
      const titled = amendmentOfTitle(line(existing.lineId)?.title ?? "");
      if (titled && !sameAmendment(said, titled)) {
        why.push(`The roll call names amendment ${said.number ?? "?"}${said.sponsors.length > 0 ? ` of ${said.sponsors.join(", ")}` : ""}, and ${existing.fileNumber ?? "the line found"} is titled “${line(existing.lineId)?.title ?? ""}”.`);
        return null;
      }
    }
  }

  // What the motion does to each line, when it is not the passage of every one of them.
  let kind: MotionKind = motion;
  let turnedDown: TurnedDown | undefined;
  const alsoTurnsDown: { word: TurnedDown; items: LinkedItem[] }[] = [];
  if (motion === "passage" && !onConsent) {
    const motionSpan = restated !== null && rollCall.startedOver !== undefined ? rollCall.startedOver.lead : lead;
    const titleOf = (lineId: string) => line(lineId)?.title ?? "";
    const filesOf = (some: LinkedItem[]) => some.map((one) => one.fileNumber ?? one.lineId).join(", ");
    // The alternatives among this roll call's lines, as the agenda marks them: pieces that follow one
    // another on the agenda, joined by "; Or" at the end of a title or by the letter the next one
    // carries ("B) A Resolution …" has an A before it).
    const position = new Map(index.lines.map((agendaLine, at) => [agendaLine.id, at]));
    const inOrder = [...items].sort((a, b) => (position.get(a.lineId) ?? 0) - (position.get(b.lineId) ?? 0));
    const blocks: LinkedItem[][] = [];
    for (let k = 0; k + 1 < inOrder.length; k++) {
      const here = inOrder[k];
      const next = inOrder[k + 1];
      if (position.get(next.lineId) !== (position.get(here.lineId) ?? -2) + 1) continue;
      const mark = pieceMark(titleOf(next.lineId));
      if (!endsWithOr(titleOf(here.lineId)) && !(mark !== null && /^[B-Z]$/.test(mark))) continue;
      const open = blocks.find((block) => block[block.length - 1] === here);
      if (open) open.push(next);
      else blocks.push([here, next]);
    }
    // The option the motion names, and the line that carries its mark. An unmarked line straight
    // before "B)" is the A.
    const named = blocks.length > 0 ? optionNamed(`${motionWords} ${announcement ? announcement.text : ""}`) : null;
    let chosen: LinkedItem | null = null;
    if (named !== null) {
      for (const block of blocks) {
        const impliedA = named === "A" && pieceMark(titleOf(block[0].lineId)) === null && pieceMark(titleOf(block[1].lineId)) === "B" ? block[0] : undefined;
        chosen = block.find((one) => pieceMark(titleOf(one.lineId)) === named) ?? impliedA ?? chosen;
      }
    }
    // A motion to reject or deny. It is the motion voted on when no later sentence states another, or
    // when the other names the option that this one adopts: "…a motion to reject the slate. Second. On
    // the motion to adopt item two", where item two is the resolution rejecting the slate.
    const said = turnsDownIn(tok, motionSpan.from, motionSpan.to);
    if (said !== null) {
      // The item's own number as the words carry it: "5.6" is "56" there, "S8" is "s8" or "8".
      const ownNumbers = new Set(items.flatMap((one) => [plain(index.numberOf.get(one.lineId) ?? ""), plain(line(one.lineId)?.agendaNumber ?? "")]).filter((number) => number.length > 0));
      const fate = (one: LinkedItem) => becomesOf(titleOf(one.lineId), said.about, ownNumbers);
      if (!anotherMotionAfter(tok, said.at, motionSpan.to) || (chosen !== null && fate(chosen) === "adopted")) {
        const turned = items.filter((one) => fate(one) === "turned-down");
        const adopted = items.filter((one) => fate(one) === "adopted");
        const unsettled = items.filter((one) => fate(one) === "unsettled");
        const what = `to ${Object.keys(TURNS_DOWN).find((verb) => TURNS_DOWN[verb] === said.word) ?? "reject"} “${said.about.join(" ")}”`;
        if (turned.length === 0 && adopted.length === 0) {
          // What it turns down is not the item, and no title says what that does to the item. The
          // vote is stated as taken, as a step, and nothing is stated about what became of the item.
          kind = "procedural";
          notes.push(`The motion is ${what}, and the agenda does not say what that does to ${filesOf(unsettled)}. The vote is stated, and nothing is stated about what became of the item.`);
        } else {
          if (unsettled.length > 0) notes.push(`The motion is ${what}, and the agenda does not say what that does to ${filesOf(unsettled)}; nothing is stated about it from this roll call.`);
          if (adopted.length === 0) {
            items = turned;
            turnedDown = said.word;
          } else {
            items = adopted;
            if (turned.length > 0) alsoTurnsDown.push({ word: said.word, items: turned });
          }
        }
      }
    }
    // The option the motion names is the one it adopts. The item's other alternatives are not adopted
    // by it, and no member voted on them: nothing is stated about them.
    if (named !== null && kind === "passage" && turnedDown === undefined) {
      const block = chosen === null ? null : (blocks.find((candidate) => candidate.includes(chosen)) ?? null);
      const others = new Set((block ?? blocks.flat()).filter((one) => one !== chosen).map((one) => one.lineId));
      const left = items.filter((one) => others.has(one.lineId));
      if (left.length > 0) {
        items = items.filter((one) => !others.has(one.lineId));
        notes.push(
          chosen !== null
            ? `The motion adopts option ${named} of this item (${chosen.fileNumber ?? chosen.lineId}). Its other options (${filesOf(left)}) are not adopted by this roll call, and nothing is stated about them.`
            : `The motion names option ${named}, and no piece of this item carries that mark on the agenda. Nothing is stated about its alternatives (${filesOf(left)}).`,
        );
      }
    }
    if (items.length === 0 && alsoTurnsDown.length > 0) {
      items = alsoTurnsDown[0].items;
      turnedDown = alsoTurnsDown[0].word;
      alsoTurnsDown.length = 0;
    }
    if (items.length === 0) {
      why.push("The motion names an option of this item that could not be found on the agenda, and the item has nothing but alternatives.");
      return null;
    }
  }

  // Where the item reached the floor, when the roll call itself named it. An item is often named
  // again during its own debate (the motion is restated before the vote), so the debate starts where
  // the item was first taken up, as long as no other item has come up since.
  const lines = new Set(items.map((existing) => existing.lineId));
  const ours = (heading: (typeof window)[number]) => heading.lineIds.some((lineId) => lines.has(lineId));
  if (floorFrom === floorStart) {
    let takenUp: number | null = null;
    for (const heading of window) {
      if (!ours(heading)) takenUp = null;
      else if (takenUp === null) takenUp = heading.at;
    }
    if (takenUp !== null) floorFrom = Math.max(floorStart, tok.sentStart[takenUp]);
  }
  // The vote just before was a step on this same item (an urgency finding, an amendment), and no
  // other item has come up since: everything said since that vote is this item's debate.
  const sameItem = state.previous !== null && state.previous.motion !== "passage" && state.previous.items.some((existing) => lines.has(existing.lineId));
  if (sameItem && window.every(ours)) floorFrom = floorStart;
  // Lines left out in doubt. Not the ones the motion itself takes out in words that were read ("except
  // item 6.12", "continuing item 6.5"): a vote noted on one of those contradicts the motion, so a
  // number was misheard somewhere, and nothing shows where.
  const stated = new Set(items.map((existing) => existing.lineId));
  // The lines the consent motion itself continues to another day: the roll call is the vote on that too.
  const alsoPutsOff: { word: PutOff; items: LinkedItem[] }[] = [];
  if (consentMotion && motion === "passage") {
    for (const one of consentMotion.putOff) {
      const fileNumber = line(one.lineId)?.fileNumber;
      if (!fileNumber || stated.has(one.lineId) || state.decided.has(one.lineId)) continue;
      let group = alsoPutsOff.find((other) => other.word === one.word);
      if (!group) {
        group = { word: one.word, items: [] };
        alsoPutsOff.push(group);
      }
      group.items.push({ lineId: one.lineId, fileNumber, how: "agenda-number", evidence: one.evidence });
      // What somebody said earlier about this item is overtaken by the motion's own words.
      const number = index.numberOf.get(one.lineId);
      for (let k = notes.length - 1; k >= 0; k--) if (number !== undefined && notes[k].startsWith(`${number} was said to be continued`)) notes.splice(k, 1);
    }
  }
  const takenOutByTheMotion = new Set([...out.lineIds, ...(consentMotion ? consentMotion.takenOut : [])]);
  const setAside = section.filter((lineId) => !stated.has(lineId) && !state.decided.has(lineId) && !takenOutByTheMotion.has(lineId));
  return {
    motion: kind,
    ...(putOff ? { putOff } : {}),
    ...(alsoPutsOff.length > 0 ? { alsoPutsOff } : {}),
    ...(turnedDown ? { turnedDown } : {}),
    ...(alsoTurnsDown.length > 0 ? { alsoTurnsDown } : {}),
    motionText,
    items,
    floorFrom,
    notes,
    ...(setAside.length > 0 ? { setAside } : {}),
  };
}

/** Record a link so later roll calls know what has been decided and what was on the floor. */
export function rememberLink(state: State, link: Link | null): void {
  state.previous = link;
  if (link && link.motion === "passage") for (const existing of link.items) state.decided.add(existing.lineId);
  // A line the motion turned down has been decided too.
  for (const also of link?.alsoTurnsDown ?? []) for (const existing of also.items) state.decided.add(existing.lineId);
}
