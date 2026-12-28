// Reading a whole meeting: every roll call, and for each vote the decisions it made.

import type { AgendaLine, Decision, DecisionsExport, Member, Reading, RollCall, Word } from "./types";
import { indexAgenda, type AgendaIndex } from "./agenda";
import { buildDecisions, partialNoteRefusals } from "./decide";
import { linkRollCall, newLinkState, rememberLink, traceAgenda, type AgendaTraces, type Link } from "./link";
import { analyse, type Analysis } from "./rollcalls";

/** Where the roll call before this one ended, announcement included: the earliest the next item's debate can start. */
export function floorStartOf(rollCalls: RollCall[], index: number): number {
  if (index === 0) return 0;
  const previous = rollCalls[index - 1];
  return previous.announcement ? Math.max(previous.span.to, previous.announcement.span.to) : previous.span.to;
}

export type MeetingWork = {
  analysis: Analysis;
  index: AgendaIndex;
  traces: AgendaTraces;
  links: (Link | null)[];
  reading: Reading;
};

/** Read a meeting and keep the working parts, for code that checks a proposed link afterwards. */
export function workOn(words: Word[], roster: Member[], agenda: AgendaLine[]): MeetingWork {
  const analysis = analyse(words, roster);
  const index = indexAgenda(agenda);
  const traces = traceAgenda(analysis.tok, index);
  const state = newLinkState();
  const links: (Link | null)[] = [];
  const decisions: Decision[] = [];
  const unlinked: number[] = [];
  const extra: string[][] = analysis.rollCalls.map(() => []);
  for (const rollCall of analysis.rollCalls) {
    if (rollCall.kind !== "vote") {
      links.push(null);
      // The opening roll call: the words hold the meeting from its start (link.ts, unnamedInThePart).
      state.opened = true;
      continue;
    }
    const why: string[] = [];
    const found = linkRollCall(analysis.tok, index, traces, rollCall, floorStartOf(analysis.rollCalls, rollCall.index), state, why);
    // A motion that notes someone's vote in words code could not read is not decided by code: a member
    // voted differently on something, and stating everyone's vote as answered would misstate theirs.
    // A note that names its items and not its members is carried on those items alone (decide.ts), as
    // long as each of them is an item of this vote. Otherwise it stops the roll call like any other
    // note that could not be read.
    const unread = (rollCall.unreadNotes ?? []).length > 0;
    const refusals = found && !unread ? partialNoteRefusals(index, words, rollCall, found.items) : [];
    const refused = unread || refusals.length > 0;
    const link = refused ? null : found;
    links.push(link);
    rememberLink(state, found);
    if (!link) {
      unlinked.push(rollCall.index);
      extra[rollCall.index].push(refused ? "No decisions are made from this roll call, because its motion notes a vote that could not be read." : "This roll call could not be tied to an agenda line.");
      for (const reason of refusals) extra[rollCall.index].push(reason);
      for (const reason of why) extra[rollCall.index].push(reason);
      continue;
    }
    const built = buildDecisions(analysis, index, rollCall, link);
    for (const decision of built.decisions) decisions.push(decision);
    for (const note of built.notes) extra[rollCall.index].push(note);
  }
  const rollCalls = analysis.rollCalls.map((rollCall) => (extra[rollCall.index].length > 0 ? { ...rollCall, problems: [...rollCall.problems, ...extra[rollCall.index]] } : rollCall));
  return { analysis, index, traces, links, reading: { rollCalls, decisions, unlinked } };
}

/**
 * Read a meeting: the roll calls, and for each vote roll call the agenda lines it was on, the kind of
 * motion, every member's vote, the tally, the announced count, the result and the checks. Vote roll
 * calls that cannot be tied to an agenda line are listed in `unlinked`.
 */
export function readMeeting(words: Word[], roster: Member[], agenda: AgendaLine[]): Reading {
  return workOn(words, roster, agenda).reading;
}

/** The reading in the shape the scorer and the app's comparison with the clerk's record take. */
export function toExport(meetingKey: string, reading: Reading): DecisionsExport {
  return {
    meetingKey,
    decisions: reading.decisions.map((decision) => {
      const fileNumbers: string[] = [];
      for (const item of decision.items) if (item.fileNumber && !fileNumbers.includes(item.fileNumber)) fileNumbers.push(item.fileNumber);
      const rollCall = reading.rollCalls.find((candidate) => candidate.index === decision.rollCall);
      return {
        atMs: rollCall ? rollCall.span.startMs : 0,
        kind: decision.kind,
        motion: decision.motion,
        fileNumbers,
        lineIds: decision.items.map((item) => item.lineId),
        result: decision.result,
        votes: decision.votes.map((vote) => ({ memberId: vote.memberId, vote: vote.vote })),
      };
    }),
  };
}
