// MEASUREMENT ONLY. The one rule of this branch can be turned off here, so that what it costs can be
// measured on meetings nobody is allowed to open. It is on unless the environment says otherwise:
// `TAKE_ONE_CALENDAR_BY_ITS_RESULT=off npx tsx eval/local.ts`.
// The switch comes out before the pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /** "Consent calendar passes with a vote of 7 ayes, 1 no.", after a motion the clerk broke off before the words "consent calendar" could be taken as the roll call's own: a roll call whose result is announced as the consent calendar's is the calendar's vote. */
  TAKE_ONE_CALENDAR_BY_ITS_RESULT: "calendar-by-its-result",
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
