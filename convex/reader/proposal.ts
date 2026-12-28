// Checking a model's suggestion for what a roll call was on.
//
// A model may read free-form motion text better than code can, so it is allowed to propose which
// agenda lines a roll call was on and which members voted differently on some of them. Nothing in a
// proposal is taken on trust. Every agenda line needs evidence in the words near that roll call, and
// every exception has to be stated in the words in a form code can read: the member, the answer and
// the item together. A proposal with any part that cannot be shown is rejected whole.

import type { AgendaLine, Answer, Decision, Exception, LinkHow, LinkProposal, Member, Reading, RollCall, Span, Word } from "./types";
import { findReadings, type AgendaIndex } from "./agenda";
import { notedAnswer } from "./answers";
import { buildDecisions, resolveRef } from "./decide";
import type { Link, LinkedItem } from "./link";
import { readItemList, readNoted } from "./noted";
import { floorStartOf, workOn } from "./read";
import { clock, isNumeric, sentenceEnd, spanOf, type Tokens } from "./text";
import { findTurns } from "./turns";

/** How far past the announcement a procedural vote's item may be named: "…to open the public hearing. [vote] I will now read the item…" */
const LOOK_AHEAD = 80;

/** Answers that count as the same statement when checking an exception. */
function sameStatement(a: Answer, b: Answer): boolean {
  const kind = (answer: Answer) => (answer === "recused" ? "abstain" : answer === "excused" ? "absent" : answer);
  return kind(a) === kind(b);
}

/** Evidence that one agenda line was spoken of between `from` and `to`. */
function evidenceForLine(tok: Tokens, index: AgendaIndex, refs: { at: number; to: number; kind: "file" | "agenda"; lineIds: string[]; whole: boolean; cued: boolean }[], readings: { lineId: string; from: number; to: number }[], lineId: string, from: number, to: number): { how: LinkHow; span: Span } | null {
  // Latest mention wins: it is the one nearest the roll call.
  let found: { how: LinkHow; span: Span; at: number } | null = null;
  for (const ref of refs) {
    if (ref.at < from || ref.at >= to || !ref.lineIds.includes(lineId)) continue;
    if (!found || ref.at > found.at) found = { how: ref.kind === "agenda" ? "agenda-number" : "file-number", span: spanOf(tok.words, ref.at, ref.to), at: ref.at };
  }
  if (found) return { how: found.how, span: found.span };
  const item = index.numberOf.get(lineId);
  for (const reading of readings) {
    if (reading.from < from || reading.from >= to) continue;
    const sameItem = reading.lineId === lineId || (item !== undefined && index.numberOf.get(reading.lineId) === item);
    if (sameItem && (!found || reading.from > found.at)) found = { how: "read-aloud", span: spanOf(tok.words, reading.from, reading.to), at: reading.from };
  }
  return found ? { how: found.how, span: found.span } : null;
}

/**
 * Check a proposed link against the words. Returns the decisions it would make when every part holds;
 * otherwise `ok: false` with the reason for each part that could not be shown.
 */
export function checkLinkProposal(
  words: Word[],
  roster: Member[],
  agenda: AgendaLine[],
  reading: Reading,
  proposal: LinkProposal,
): { ok: boolean; decisions: Decision[]; reasons: string[] } {
  const reasons: string[] = [];
  const work = workOn(words, roster, agenda);
  const { analysis, index, traces } = work;
  const tok = analysis.tok;
  const rollCall: RollCall | undefined = analysis.rollCalls.find((candidate) => candidate.index === proposal.rollCall);
  const known = reading.rollCalls.find((candidate) => candidate.index === proposal.rollCall);
  if (!rollCall || !known || known.span.from !== rollCall.span.from) {
    return { ok: false, decisions: [], reasons: [`There is no roll call ${proposal.rollCall} in this reading of the meeting.`] };
  }
  if (rollCall.kind !== "vote") return { ok: false, decisions: [], reasons: [`Roll call ${proposal.rollCall} is an attendance call, not a vote.`] };
  if (proposal.lineIds.length === 0) return { ok: false, decisions: [], reasons: ["The proposal names no agenda line."] };
  // The same holds for a note code read only as far as its items. Code carries such a note by itself
  // when it can tie the roll call to its items; a model's suggestion is not taken for that.
  if ((rollCall.unreadNotes ?? []).length > 0 || (rollCall.partialNotes ?? []).length > 0) {
    return { ok: false, decisions: [], reasons: ["The motion notes a vote in words code could not read, so nobody's vote on it can be stated from the roll call alone."] };
  }

  // Where evidence may lie: from the end of the roll call before this one to the end of this one's
  // announcement. For a procedural step the item may be named just after it.
  const from = floorStartOf(analysis.rollCalls, rollCall.index);
  const announced = rollCall.announcement ? Math.max(rollCall.span.to, rollCall.announcement.span.to) : rollCall.span.to;
  const next = analysis.rollCalls.find((candidate) => candidate.index === rollCall.index + 1);
  const ceiling = next ? next.lead.from : words.length;
  const to = proposal.motion === "procedural" ? Math.min(Math.max(announced, ceiling), announced + LOOK_AHEAD) : announced;
  const between = `between ${clock(words[Math.min(from, words.length - 1)].s)} and ${clock(words[Math.max(0, Math.min(to, words.length) - 1)].e)}`;

  // 1. Every proposed line is heard near the roll call.
  const readings = findReadings(tok, index);
  const items: LinkedItem[] = [];
  for (const lineId of proposal.lineIds) {
    const line = index.byId.get(lineId);
    if (!line) {
      reasons.push(`Agenda line ${lineId} is not on this meeting's agenda.`);
      continue;
    }
    if (!line.fileNumber) {
      reasons.push(`Agenda line ${lineId} (“${line.title.slice(0, 60)}”) is a heading, not an item that can be voted on.`);
      continue;
    }
    if (items.some((item) => item.lineId === lineId)) continue;
    const evidence = evidenceForLine(tok, index, traces.refs, readings, lineId, from, to);
    if (!evidence) {
      reasons.push(`${line.fileNumber}: its file number, its agenda number and its title are all unheard ${between}.`);
      continue;
    }
    items.push({ lineId, fileNumber: line.fileNumber, how: evidence.how, evidence: evidence.span });
  }

  // 2. Every proposed exception is stated in the words: by the clerk or chair naming the member, or by
  //    the member in their own turn or their own answer.
  const units = items.map((item) => ({ key: index.numberOf.get(item.lineId) ?? `line:${item.lineId}`, items: [item] }));
  const merged: { key: string; items: LinkedItem[] }[] = [];
  for (const unit of units) {
    const same = merged.find((other) => other.key === unit.key);
    if (same) same.items.push(unit.items[0]);
    else merged.push(unit);
  }
  const noted = readNoted(tok, analysis.names, from, rollCall.span.from);
  const own: Exception[] = rollCall.calls.flatMap((call) => call.exceptions);
  const turns = proposal.exceptions.length > 0 ? findTurns(words, roster, spanOf(words, from, rollCall.lead.from)) : [];
  const accepted: Exception[] = [];
  for (const exception of proposal.exceptions) {
    const member = roster.find((candidate) => candidate.id === exception.memberId);
    if (!member) {
      reasons.push(`An exception names “${exception.memberId}”, who is not on the roster.`);
      continue;
    }
    if (exception.refs.length === 0) {
      reasons.push(`The exception for ${member.lastName} names no item.`);
      continue;
    }
    for (const ref of exception.refs) {
      const where = resolveRef(index, merged, ref);
      if (typeof where === "string") {
        reasons.push(`The exception for ${member.lastName} is on “${ref}”, which is not one of the proposed agenda lines.`);
        continue;
      }
      const unitKey = where.unit.key;
      const names = (candidate: Exception) => candidate.memberId === member.id && sameStatement(candidate.answer, exception.answer) && candidate.refs.some((spoken) => {
        const there = resolveRef(index, merged, spoken);
        return typeof there !== "string" && there.unit.key === unitKey;
      });
      const stated = noted.find(names) ?? own.find(names);
      if (stated) {
        if (!accepted.some((existing) => existing.memberId === member.id && existing.refs.includes(ref))) accepted.push({ ...stated, answer: exception.answer, refs: [ref] });
        continue;
      }
      // The member's own words while they had the floor: "I'll be voting no on 1123 and 1124."
      let said: Span | null = null;
      for (const turn of turns) {
        if (turn.memberId !== member.id || said) continue;
        for (let s = turn.span.from; s < turn.span.to && !said; s = sentenceEnd(tok, s)) {
          const e = Math.min(sentenceEnd(tok, s), turn.span.to);
          let answerAt = -1;
          for (let i = s; i < e; i++) {
            const answer = notedAnswer(tok.plain[i]);
            if (answer !== null && sameStatement(answer, exception.answer)) answerAt = i;
          }
          if (answerAt < 0) continue;
          for (let i = s; i < e; i++) {
            if (!isNumeric(words[i].w)) continue;
            const spoken = readItemList(tok, i, e).refs;
            const hit = spoken.some((candidate) => {
              const there = resolveRef(index, merged, candidate);
              return typeof there !== "string" && there.unit.key === unitKey;
            });
            if (hit && Math.abs(i - answerAt) <= 12) said = spanOf(words, s, e);
          }
        }
      }
      if (said) {
        accepted.push({ memberId: member.id, answer: exception.answer, refs: [ref], evidence: said, saidBy: "member" });
        continue;
      }
      reasons.push(`No statement that ${member.lastName} voted “${exception.answer}” on ${ref} is heard ${between}: neither noted by the clerk or chair with the member's name, nor said by the member in their own turn or answer.`);
    }
  }

  if (reasons.length > 0) return { ok: false, decisions: [], reasons };

  // 3. Everything holds: build the decisions the same way as for a link code found by itself. What code
  //    read in the roll call itself (a member's "No on 1123", a note in the motion) always applies; the
  //    proposal's exceptions are added to it.
  const link: Link = { motion: proposal.motion, motionText: rollCall.leadText, items, floorFrom: from, notes: [] };
  const withExceptions: RollCall = {
    ...rollCall,
    exceptions: [...rollCall.exceptions, ...accepted.filter((exception) => exception.saidBy === "clerk")],
    calls: rollCall.calls.map((call) => ({ ...call, exceptions: [...call.exceptions] })),
  };
  for (const exception of accepted) {
    if (exception.saidBy !== "member") continue;
    const call = withExceptions.calls.find((candidate) => candidate.memberId === exception.memberId);
    if (call) call.exceptions.push(exception);
    else withExceptions.exceptions.push(exception);
  }
  const built = buildDecisions(analysis, index, withExceptions, link);
  const notes: string[] = [];
  if (work.links[rollCall.index]) notes.push(`Roll call ${rollCall.index} was already tied to an agenda line by code; these decisions would replace those.`);
  return { ok: true, decisions: built.decisions, reasons: notes };
}
