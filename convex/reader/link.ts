// Tying a roll call to the agenda lines it was on.
//
// In order of trust: the item named in the words that introduce the roll call ("roll call on Council
// Bill 26-1762"), the item named in the announcement ("Council Bill 26-1762 has been ordered
// published"), a list of numbers read into the motion (a block vote), the consent calendar, and
// last the item the meeting most recently took up. A roll call none of these reach is left unlinked.

import type { AgendaLine, LinkHow, MotionKind, RollCall, Span } from "./types";
import { findHeadings, findReadings, findRefs, presentsOthers, sectionLines, type AgendaIndex, type Heading, type Ref } from "./agenda";
import { resultIn } from "./announcement";
import { cleanNumber, readItemList } from "./noted";
import { isNumeric, sentenceEnd, spanOf, textOf, type Tokens } from "./text";

export type LinkedItem = { lineId: string; fileNumber: string | null; how: LinkHow; evidence: Span };

export type Link = {
  motion: MotionKind;
  motionText: string;
  items: LinkedItem[];
  /** Where this item reached the floor: the start of the debate that ends at the roll call. */
  floorFrom: number;
  notes: string[];
};

/** Everything about the agenda's traces in one transcript, found once per meeting. */
export type AgendaTraces = { refs: Ref[]; headings: Heading[] };

export function traceAgenda(tok: Tokens, index: AgendaIndex): AgendaTraces {
  const refs = findRefs(tok, index, 0, tok.words.length);
  const headings = findHeadings(tok, index, refs, findReadings(tok, index));
  return { refs, headings };
}

const DOC_WORDS = new Set(["bill", "bills", "resolution", "resolutions", "ordinance", "ordinances", "proclamation", "proclamations", "item", "items"]);

/** A document word earlier in the same sentence: "Proclamation 26— I'm going to say 1900 has been adopted." */
function docWordBefore(tok: Tokens, at: number): boolean {
  for (let i = at - 1; i >= tok.sentStart[at]; i--) if (DOC_WORDS.has(tok.plain[i])) return true;
  return false;
}

function inside(ref: Ref, spans: Span[]): boolean {
  return spans.some((span) => ref.at >= span.from && ref.at < span.to);
}

/** The motion's kind, from the words that state it and the words that announce its result. */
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
    /\bscheduling (motion|request)\b/,
    /\b(motion|move|moves|moved|moving) (to|for) ([a-z]+ ){0,4}(adjourn|recess|postpone|reconsider|table|continue|refer|extend)\b/,
    /\bcall(ing)? (for )?the (previous )?question\b/,
    /\bprevious question\b/,
    /\b(approve|adopt|amend|modify|reorder) the agenda\b/,
    /\bmodifications? to the agenda\b/,
    /\b(enter|go|move|adjourn) into (closed|executive) session\b/,
    /\bexcus(e|ing) (the )?(absence|absences)\b/,
  ];
  if (procedural.some((pattern) => pattern.test(lead))) return "procedural";
  // Opening a hearing is a step on the way; closing it together with adopting the item is the decision.
  if (/\bopen(ing)? (the|a|this) (public )?hearing\b/.test(lead) && !/\b(close|adopt|approve|pass)\b/.test(lead.slice(lead.search(/\bopen(ing)? (the|a|this) (public )?hearing\b/)))) {
    return "procedural";
  }
  return "passage";
}

/** A run of file numbers read into a motion: "...in a block for the following items: all of Series 26, 1830, 1785, ..." */
function findBlockList(tok: Tokens, index: AgendaIndex, from: number, to: number): { items: { lineId: string; at: number }[]; from: number; to: number; unknown: string[] } | null {
  let best: { numbers: { at: number; digits: string }[]; prefix: string | null } | null = null;
  let run: { at: number; digits: string }[] = [];
  let prefix: string | null = null;
  const close = () => {
    if (run.length >= 4) best = { numbers: run, prefix };
    run = [];
    prefix = null;
  };
  for (let i = from; i < to; i++) {
    const raw = tok.words[i].w;
    if (isNumeric(raw)) {
      const number = cleanNumber(raw);
      // A bare number ("1830") or a whole file number ("26-1830").
      if (/^\d{3,6}$/.test(number) || /^\d{2,4}[-–]\d{2,5}$/.test(number)) {
        if (run.length === 0 && i >= 2 && /^\d{1,2}$/.test(cleanNumber(tok.words[i - 1].w)) && tok.plain[i - 2] === "series") {
          prefix = cleanNumber(tok.words[i - 1].w);
        }
        run.push({ at: i, digits: number.replace(/\D/g, "") });
        continue;
      }
    }
    if (run.length > 0 && (tok.plain[i] === "and" || tok.plain[i] === "or")) continue;
    close();
  }
  close();
  if (best === null) return null;
  const chosen: { numbers: { at: number; digits: string }[]; prefix: string | null } = best;
  const items: { lineId: string; at: number }[] = [];
  const unknown: string[] = [];
  for (const number of chosen.numbers) {
    let lines = index.fullDigits.get(number.digits);
    if (!lines && chosen.prefix !== null) lines = index.fullDigits.get(chosen.prefix + number.digits);
    if (!lines) {
      const bySuffix = index.suffix.get(number.digits);
      if (bySuffix && bySuffix.length === 1) lines = bySuffix;
    }
    if (!lines) {
      if (!unknown.includes(number.digits)) unknown.push(number.digits);
      continue;
    }
    for (const lineId of lines) if (!items.some((item) => item.lineId === lineId)) items.push({ lineId, at: number.at });
  }
  if (items.length < 3 || items.length < chosen.numbers.length * 0.6) return null;
  return { items, from: chosen.numbers[0].at, to: chosen.numbers[chosen.numbers.length - 1].at + 1, unknown };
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

/** Headings further apart than this, in words, are not one reading of a list of items. */
const RUN_GAP = 160;

type State = {
  /** Lines already decided by a vote on the item itself. */
  decided: Set<string>;
  /** The link of the roll call just before, when that was a vote. */
  previous: Link | null;
};

export function newLinkState(): State {
  return { decided: new Set(), previous: null };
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
  const refsBetween = (from: number, to: number) => traces.refs.filter((ref) => ref.at >= from && ref.at < to);
  const motion = motionKind(rollCall.leadText, announcement ? announcement.text : "");

  let items: LinkedItem[] = [];
  let motionText = rollCall.leadText;
  let floorFrom = floorStart;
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
  const onConsent = /\bconsent (calendar|agenda)\b/i.test(rollCall.leadText);
  const partialSpans = (rollCall.partialNotes ?? []).map((note) => note.evidence);
  const notedSpans = [...rollCall.exceptions.map((exception) => exception.evidence), ...partialSpans, ...out.spans];
  if (onConsent) {
    // Every item number in a motion on the consent calendar qualifies it: a vote noted on an item, or an
    // item left out. One that is neither was said for a reason the words no longer show.
    const loose = refsBetween(lead.from, lead.to).filter((ref) => !inside(ref, notedSpans));
    if (loose.length > 0) {
      why.push(`The motion names ${loose.map((ref) => textOf(words, ref.at, ref.to)).join(", ")} in words that could not be read as a noted vote or an item left out.`);
      return null;
    }
  }
  const leadRefs = onConsent
    ? []
    : refsBetween(lead.from, lead.to).filter((ref) => ref.lineIds.length > 0 && !inside(ref, notedSpans) && (ref.kind === "file" ? ref.whole || ref.cued || docWordBefore(tok, ref.at) : ref.cued));
  // In the announcement the item is the subject of the result: "Council Bill 26-1762 has been ordered
  // published". A number after the result words belongs to whatever comes next.
  const subjectOfResult = (ref: Ref): boolean => {
    const outcome = resultIn(tok, tok.sentStart[ref.at], Math.min(sentenceEnd(tok, ref.at), tok.words.length));
    return outcome !== null && ref.at < outcome.at;
  };
  // A number inside a vote noted after the roll call says how someone voted, here too.
  const announcedRefs =
    announcement && announcement.byRef.length === 0
      ? refsBetween(announcement.span.from, announcement.span.to).filter((ref) => ref.lineIds.length > 0 && !inside(ref, notedSpans) && subjectOfResult(ref) && (ref.kind === "file" ? ref.whole || ref.cued || docWordBefore(tok, ref.at) : ref.cued))
      : [];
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
    }
    for (const ref of use) add(ref.lineIds, ref.kind === "agenda" ? "agenda-number" : "file-number", spanOf(words, ref.at, ref.to));
  }

  // 2. A list of numbers read into the motion just before the roll call. Not the numbers of a note
  //    whose members could not be read: they say what somebody voted differently on, not what the motion is.
  if (items.length === 0) {
    const block = findBlockList(tok, index, Math.max(floorStart, lead.from - 260), lead.to);
    if (block && block.to >= lead.from - 60 && !partialSpans.some((span) => block.from < span.to && block.to > span.from)) {
      for (const entry of block.items) add([entry.lineId], "block-list", spanOf(words, entry.at, entry.at + 1));
      for (const number of block.unknown) notes.push(`${number} was read in the list of items but is not on the agenda.`);
      const start = tok.sentStart[block.from];
      motionText = textOf(words, start, Math.min(sentenceEnd(tok, block.to - 1), lead.to));
      floorFrom = Math.max(floorStart, start);
    }
  }

  const window = traces.headings.filter((heading) => heading.at >= floorStart && heading.at < lead.from);

  // 3. The consent calendar: every item under that heading of the agenda, as the clerk read them out.
  if (items.length === 0 && onConsent) {
    // The agenda heading for the consent calendar: the line that says "consent" and has the most items under it.
    let section: string[] = [];
    for (const candidate of index.lines) {
      if (candidate.fileNumber || !/consent/i.test(candidate.title)) continue;
      const under = sectionLines(index, candidate);
      if (under.length > section.length) section = under;
    }
    if (section.length > 0) {
      const read = window.filter((heading) => heading.lineIds.length > 0 && heading.lineIds.every((lineId) => section.includes(lineId)));
      const at = rollCall.leadText.toLowerCase().search(/\bconsent (calendar|agenda)\b/);
      const said = spanOf(words, lead.from, lead.to);
      if (read.length >= 3) {
        for (const heading of read) if (!heading.dispensed) add(heading.lineIds, heading.how, spanOf(words, heading.at, heading.to));
        const skipped = read.filter((heading) => heading.dispensed).flatMap((heading) => heading.lineIds);
        items = items.filter((existing) => !skipped.includes(existing.lineId));
        floorFrom = Math.max(floorStart, read[0].at);
      } else if (at >= 0) {
        add(section, "section", said);
      }
      const before = items.length;
      items = items.filter((existing) => !state.decided.has(existing.lineId));
      if (items.length < before) notes.push(`${before - items.length} consent items had already been voted on and are left out.`);
      items = items.filter((existing) => !out.lineIds.includes(existing.lineId));
    }
  }

  // 4. The item the meeting most recently took up. Not for a motion on the consent calendar: if its
  //    items could not be made out, one item mentioned nearby is not the calendar.
  if (items.length === 0 && !onConsent && window.length > 0) {
    let pick = -1;
    for (let i = window.length - 1; i >= 0; i--) {
      if (window[i].strength >= 1) {
        pick = i;
        break;
      }
    }
    if (pick < 0) {
      // Numbers that only open a sentence count when there is a run of them: a list being read out.
      let i = window.length - 1;
      while (i > 0 && window[i].at - window[i - 1].at <= RUN_GAP) i--;
      if (window.length - i >= 3) pick = window.length - 1;
    }
    if (pick >= 0 && window[pick].lineIds.length > 0) {
      let first = pick;
      let last = pick;
      while (first > 0 && window[first].at - window[first - 1].at <= RUN_GAP && window[first - 1].lineIds.length > 0) first--;
      while (last + 1 < window.length && window[last + 1].at - window[last].at <= RUN_GAP && window[last + 1].lineIds.length > 0) last++;
      // Two headings close together may be two separate items; three or more are a list read as one batch.
      const run = last - first + 1 >= 3 ? window.slice(first, last + 1) : [window[pick]];
      for (const heading of run) if (!heading.dispensed) add(heading.lineIds, heading.how, spanOf(words, heading.at, heading.to));
      floorFrom = Math.max(floorStart, run[0].at);
    }
  }

  // 5. A step on the same item as the roll call just before: an amendment, then the bill; opening a hearing, then the vote.
  if (items.length === 0 && !onConsent && window.length === 0 && state.previous && state.previous.motion !== "passage") {
    items = state.previous.items.map((existing) => ({ ...existing }));
    notes.push("No item is named here; it is taken to be on the same item as the roll call before it.");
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

  if (items.length === 0) return null;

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
  return { motion, motionText, items, floorFrom, notes };
}

/** Record a link so later roll calls know what has been decided and what was on the floor. */
export function rememberLink(state: State, link: Link | null): void {
  state.previous = link;
  if (link && link.motion === "passage") for (const existing of link.items) state.decided.add(existing.lineId);
}
