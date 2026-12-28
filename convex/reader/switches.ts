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
