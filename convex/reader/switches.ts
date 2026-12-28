// MEASUREMENT ONLY. Each rule named here can be turned off by itself, so that what it costs can be
// measured on meetings nobody is allowed to open. Everything is on unless the environment says
// otherwise: `TAKE_ONE_LIST_READS_ON=off npx tsx eval/local.ts`. The switches come out before a pull
// request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /**
   * An announced list goes on past words of the reader's own, however many up to the list's gap
   * ("0402, getting stuck here, 0403"), when none of them says no or takes a number out, the number
   * before them ended its clause and nothing is said about the number after them. A number after
   * such words that the meeting names elsewhere is left out, and the list goes on. A number broken
   * off counts with the words ("0366, 18— oh, 25, 1861"). Off: one or two words, and a number named
   * elsewhere ends the list (link.ts, findBlockList).
   */
  TAKE_ONE_LIST_READS_ON: "list-reads-on",
  /** A list goes on where its series is said again before bare numbers: "26-0263, the rest series of 26, 0264, 0265". Off: only where a whole number follows "series". */
  TAKE_ONE_SERIES_SAID_AGAIN: "series-said-again",
  /** Any number of a list's numbers run together are read as the numbers, when each is on the agenda: "0326047304740493049404950496". Off: two. */
  TAKE_ONE_MANY_RUN_TOGETHER: "many-run-together",
  /** A series said with a number inside a list of another series is that file number, when it is on the agenda: "0366, 25, 1861, 25, 2086" for 25-1861 and 25-2086. Off: a stray piece and a number not on the agenda. */
  TAKE_ONE_SERIES_WITH_THE_NUMBER: "series-with-the-number",
  /**
   * Beside an announced list, a number named one by one before the roll call is tied with the list
   * unless the list has a reason against it: it steps out of the agenda's order, or follows a word
   * that says no. Off: the one-by-one reading is taken in place of the list whenever it has more
   * items, with every number in it, as on main (link.ts, linkRollCall).
   */
  TAKE_ONE_LIST_AND_NAMED: "list-and-named",
  /**
   * A member named in no roll call of a meeting may still own a vote a count is short of, when
   * answered calls that matched nobody stand in two or more of its roll calls: she may be the one
   * called by a name the reader cannot match ("Madam President"). Off: such a member is never a
   * possible owner (count.ts, settleVotes; rollcalls.ts).
   */
  TAKE_ONE_NAMED_NOWHERE_MAY_OWN: "named-nowhere-may-own",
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
