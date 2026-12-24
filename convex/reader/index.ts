// PLACEHOLDER so the backend compiles while the reader is being written. The reader replaces this file
// and keeps these five names and signatures.
import type {
  AgendaLine,
  Decision,
  DecisionsExport,
  LinkProposal,
  Member,
  Reading,
  RollCall,
  Span,
  Turn,
  Word,
} from "./types";

export type * from "./types";

export function findRollCalls(_words: Word[], _roster: Member[]): RollCall[] {
  return [];
}

export function readMeeting(words: Word[], roster: Member[], _agenda: AgendaLine[]): Reading {
  return { rollCalls: findRollCalls(words, roster), decisions: [], unlinked: [] };
}

export function findTurns(_words: Word[], _roster: Member[], _floor: Span): Turn[] {
  return [];
}

export function checkLinkProposal(
  _words: Word[],
  _roster: Member[],
  _agenda: AgendaLine[],
  _reading: Reading,
  _proposal: LinkProposal,
): { ok: boolean; decisions: Decision[]; reasons: string[] } {
  return { ok: false, decisions: [], reasons: ["The reader is not written yet."] };
}

export function toExport(meetingKey: string, _reading: Reading): DecisionsExport {
  return { meetingKey, decisions: [] };
}
