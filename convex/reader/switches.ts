// MEASUREMENT ONLY. Each rule named here can be turned off by itself, so that what it costs can be
// measured on meetings nobody is allowed to open. Everything is on unless the environment says
// otherwise: `TAKE_ONE_NAMED_WITH_ITS_KIND=off npx tsx eval/local.ts`. The switches come out before a
// pull request merges, with the chosen behaviour fixed in code.

/** The switches, each with the rule it turns off. */
export const SWITCHES = {
  /**
   * A number of an announced list that steps out of the agenda's order is still listed when it is
   * said with what it is and the agenda agrees: "0563, 0564. And the proclamation, 0643." where
   * 26-0643 is a proclamation, earlier on the agenda than the resolutions. Off: it was misheard, and
   * is left out (link.ts, findBlockList).
   */
  TAKE_ONE_NAMED_WITH_ITS_KIND: "named-with-its-kind",
  /**
   * A remark before a roll call that somebody will abstain, naming nobody and no item, does not stop
   * the roll call from being read when it is on one item, an abstention is heard in it and the
   * clerk's count is met exactly by the answers heard. Off: no decisions are made from that roll
   * call (read.ts).
   */
  TAKE_ONE_ABSTENTION_HEARD: "abstention-heard",
  /**
   * A roll call that nothing else ties is on the agenda's nomination or election ("Nomination of
   * Acting President Pro-Tem") when somebody on the floor since the last roll call nominates or
   * elects to that office in its own words ("I nominate Councilmember X to serve as acting president
   * pro tem") and no item has been named by number. Off: it is tied to nothing (link.ts).
   */
  TAKE_ONE_NOMINATION: "nomination",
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
