// MEASUREMENT ONLY. Each rule named here can be turned off by itself, so that what it costs can be
// measured on meetings nobody is allowed to open. Everything is on unless the environment says
// otherwise: `TAKE_ONE_LIST_OR_NOTHING=off npx tsx eval/local.ts`. The switches come out before a pull
// request merges, with the chosen behaviour fixed in code.

/**
 * The switches, each with the rule it turns off. All are in link.ts: how a list read into a motion
 * and the words around a roll call are read. They are the nine changes of the damage study of
 * 2026-12-28 (pull request 38, taken back out the same morning), two of them in two parts.
 */
export const SWITCHES = {
  /** 1. A motion that announces a list ("for the following items") whose list cannot be read is tied to nothing. Off: it falls through to whatever was taken up before it. */
  TAKE_ONE_LIST_OR_NOTHING: "list-or-nothing",
  /** 2. An announced list that stands next to its roll call is the whole reading. Off: its numbers are read one by one as numbers named before the roll call whenever that gives more items than the list. */
  TAKE_ONE_LIST_IS_THE_READING: "list-is-the-reading",
  /** 3a. Two numbers of a list run together ("14041407") are read as the two when each is on the agenda. Off: they end the list. */
  TAKE_ONE_NUMBERS_RUN_TOGETHER: "numbers-run-together",
  /** 3b. A file number in a list is read with its dashes wherever they were put ("26-14-74", "2614-74"). Off: only "1830" and "26-1830". */
  TAKE_ONE_DASHES_ANYWHERE: "dashes-anywhere",
  /** 4a. A list is started over where its series is named again ("26-685, a series of 26-1685, 1686"). Off: only from a number already read. */
  TAKE_ONE_SERIES_STARTS_OVER: "series-starts-over",
  /** 4b. A number said again in an announced list is kept in both places until the agenda's order has chosen. Off: its first place stands. */
  TAKE_ONE_SAID_AGAIN_IN_ORDER: "said-again-in-order",
  /** 5. Something said aside in a sentence of its own is still an aside when a hesitation stands before it ("1741. Uh see back of page. 1728"). */
  TAKE_ONE_ASIDE_AFTER_HESITATION: "aside-after-hesitation",
  /** 6. One or two words between two numbers of an announced list do not end it ("1729, and hallelujah 1730."), under the conditions in findBlockList. */
  TAKE_ONE_WORD_IN_LIST: "word-in-list",
  /** 7. Three headings close together are a batch only when they name three different items. Off: any three headings. */
  TAKE_ONE_THREE_DIFFERENT: "three-different",
  /** 8. An item named by its whole number after the one taken up means the roll call is tied to neither. Off: only an item that opens its sentence does that. */
  TAKE_ONE_NAMED_AFTER: "named-after",
  /** 9. A roll call whose own words name items in more than one place, with no result that names one, is tied to nothing. Off: to all of them. */
  TAKE_ONE_TWO_PLACES: "two-places",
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
