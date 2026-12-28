// MEASUREMENT ONLY. Every rule of the round on Pittsburgh's meetings of February to June 2026 that can
// newly state a vote, or take one away, can be turned off by itself here, so that what each one costs
// can be measured on meetings nobody is allowed to open. Everything is on unless the environment says
// otherwise: `TAKE_ONE_NO_AFTER_AYES=off npx tsx eval/local.ts`.
// These switches come out before the pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /** "Mr. Lavelle, present. Aye." in a vote, where the clerk's call for him in the meeting's other roll calls is "Mr. Lavelle, President": "present" is the office, and the answer is what follows. */
  TAKE_ONE_OFFICE_HEARD_AS_PRESENT: "office-heard-as-present",
  /** "Ayes, 8. No, 0." and "Aye seven no zero": after a count of ayes said label first, "no" and a number is the count of noes. */
  TAKE_ONE_NO_AFTER_AYES: "no-after-ayes",
  /** "Mr. Wilson and Mr. Lavelle, President. Aye.": two calls the speech model joined with "and". */
  TAKE_ONE_TWO_CALLS_JOINED: "two-calls-joined",
  /** A count of both sides with no noes and at least three quarters of the seated members aye, where nobody says the result: the motion carried. */
  TAKE_ONE_RESULT_FROM_THE_COUNT: "result-from-the-count",
  /** "Bill 290 has been amended. Any further discussion on the bills? … take the roll": a bill that is the subject of a result said before the roll is asked for closes a vote by voice; it does not name what this roll call is on. */
  TAKE_ONE_AMENDED_IN_THE_LEAD: "amended-in-the-lead",
  /** "9 ayes on Bills 258, 259, 261, and 262. 8 ayes, 1 abstention on Bill 260.": a count followed by a list of bills is the count of each, and with no count for the rest the bills counted are the bills of the vote. */
  TAKE_ONE_COUNTED_BILLS: "counted-bills",
  /** "Mr. Lavelle, President. I have to abstain on Bill 260. Aye on all other bills.": the last member called answers in the first person about a named bill. */
  TAKE_ONE_FIRST_PERSON_ANSWER: "first-person-answer",
  /** "I am motioning to recommit Bill 0414 … Bill 0414 will be on tomorrow's standing committee agenda": a bill sent back between its reading and the roll call is not voted on in it. */
  TAKE_ONE_BILL_SENT_BACK: "bill-sent-back",
  /** A bill from another part of the agenda inside a committee's batch (a number or a title misread) is left out of it. */
  TAKE_ONE_STRAY_LEFT_OUT: "stray-left-out",
  /** A list of bills the agenda lists as papers presented, read before a roll call with no committee's bill in it, is not voted on as a batch: the roll call is on the bill read last. */
  TAKE_ONE_PAPERS_NOT_A_BATCH: "papers-not-a-batch",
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
