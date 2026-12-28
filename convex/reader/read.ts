// Reading a whole meeting: every roll call, and for each vote the decisions it made.

import type { AgendaLine, Answer, Decision, DecisionsExport, Member, Reading, RollCall, Word } from "./types";
import { indexAgenda, type AgendaIndex } from "./agenda";
import { consentHeading } from "./consent";
import { buildDecisions, partialNoteRefusals, tallyOf } from "./decide";
import { linkRollCall, newLinkState, rememberLink, traceAgenda, type AgendaTraces, type Link } from "./link";
import { sameKind } from "./noted";
import { analyse, type Analysis } from "./rollcalls";
import { clock } from "./text";

/** Where the roll call before this one ended, announcement included: the earliest the next item's debate can start. */
export function floorStartOf(rollCalls: RollCall[], index: number): number {
  if (index === 0) return 0;
  const previous = rollCalls[index - 1];
  return previous.announcement ? Math.max(previous.span.to, previous.announcement.span.to) : previous.span.to;
}

/** Why a roll call is read although somebody said beforehand, naming nobody, that they would abstain. */
export const ABSTENTION_HEARD =
  "Before this roll call somebody said they would abstain, in words that name nobody. The roll call is on one item, an abstention was heard in it, and the clerk's count is met by the answers heard, so the votes are stated as they were answered.";

const ABSTAINS = /\b(abstain|abstains|abstaining|abstention|abstentions|recuse|recused|recusing|recusal)\b/i;

/**
 * Whether the only notes of a vote that could not be read are remarks that somebody will abstain,
 * and the roll call carries the abstention itself. A member says, in the debate, "I'm going to have
 * to abstain", naming nobody and no item (Denver 12639, 0:20:10); then answers "abstain" to her name.
 * That holds when the roll call is on one item, so that the remark cannot be about one of several;
 * the remark has no number in it; an abstention or a recusal is heard in the roll call; and the count
 * the clerk announced is met exactly by the answers heard, so that no vote is left for the count to
 * place and none is one too many.
 */
function abstentionHeard(words: Word[], rollCall: RollCall, items: number): boolean {
  const notes = rollCall.unreadNotes ?? [];
  if (notes.length === 0 || items !== 1) return false;
  for (const span of notes) {
    const text = words
      .slice(span.from, span.to)
      .map((word) => word.w)
      .join(" ");
    if (!ABSTAINS.test(text) || /\d/.test(text)) return false;
  }
  const heard = (answer: Answer) => rollCall.calls.filter((call) => call.answer === answer && call.settledBy === "heard").length;
  if (heard("abstain") + heard("recused") === 0) return false;
  const announced = rollCall.announcement;
  if (!announced || (announced.ayes === null && announced.noes === null)) return false;
  return (announced.ayes === null ? heard("aye") === 0 : announced.ayes === heard("aye")) && (announced.noes === null ? heard("no") === 0 : announced.noes === heard("no"));
}

/** Why a tied roll call is refused whole over a note that names neither a member nor an item that could be read. */
export const NOTHING_NARROWER_UNREAD = "A vote is noted here and the words name neither whose it is nor an item that could be read. Any member's vote on any item of this roll call may be the one meant, so nothing narrower than the whole roll call is safe to leave out.";
/** Why a tied roll call is refused whole over a note on a number that is not one of its items. */
export const NOTHING_NARROWER_MISHEARD = "A vote is noted here on a number that is not one of this roll call's items, with no member it can be given to. The number may have been misheard, and the item it stands for may be any of them, so nothing narrower than the whole roll call is safe to leave out.";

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
  // First, what each vote roll call is on.
  const found: (Link | null)[] = [];
  const whys: string[][] = [];
  for (const rollCall of analysis.rollCalls) {
    const why: string[] = [];
    const link = rollCall.kind === "vote" ? linkRollCall(analysis.tok, index, traces, rollCall, floorStartOf(analysis.rollCalls, rollCall.index), state, why) : null;
    if (rollCall.kind === "vote") rememberLink(state, link);
    // The opening roll call: the words hold the meeting from its start (link.ts, unnamedInThePart).
    else state.opened = true;
    found.push(link);
    whys.push(why);
  }
  // A consent calendar is voted on once. When two roll calls of a meeting are each read as its vote,
  // one of them is something else, and the words do not say which. Nothing is refused whole: after
  // the decisions are built (below), a member's vote on the calendar is stated only where every one of
  // those roll calls gives that member the same vote.
  const twice = state.calendarVotes.length > 1 ? state.calendarVotes : [];
  for (const rollCall of analysis.rollCalls) {
    if (rollCall.kind !== "vote") {
      links.push(null);
      continue;
    }
    const why = whys[rollCall.index];
    const linked = found[rollCall.index];
    // A motion that notes someone's vote in words code could not read is not decided by code: a member
    // voted differently on something, and stating everyone's vote as answered would misstate theirs.
    // A note that names its items and not its members is carried on those items alone (decide.ts), as
    // long as each of them is an item of this vote. Otherwise it stops the roll call like any other
    // note that could not be read.
    // Not when all the note says is that somebody will abstain, and the roll call itself carries it
    // (abstentionHeard).
    const carried = linked !== null && abstentionHeard(words, rollCall, linked.items.length);
    const unread = (rollCall.unreadNotes ?? []).length > 0 && !carried;
    const refusals = linked && !unread ? partialNoteRefusals(index, words, rollCall, linked.items, linked.setAside ?? []) : [];
    const refused = unread || refusals.length > 0;
    if (carried && !refused) extra[rollCall.index].push(ABSTENTION_HEARD);
    const link = refused ? null : linked;
    links.push(link);
    if (!link) {
      unlinked.push(rollCall.index);
      extra[rollCall.index].push(refused ? "No decisions are made from this roll call, because its motion notes a vote that could not be read." : "This roll call could not be tied to an agenda line.");
      for (const reason of refusals) extra[rollCall.index].push(reason);
      // A roll call that is tied to its lines is refused whole only when the doubt names neither a
      // member nor an item of it. Then no narrower blank is safe, and the roll call says why.
      if (linked !== null && unread) extra[rollCall.index].push(NOTHING_NARROWER_UNREAD);
      if (linked !== null && !unread && refusals.length > 0) extra[rollCall.index].push(NOTHING_NARROWER_MISHEARD);
      for (const reason of why) extra[rollCall.index].push(reason);
      continue;
    }
    const built = buildDecisions(analysis, index, rollCall, link);
    for (const decision of built.decisions) decisions.push(decision);
    for (const note of built.notes) extra[rollCall.index].push(note);
  }
  if (twice.length > 1) {
    const section = new Set(consentHeading(index).section);
    const at = (rollCall: number) => clock(analysis.rollCalls[rollCall].span.startMs);
    for (const decision of decisions) {
      if (!twice.includes(decision.rollCall) || !decision.items.some((item) => section.has(item.lineId))) continue;
      const others = twice.filter((other) => other !== decision.rollCall);
      let changed = false;
      const votes = decision.votes.map((vote, m) => {
        if (vote.vote === null) return vote;
        const stated = vote.vote;
        // The other roll call's answer for this member, as it was settled for the roll call as a whole.
        const differing = others.find((other) => {
          const theirs = analysis.settled[other][m].vote;
          return theirs === null || !sameKind(theirs, stated);
        });
        if (differing === undefined) return vote;
        changed = true;
        const theirs = analysis.settled[differing][m].vote;
        return {
          ...vote,
          vote: null,
          settledBy: null,
          blankReason: `Two roll calls of this meeting, at ${at(decision.rollCall)} and at ${at(differing)}, were each read as the vote on the consent calendar, and they do not give this member the same vote (“${stated}” in this one, ${theirs === null ? "none that could be stated" : `“${theirs}”`} in the other). A calendar is voted on once, so one of the two is something else. Listen at ${at(decision.rollCall)}.`,
        };
      });
      if (!changed) continue;
      decision.votes = votes;
      decision.tally = tallyOf(votes);
      decision.checks = { ...decision.checks, matchesAnnouncement: null };
    }
    for (const rollCall of twice) {
      const others = twice.filter((other) => other !== rollCall).map(at);
      extra[rollCall].push(`This roll call and the one at ${others.join(" and at ")} were each read as the vote on the consent calendar. A calendar is voted on once, so one of them is something else. A member's vote on the calendar is stated only where they give that member the same vote.`);
    }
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

/**
 * What a decision did, in one word, for anything that shows it. A motion that put the item off or
 * turned it down, and carried, says what became of the item ("continued", "rejected"), never
 * "passed": the item did not pass. One that lost says "not continued", "not rejected". Null when no
 * result was read.
 */
export function outcomeWord(decision: Pick<Decision, "result" | "putOff" | "turnedDown">): string | null {
  if (decision.result === null) return null;
  const became = decision.putOff ?? decision.turnedDown;
  if (!became) return decision.result;
  return decision.result === "passed" ? became : `not ${became}`;
}

/**
 * Whether a decision says that its items passed. It does when it is the item's own motion or an
 * amendment, no word says that something else became of the items, and the motion carried: by the
 * result that was announced, or, when none was read, by more ayes than noes among the votes heard.
 * This is what a flyer stamps as passed, and what the scorer holds against a clerk's record that says
 * the item was continued, withdrawn or not adopted at that vote.
 */
export function saysPassed(decision: { motion: Decision["motion"]; putOff?: Decision["putOff"]; turnedDown?: Decision["turnedDown"]; result: Decision["result"]; votes: { vote: Decision["votes"][number]["vote"] }[] }): boolean {
  if (decision.motion === "procedural" || decision.putOff !== undefined || decision.turnedDown !== undefined) return false;
  if (decision.result !== null) return decision.result === "passed";
  const count = (answer: string) => decision.votes.filter((vote) => vote.vote === answer).length;
  return count("aye") > count("no");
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
        ...(decision.putOff ? { putOff: decision.putOff } : {}),
        ...(decision.turnedDown ? { turnedDown: decision.turnedDown } : {}),
        fileNumbers,
        lineIds: decision.items.map((item) => item.lineId),
        result: decision.result,
        votes: decision.votes.map((vote) => ({ memberId: vote.memberId, vote: vote.vote })),
      };
    }),
  };
}
