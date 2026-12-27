// The shapes the readers hand back: a roll call as it is stored, and each member's line in the vote file.
import type { Chamber } from "./clock";
import type { Kind, Needs } from "./kinds";

/** One roll call, with everything about it but the members' votes. */
export type RollCall = {
  key: string;
  chamber: Chamber;
  congress: number;
  session: number;
  year: number;
  number: number;
  date: string;
  at: number;
  question: string;
  kind: Kind;
  needs: Needs | null;
  result: string;
  passed: boolean | null;
  measure: string | null;
  billKey: string | null;
  title: string;
  about: string | null;
  amendment: { number: string; by: string | null; purpose: string | null } | null;
  yeas: number;
  nays: number;
  present: number;
  notVoting: number;
  tieBreaker: { by: string; vote: string } | null;
  addsUp: boolean;
  sourceUrl: string;
};

/** One member's line in a vote file. `id` is the chamber's own id for the member. */
export type Cast = { id: string; name: string; lastName: string; party: string; state: string; vote: string };

/** A vote file, read. */
export type Read = { rollCall: RollCall; cast: Cast[] };

/** A long line cut at a word, with a mark that says it was cut. */
export function cut(line: string, most: number): string {
  if (line.length <= most) return line;
  const kept = line.slice(0, most);
  return `${kept.slice(0, Math.max(kept.lastIndexOf(" "), most - 40)).replace(/[\s,;:]+$/, "")}…`;
}
