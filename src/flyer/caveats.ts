import type { FlyerView, TabView } from "../../convex/views";
import { count } from "../lib/format";

export const isBlank = (tab: TabView) => tab.state === "blank";
/** The recording and the clerk's own record each have a vote for this member, and not the same one. */
export const differs = (tab: TabView) =>
  tab.checks.matchesClerk === false && tab.clerkVote !== null;

/** "1 answer not made out": beside a count that leaves some answers out. Null when it leaves out none. */
export const missing = (blank: number) =>
  blank > 0 ? `${count(blank, "answer")} not made out` : null;

/** What has to be said right beside a count, in a few words each. Empty when the count is the whole story. */
export function caveatsOn(tabs: TabView[]): string[] {
  const other = tabs.filter(differs).length;
  return [
    missing(tabs.filter(isBlank).length),
    other > 0
      ? `${count(other, "vote differs", "votes differ")} from the clerk’s record`
      : null,
  ].filter((words) => words !== null);
}

/** How a decision came out, in one line of a list: "amended, 10 to 0, 2 answers not made out". */
export const cameOut = ({
  outcome: { word, ayes, noes },
  tabs,
}: Pick<FlyerView, "outcome" | "tabs">) =>
  [
    word.toLowerCase(),
    `${ayes}\u00a0to\u00a0${noes}`,
    missing(tabs.filter(isBlank).length),
  ]
    .filter(Boolean)
    .join(", ");
