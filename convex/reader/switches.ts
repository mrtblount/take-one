// MEASUREMENT ONLY. Every rule of the round about the smaller false and missing statements can be
// turned off by itself here, so that what each one costs can be measured on meetings nobody is allowed
// to open. Everything is on unless the environment says otherwise:
// `TAKE_ONE_ONLY_WHO_MOVED=off npx tsx eval/local.ts`.
// These switches come out before the pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /** "Item 6.2, the Oakland Area annual budget for fiscal year '26 and '27, has been removed from this agenda", "…noting that items 6.1 and 6.2 have been removed", said as the clerk reads the calendar out: the item is not on it, however much of its title stands between the number and the word, and whether or not its number was read as a heading. */
  TAKE_ONE_REMOVED_AFTER_ITS_TITLE: "removed-after-its-title",
  /** "That was a motion by Council Member Brown and Council Member Gallo." says only who made the motion: the sentences before it state it, and are read as the roll call's words. */
  TAKE_ONE_ONLY_WHO_MOVED: "only-who-moved",
  /** "Going to 5.5, also moved by Houston, seconded by Unger.": the roll call's own words take an item up by a number that nothing marks as an item's, and the roll call is on it. */
  TAKE_ONE_TAKEN_UP_IN_ITS_OWN_WORDS: "taken-up-in-its-own-words",
  /** "…as well as 519, resolution regarding the senior companion program": a number written without its dot names the item when the item's own title follows it. */
  TAKE_ONE_UNDOTTED_WITH_ITS_TITLE: "undotted-with-its-title",
  /** "On the motion to continue item 6.1 and 6.2 to your next meeting": a motion that puts off the items it names by number puts them off, as "to continue this item" does. */
  TAKE_ONE_PUTS_NUMBERED_ITEMS_OFF: "puts-numbered-items-off",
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
