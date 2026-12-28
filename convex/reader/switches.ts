// MEASUREMENT ONLY. Every rule of the round about what a flyer says can be turned off by itself here,
// so that what each one costs can be measured on meetings nobody is allowed to open. Everything is on
// unless the environment says otherwise: `TAKE_ONE_OPTION_NAMED=off npx tsx eval/local.ts`.
// These switches come out before the pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /** A roll call whose own words state no motion ("Going to the vote.") and that is taken again from the top ("we will start the vote over") takes the motion stated before the roll call it starts over. */
  TAKE_ONE_STARTED_OVER: "started-over",
  /** A word broken off and said again inside a motion to put an item off: "to continue this meet— this item to the next meeting". */
  TAKE_ONE_BROKEN_OFF_IN_THE_MOTION: "broken-off-in-the-motion",
  /** A motion to reject or deny, when it carries, turns the item down when the item is what it rejects, or would accept what it rejects. It is not the item passing. */
  TAKE_ONE_MOTION_TO_REJECT: "motion-to-reject",
  /** A motion that names the option it adopts ("Option Number 1", "Option B", "to adopt item two") adopts that piece of the item, and nothing is stated about the item's other alternatives. */
  TAKE_ONE_OPTION_NAMED: "option-named",
  /** A motion "to remove, withdraw item 5.1" is a step that takes the item off, and "Item 5.1 was withdrawn" says that it carried. It is not the item passing. */
  TAKE_ONE_MOTION_TO_WITHDRAW: "motion-to-withdraw",
  /** "11 ayes. Council Resolution 0562 has been postponed to May 18th": the result names the item the roll call was on and says it was postponed, whatever the words before the roll call were heard as. */
  TAKE_ONE_ANNOUNCED_AS_POSTPONED: "announced-as-postponed",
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
