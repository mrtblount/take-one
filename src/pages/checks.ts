import type { TabPage, TabView, Vote } from "../../convex/views";
import { voteWord } from "../flyer/votes";
import { count } from "../lib/format";

export type Check = {
  text: string;
  detail?: string;
  /** null: there was nothing to check it against. */
  passed: boolean | null;
};

/** "an aye", "a nay" */
const oneVote = (vote: Vote) => {
  const word = voteWord({ vote, answer: null }).toLowerCase();
  return `${/^[aeiou]/.test(word) ? "an" : "a"} ${word}`;
};

/** What was checked before this tab went up, in plain words. */
export function checksOf({ tab, flyer: { outcome } }: TabPage): Check[] {
  const { checks, vote, settledBy, remark } = tab;
  const roster: Check = {
    text: "This member is on the roster.",
    passed: checks.nameOnRoster,
  };

  // A blank tab claims nothing, so all there is to show is the check that failed.
  if (vote === null)
    return [
      roster,
      { text: tab.blankReason ?? "A check failed.", passed: false },
    ];

  const words: Check = {
    text: "These words are in the recording, in this member's turn.",
    passed: checks.quoteFound === true && checks.inOwnTurn === true,
  };
  const ayes = count(outcome.ayes, "aye");
  const tally: Check = {
    text: `The votes add up to the count the clerk announced: ${ayes}.`,
    detail:
      settledBy === "count"
        ? `The answer was unclear. The clerk announced ${ayes}, and only ${oneVote(vote)} makes that count.`
        : undefined,
    passed: true,
  };
  return [...(remark ? [words] : []), roster, tally, clerkCheck(tab, vote)];
}

/** The clerk's written record against the recording. When they differ, both are shown and neither is picked. */
function clerkCheck({ checks, clerkVote, answer }: TabView, vote: Vote): Check {
  if (checks.matchesClerk === null) {
    return {
      text: "This clerk publishes no record of single votes to compare with.",
      passed: null,
    };
  }
  if (checks.matchesClerk)
    return { text: "The clerk's record agrees.", passed: true };
  const readOut = answer?.saidBy === "clerk" ? ", read out by the clerk" : "";
  const written = clerkVote ? oneVote(clerkVote) : "no vote";
  return {
    text: "The recording and the clerk's record differ.",
    detail: `The recording has ${oneVote(vote)}${readOut}. The clerk's record has ${written}.`,
    passed: false,
  };
}
