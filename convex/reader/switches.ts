// MEASUREMENT ONLY. Each rule named here can be turned off by itself, so that what it costs can be
// measured on meetings nobody is allowed to open. Everything is on unless the environment says
// otherwise: `TAKE_ONE_DOUBT_RUNS_ON=off npx tsx eval/local.ts`. The switches come out before a pull
// request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. All four only take statements away. */
export const SWITCHES = {
  /**
   * In an announced list, after a number left out as in doubt (it follows words that are not
   * numbers, and the meeting names its item elsewhere), the numbers said straight after it that the
   * meeting also names elsewhere are in doubt as well: "setting aside 0395 and 0396, 0335". Off: only
   * the first number after the words is asked (link.ts, findBlockList).
   */
  TAKE_ONE_DOUBT_RUNS_ON: "doubt-runs-on",
  /**
   * A number of an announced list with words after it that carry on its own clause ("0335 is held
   * for now", "0396. 0335 has a hearing next week.") is in doubt and is not listed. Off: it is listed,
   * and the list ends after it (link.ts, findBlockList).
   */
  TAKE_ONE_SAID_ABOUT_IS_IN_DOUBT: "said-about-is-in-doubt",
  /**
   * A number named one by one before the roll call is tied beside the list only when it goes on down
   * the agenda from where the list stopped. Off: wherever it stands on the agenda (link.ts,
   * linkRollCall).
   */
  TAKE_ONE_NAMED_GOES_ON_DOWN: "named-goes-on-down",
  /**
   * A roll call is on the agenda's nomination or election only when no other motion is made on the
   * floor after the sentence that nominates. Off: whatever is moved in between (link.ts, linkRollCall).
   */
  TAKE_ONE_NOMINATION_IS_THE_LAST_MOTION: "nomination-is-the-last-motion",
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
