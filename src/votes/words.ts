import type { TabView } from "../../convex/views";
import { differs } from "../flyer/caveats";
import { blankReason, onRecord, voteWord } from "../flyer/votes";

/** What is printed in a box. A blank tab has nothing printed on it. */
export const printed = ({ vote, answer }: TabView) =>
  vote ? voteWord({ vote, answer }) : "";

/** Everything a box says, for somebody who cannot see its marks. */
export function inFull(tab: TabView): string {
  if (!tab.vote) return `${tab.memberName}, blank. ${blankReason(tab)}`;
  return [
    `${tab.memberName}, ${printed(tab)}.`,
    tab.remark && "Says why.",
    differs(tab) &&
      tab.clerkVote &&
      `The clerk’s written record says ${onRecord(tab.clerkVote)}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
