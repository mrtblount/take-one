// MEASUREMENT ONLY. Every rule of the third round on Oakland's meetings can be turned off by itself
// here, so that what each one costs can be measured on meetings nobody is allowed to open. Everything
// is on unless the environment says otherwise: `TAKE_ONE_FENCE_ADOPT=off npx tsx eval/local.ts`.
// These switches come out before the pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /** The consent calendar is decided only by a roll call whose own words make it the motion that adopts it (consent.ts, adoptsTheCalendar). Off: by any roll call whose words name the calendar, as in round two. */
  TAKE_ONE_FENCE_ADOPT: "adopt",
  /** A roll call whose motion takes from, adds to, moves, continues or reorders the calendar, or is about the meeting, is not the calendar's vote. The narrower candidate; it only adds something when TAKE_ONE_FENCE_ADOPT is off. */
  TAKE_ONE_FENCE_TAKES_FROM: "takes-from",
  /** Not the calendar's vote before a share of the calendar's lines has been named in the meeting (TAKE_ONE_FENCE_READ_OUT_SHARE, default 0.5). */
  TAKE_ONE_FENCE_READ_OUT: "read-out",
  /** Two roll calls each read as the calendar's vote decide nothing. */
  TAKE_ONE_FENCE_ONCE: "once",
  /** Several items of the calendar named before a roll call that is not its adoption are not voted on by it. */
  TAKE_ONE_FENCE_NEARNESS: "nearness",
  /** A roll call that names the calendar and is refused as its vote is read like any other roll call: tied to the item its own words name, or to the item taken up before it. Off: it is tied to nothing. */
  TAKE_ONE_FALL_THROUGH: "fall-through",
  /** The announcement picks among the items taken up, and a counted announcement that names another item than the lead refuses. */
  TAKE_ONE_ANNOUNCED_PICK: "announced-pick",
  /** A list read out for one vote stays within one part of the agenda. */
  TAKE_ONE_ONE_PART: "one-part",
  /** A member who answers her name with her vote on particular items is read, and the roll call goes on through it. */
  TAKE_ONE_OWN_STATEMENT: "own-statement",
  /** An agenda number said without its dot ("Item 615") is read. */
  TAKE_ONE_UNDOTTED: "undotted",
  /** A vote noted on a calendar item that was left out in doubt costs that item, not the roll call. */
  TAKE_ONE_SET_ASIDE: "set-aside",
  /** A number put right ("6.5— I'm sorry, 6.12") and an amendment named before its item ("the amendment to item 6.21"). */
  TAKE_ONE_PUT_RIGHT: "put-right",
  /** A motion about the meeting itself (extend, adjourn, recess) is tied to an item only by its own words. */
  TAKE_ONE_MEETING_BUSINESS: "meeting-business",
  /** Another vote stated for a member after the roll call leaves that member blank. */
  TAKE_ONE_SAID_OTHERWISE: "said-otherwise",
  /** A reason ("due to", "because", "since") ends a list of items in a note. */
  TAKE_ONE_REASON_ENDS_LIST: "reason-ends-list",
  /** "The 1 no vote on item 6.9": "vote" may stand between a count and the item it is said of. */
  TAKE_ONE_COUNT_VOTE_WORD: "count-vote-word",
  /** "The urgencies for items …" is an urgency finding, and is not tied to the item taken up before it when its own words name items. */
  TAKE_ONE_URGENCIES: "urgencies",
  /** A motion that takes an item off the calendar or the agenda ("to be withdrawn from the consent calendar") is procedural. */
  TAKE_ONE_TAKES_OFF_IS_PROCEDURAL: "takes-off-is-procedural",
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

/** The share of the calendar's lines that have to have been named before its vote: TAKE_ONE_FENCE_READ_OUT_SHARE, a number from 0 to 1, default one half. */
export function readOutShare(): number {
  const value = fromEnvironment("TAKE_ONE_FENCE_READ_OUT_SHARE");
  const share = value === undefined ? 0.5 : Number(value);
  return Number.isFinite(share) && share >= 0 && share <= 1 ? share : 0.5;
}
