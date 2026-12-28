// MEASUREMENT ONLY. Every rule of this set can be turned off by itself here, so that what each one
// costs can be measured on meetings nobody is allowed to open. Everything is on unless the environment
// says otherwise: `TAKE_ONE_RESULT_TAKEN_BACK=off npx tsx eval/local.ts`.
// These switches come out before the pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /** "Motion fails with a vote of 3 ayes. … I'm sorry, it's a tie. 4 and 4. … Motion passes with the tie-breaking vote by Mayor Lee.": a result the clerk takes back and then announces differently is the later one, and the count she gave before taking it back is not used. */
  TAKE_ONE_RESULT_TAKEN_BACK: "result-taken-back",
  /** "Fife, absolutely not.": a seated member's call that ends in "absolutely not" is a no. */
  TAKE_ONE_A_NO_SAID_WITH_FORCE: "a-no-said-with-force",
  /** "Motion passes. Excuse me. With a vote of 8 ayes.": a result stated between the last answer and the sentence that holds the count is the result. */
  TAKE_ONE_RESULT_BEFORE_THE_COUNT: "result-before-the-count",
  /** "With a vote of 8 ayes.", and nobody says a result: a count of ayes that is three quarters of the seated members or more, with no noes counted and no member heard to say no, means the motion carried. */
  TAKE_ONE_RESULT_FROM_THE_AYES: "result-from-the-ayes",
  /** No count and no result were heard: when every seated member's answer is known, none is a no and three quarters or more are ayes, the motion carried. */
  TAKE_ONE_RESULT_FROM_THE_ANSWERS: "result-from-the-answers",
  /** "Item 6.4— 6, a resolution for declaration of a local emergency on homelessness", read between items 6.5 and 6.7: as the calendar is read out in the agenda's order, a sentence that begins "Item" and holds the title of the one item missing between its neighbours reads that item. */
  TAKE_ONE_READ_BETWEEN_ITS_NEIGHBOURS: "read-between-its-neighbours",
  /** "…we ask the Council to pull and continue the item as 6.25": a request made to the council to take an item off the calendar is not the item taken off. */
  TAKE_ONE_ASKED_OF_THE_COUNCIL: "asked-of-the-council",
  /** "I will read in the item 3.1, which is, adopt a resolution …": the clerk says she will read the item and reads its title, so the meeting is taking it up now. */
  TAKE_ONE_WILL_READ_THE_ITEM: "will-read-the-item",
  /** "That now takes us to item 3.2.": words that say the meeting is moving to the item. */
  TAKE_ONE_TAKES_US_TO: "takes-us-to",
  /** "The consent calendar is approved with 8 ayes", after a calendar nobody was heard to read out: a roll call whose result is announced as the calendar's is the calendar's vote, and is not refused for the reading. */
  TAKE_ONE_ANNOUNCED_AS_THE_CALENDAR: "announced-as-the-calendar",
  /** "So on the consent calendar moved by Councilmember— I forgot her. Too many pages. Councilmember Fife, seconded by …": a motion the clerk breaks off at the mover's name and takes up again with the name begins where it was broken off. */
  TAKE_ONE_MOTION_TAKEN_UP_AGAIN: "motion-taken-up-again",
  /** "Consent calendar passes with a vote of 7 ayes, 1 no.", after a motion the clerk broke off before the words "consent calendar" could be taken as the roll call's own: a roll call whose result is announced as the consent calendar's is the calendar's vote. */
  TAKE_ONE_CALENDAR_BY_ITS_RESULT: "calendar-by-its-result",
  /** "Council Member Ramachandran? Excuse Council Member Wang— I'm sorry, Wong. Aye. … Motion passes with a vote of 6 ayes", four ayes read: a member who was away before, whose name is said after the last call that could be read, is not printed absent when the count is short. */
  TAKE_ONE_NAMED_AFTER_THE_CALLS: "named-after-the-calls",
  /** "On the consent calendar, moved by …, seconded by …", after a calendar nobody was heard to read out: a roll call whose own words adopt the calendar or put it to the vote is the calendar's vote, and is not refused for the reading. */
  TAKE_ONE_ADOPTED_THOUGH_NOT_READ: "adopted-though-not-read",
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
