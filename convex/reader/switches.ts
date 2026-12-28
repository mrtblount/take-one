// MEASUREMENT ONLY. Each rule named here can be turned off by itself, so that what it costs can be
// measured on meetings nobody is allowed to open. Everything is on unless the environment says
// otherwise: `TAKE_ONE_EVERY_OWNER=off npx tsx eval/local.ts`. The switches come out before a pull
// request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /**
   * A count's remainder is stated only when every member who could own it is needed. A member whose
   * name was not heard is one of them unless the words have established that they were away (count.ts,
   * Evidence `gone`; rollcalls.ts, `gone`). Off: such a member is taken as away, and printed absent,
   * when they did not take part in the last roll call that says anything about them, and at a roll
   * call of attendance a member whose name was not heard is never the missing "present".
   */
  TAKE_ONE_EVERY_OWNER: "every-owner",
  /**
   * When the count of members present at the roll call of attendance, the count of votes in a later
   * roll call and the number of members heard answering by name since that count are one number, the
   * votes are those members': a member among them whose vote is open is given it, and a member not
   * among them is away (rollcalls.ts, `theRoomCounted`). Off: both are left blank.
   */
  TAKE_ONE_ROOM_COUNTED: "room-counted",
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
