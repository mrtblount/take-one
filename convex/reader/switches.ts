// MEASUREMENT ONLY. Eight switches for what was found after the ten rules of Pittsburgh's first half
// of 2026 were measured (eval/README.md, 2026-12-28 07:20). None changes a studied meeting, so each can be turned off
// by itself here and measured on meetings nobody is allowed to open. Everything is on unless the
// environment says otherwise: `TAKE_ONE_SENT_BACK_IN_THE_LEAD=off npx tsx eval/local.ts`.
// These switches come out before a pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /** In a roll call that is a vote, "present" or "here" is not stated as a vote. The member was there; the clerk's count may show the vote, as it does for a member from whom nothing was heard, and otherwise the vote is blank. The member is never called absent for it. */
  TAKE_ONE_PRESENT_IS_NOT_A_VOTE: "present-is-not-a-vote",
  /** "Mr. Lavelle, present. Aye." where no roll call of the meeting writes "President" for him: a vote said straight after "present" by the last member called is the answer. */
  TAKE_ONE_PRESENT_THEN_A_VOTE: "present-then-a-vote",
  /** The same when a member called earlier in that roll call gave no answer (who could, in principle, be the one answering late). Does nothing with the switch above off. */
  TAKE_ONE_PRESENT_THEN_A_VOTE_PAST_SILENCE: "present-then-a-vote-past-silence",
  /** "Bill 1180 is held. Seeing no further discussion, the bill is now ready…": a bill sent back by a vote by voice since the last roll call does not name what this roll call is on, wherever its number stands in the words before it. */
  TAKE_ONE_SENT_BACK_IN_THE_LEAD: "sent-back-in-the-lead",
  /** A stray bill read last among a committee's bills is left out of the batch, and is not then "another item named after" the batch that stops the roll call from being tied. */
  TAKE_ONE_STRAY_READ_LAST: "stray-read-last",
  /** Papers named in the words that introduce a roll call, with no committee's bill among them, are not voted on together: the roll call is on the one named last. */
  TAKE_ONE_PAPERS_IN_THE_LEAD: "papers-in-the-lead",
  /** A committee's report presented after a paper was read ("Report of the Committee on Parks…", the agenda's own words for its report lines) starts what the next roll call is on: the paper read last before it is not stated when none of the committee's bills was heard, nor is a paper named before the report in the words that introduce the roll call. */
  TAKE_ONE_REPORT_AFTER_THE_PAPERS: "report-after-the-papers",
  /** "9 ayes on Bills 1190 and 1191.": a list of bills after a count may be two bills joined by "and" with no comma. */
  TAKE_ONE_LIST_JOINED_BY_AND: "list-joined-by-and",
} as const;

export type Switch = keyof typeof SWITCHES;

function fromEnvironment(name: string): string | undefined {
  const value = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[name];
  return value === undefined || value.trim().length === 0 ? undefined : value.trim();
}

/** Whether a rule is on. It is, unless the environment sets its switch to "off" (or "0", "false", "no"). */
export function on(name: Switch): boolean {
  const value = fromEnvironment(name);
  return value === undefined || !/^(off|0|false|no)$/i.test(value);
}
