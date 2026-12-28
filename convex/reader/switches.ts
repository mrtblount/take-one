// MEASUREMENT ONLY. Every rule of the fourth round on Oakland's meetings can be turned off by itself
// here, so that what each one costs can be measured on meetings nobody is allowed to open. Everything
// is on unless the environment says otherwise: `TAKE_ONE_COMMA_CALLS=off npx tsx eval/local.ts`.
// These switches come out before the pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /** "…no on item 5.27 and the amendment read in for item 5.7": "and the" carries a list of items on only before a word that speaks of more items ("and the one after it"). */
  TAKE_ONE_AND_THE_NEXT_CLAUSE: "and-the-next-clause",
  /** A roll call left hanging, its last name called and nothing announced, goes on at the next name called. */
  TAKE_ONE_HANGING_ROLL_CALL: "hanging-roll-call",
  /** A member's answer followed by her own vote on particular items in the same sentence: "Ramachandran, aye, but no on 5.41." */
  TAKE_ONE_ANSWER_THEN_EXCEPTION: "answer-then-exception",
  /** A note whose names come before its items: "the no vote for Ramachandran for item 5.41". */
  TAKE_ONE_NAMES_BEFORE_ITEMS: "names-before-items",
  /** An item number said with its letter in a note or in a member's own statement: "item S5.41", "S541". */
  TAKE_ONE_LETTERED_IN_NOTES: "lettered-in-notes",
  /** An item number of a note said with its dot left out ("541" for 5.41) names that item. */
  TAKE_ONE_UNDOTTED_IN_NOTES: "undotted-in-notes",
  /** A roll call written "Brown, aye. Pfeiff, aye.": a name the spelling does not settle is a call when it stands straight after a member's call written the same way, and the first call may end the motion's sentence. */
  TAKE_ONE_COMMA_CALLS: "comma-calls",
  /** The clerk asks a member what their answer was, and the reply is the answer: "Gallo? Present. … is that an aye to open the public hearing? Aye." */
  TAKE_ONE_ASKED_AGAIN: "asked-again",
  /** A member the clerk calls excused who is not among the members she names with the final count of excused is blank. */
  TAKE_ONE_NAMED_WITH_THE_COUNT: "named-with-the-count",
  /** "With the urgency stated", "Urgency passes": an urgency finding without the word "finding". */
  TAKE_ONE_URGENCY_WORD: "urgency-word",
  /** A motion to suspend a rule is about the meeting itself. */
  TAKE_ONE_SUSPEND_A_RULE: "suspend-a-rule",
  /** A motion "to schedule this item to the next agenda", "to continue this item", is a step on the way, not the item's passage. */
  TAKE_ONE_SCHEDULE_THIS_ITEM: "schedule-this-item",
  /** An item of the calendar named without its dot in the consent motion itself ("item 525, which will be withdrawn") is read there, where it can only take that one item out. */
  TAKE_ONE_UNDOTTED_IN_MOTION: "undotted-in-motion",
  /** A named member's vote noted on an item in the calendar's own roll call puts that item on the calendar, whatever somebody said earlier about continuing or pulling it, and whether or not it was heard when the calendar was read out. */
  TAKE_ONE_NOTED_ITEM_IS_ON_THE_CALENDAR: "noted-item-is-on-the-calendar",
  /** "Item 5.4, declaring a continued homeless emergency" does not say item 5.4 was continued: the word has to follow the number at once, or follow "is", "was" or "be". */
  TAKE_ONE_CONTINUED_STRAIGHT_AFTER: "continued-straight-after",
  /** A roll call tied to nothing whose own words name an item without its dot ("For item 521 to be withdrawn …") is tied to that item; so is an urgency finding whose words name its items that way. */
  TAKE_ONE_UNDOTTED_OWN_WORDS: "undotted-own-words",
  // A roll call that has been tied to its lines is never refused whole when its doubt names a member or
  // an item: one switch for each reason that used to refuse it (eval/README.md, round four).
  /** Row 1. A named note whose list of items may go on: the member is blank on the other items. */
  TAKE_ONE_NARROW_NAMED_LIST: "narrow-named-list",
  /** Rows 2 and 3. A note with no item read that names a member, in the motion or after the roll call: that member is blank on the roll call. */
  TAKE_ONE_NARROW_NAMED_NO_ITEM: "narrow-named-no-item",
  /** Row 5. A vote on items said inside the roll call with the speaker unclear: those items are blank for everyone. */
  TAKE_ONE_NARROW_STRAY: "narrow-stray",
  /** Row 7. A full note and a half-read note that share words: the items of both are blank for everyone. */
  TAKE_ONE_NARROW_SHARED_WORDS: "narrow-shared-words",
  /** Row 9. A consent motion that names an item of another part of the agenda, when its own words adopt the calendar: the calendar is decided and nothing is said of that item. */
  TAKE_ONE_NARROW_STRANGER: "narrow-stranger",
  /** Row 10. A consent motion that names a run of items the wrong way round: the items between its two ends are read as the run. */
  TAKE_ONE_NARROW_RANGE: "narrow-range",
  /** Row 11. A consent motion with a number nothing placed: that item is set aside when it is the calendar's. */
  TAKE_ONE_NARROW_LOOSE: "narrow-loose",
  /** A number in the announcement of a calendar vote qualifies the motion; it is not what the motion is on. */
  TAKE_ONE_CALENDAR_ANNOUNCED_NUMBERS: "calendar-announced-numbers",
  /** "Council Member Fife is now present", after "Council Member Fife is excused": a second statement of that member's standing. Two that differ leave the member to the count, or blank. */
  TAKE_ONE_IS_NOW_PRESENT: "is-now-present",
  /** "Urgency passes with a vote of six ayes going to item 5.27": the announcement ends at its count when the words after it move the meeting on. */
  TAKE_ONE_ANNOUNCEMENT_MOVES_ON: "announcement-moves-on",
  /** A roll call that follows an urgency finding with nothing between them but the next late item being named, and whose own words state no action, is the same motion on that item: its urgency finding. */
  TAKE_ONE_SAME_MOTION_AS_BEFORE: "same-motion-as-before",
  /** A roll call whose own words say it is the vote to remove or withdraw the item ("a roll call vote to remove this item") is on the item taken up before it, as a step on the way. */
  TAKE_ONE_VOTE_TO_REMOVE: "vote-to-remove",
  /** An item a consent motion names twice, once in words that were not read and once as amended, is adopted as amended. */
  TAKE_ONE_AMENDED_WINS: "amended-wins",
  /** Words inside a question are not a member stating a vote on something: "How are we saying aye on something we didn't even see?" */
  TAKE_ONE_A_QUESTION_IS_NOT_A_VOTE: "a-question-is-not-a-vote",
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
