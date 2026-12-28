// Loading the excerpt fixtures: short stretches cut out of real meeting transcripts.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgendaLine, Answer, Decision, Member, Reading, RollCall, Word } from "../../convex/reader/index";

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, "../..");

type Meetings = Record<string, { roster: Member[]; agenda: AgendaLine[] }>;
const meetings = JSON.parse(readFileSync(resolve(here, "fixtures/meetings.json"), "utf8")) as Meetings;

export type Excerpt = { note: string; meetingKey: string; words: Word[]; roster: Member[]; agenda: AgendaLine[] };

/** One excerpt, with the roster and public agenda of the meeting it was cut from. */
export function excerpt(name: string): Excerpt {
  const fixture = JSON.parse(readFileSync(resolve(here, `fixtures/${name}.json`), "utf8")) as { note: string; meetingKey: string; words: Word[] };
  const meeting = meetings[fixture.meetingKey];
  return { note: fixture.note, meetingKey: fixture.meetingKey, words: fixture.words, roster: meeting.roster, agenda: meeting.agenda };
}

/** Each call as "member=answer", in the order called. A call nobody was matched to is "?<spelling>". */
export function answers(rollCall: RollCall): string[] {
  return rollCall.calls.map((call) => `${call.memberId ?? `?${call.calledAs}`}=${call.answer ?? "-"}`);
}

/** The members of a decision whose vote is the given answer (null: blank), in roster order. */
export function votersOf(decision: Decision, vote: Answer | null): string[] {
  return decision.votes.filter((entry) => entry.vote === vote).map((entry) => entry.memberId);
}

/** The file numbers a decision lists. */
export function filesOf(decision: Decision): string[] {
  return decision.items.map((item) => item.fileNumber ?? "");
}

/** The decisions made by one roll call. */
export function decisionsOf(reading: Reading, rollCall: number): Decision[] {
  return reading.decisions.filter((decision) => decision.rollCall === rollCall);
}
