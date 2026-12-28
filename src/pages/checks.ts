import type { TabPage } from "../../convex/views";
import { notMadeOut, onRecord } from "../flyer/votes";
import { count } from "../lib/format";

export type Check = {
  text: string;
  detail?: string;
  /** null: there was nothing to check it against. */
  passed: boolean | null;
};

/**
 * What was checked before this tab went up, in plain words. `announced` is the count the clerk read
 * out, such as "12 ayes": null when none was made out, undefined while it is still on its way.
 */
export function checksOf(
  page: TabPage,
  announced: string | null | undefined,
): Check[] {
  const { checks, vote, remark } = page.tab;
  const roster: Check = {
    text: "This member is on the roster.",
    passed: checks.nameOnRoster,
  };
  // A blank tab claims nothing, so all there is to show is the check that failed. The reason is above.
  if (vote === null)
    return [
      roster,
      { text: "This answer could not be settled.", passed: false },
    ];

  const words: Check = {
    text: "These words are in the recording, in this member’s turn.",
    passed: checks.quoteFound === true && checks.inOwnTurn === true,
  };
  return [
    ...(remark ? [words, secondHearing(remark)] : []),
    roster,
    ...(announced === undefined ? [] : [countCheck(page, announced)]),
    clerkCheck(page),
  ];
}

/**
 * What a second speech model made of the printed words. Where it heard a different word of substance
 * the word is marked, and neither hearing is picked. Smaller differences are kept in the record and
 * not marked, and this line says how many there are.
 */
function secondHearing({
  heardAgain,
}: NonNullable<TabPage["tab"]["remark"]>): Check {
  if (!heardAgain)
    return {
      text: "No second speech model has heard these words yet.",
      passed: null,
    };
  if (heardAgain.apart)
    return {
      text: "A second speech model heard this passage differently.",
      detail:
        "The words above are the first model’s. Take One does not say which is right: the clip is the record.",
      passed: false,
    };
  // A difference kept before marks were weighed says nothing about its mark, and is marked.
  const places = heardAgain.differences.filter(
    (place) => (place.marked as boolean | undefined) !== false,
  ).length;
  const smaller = heardAgain.differences.length - places;
  const kept = `${count(smaller, "smaller difference")} (such as a repeated word, a filler, or “a” for “an”) ${smaller === 1 ? "is" : "are"} kept in the record and not marked.`;
  if (places > 0)
    return {
      text: `A second speech model heard a different word of substance in ${count(places, "place")}.`,
      detail: `${places === 1 ? "It is" : "Each is"} marked above. The words are the first model’s. Take One does not say which is right: the clip is the record.${smaller > 0 ? ` ${kept}` : ""}`,
      passed: false,
    };
  return smaller > 0
    ? {
        text: "A second speech model heard no different word of substance.",
        detail: kept,
        passed: true,
      }
    : { text: "A second speech model heard the same words.", passed: true };
}

/** The votes heard against the count the clerk read out. */
function countCheck(
  { flyer: { outcome }, city }: TabPage,
  announced: string | null,
): Check {
  if (announced === null)
    return {
      text: "The clerk’s count of ayes was not made out, so it could not be compared.",
      passed: null,
    };
  const blank = notMadeOut(outcome, city);
  if (blank === 0)
    return {
      text: `The votes add up to the count the clerk announced: ${announced}.`,
      passed: true,
    };
  return {
    text: `The clerk announced ${announced}. The tabs do not contradict it.`,
    detail: `${count(outcome.ayes, "aye was", "ayes were")} made out on this flyer, and ${count(blank, "answer was", "answers were")} not.`,
    passed: true,
  };
}

/** The clerk's written record against the recording. When they differ, both are shown and neither is picked. */
function clerkCheck({ tab }: TabPage): Check {
  const { checks, vote, clerkVote, answer } = tab;
  if (checks.matchesClerk === null)
    return {
      text: "This tab has not been compared with the clerk’s written record.",
      passed: null,
    };
  if (checks.matchesClerk)
    return { text: "The clerk’s written record agrees.", passed: true };
  const readOut = answer?.saidBy === "clerk" ? ", read out by the clerk" : "";
  return {
    text: "The recording and the clerk’s written record differ.",
    detail:
      vote && clerkVote
        ? `The recording says ${onRecord(vote)}${readOut}. The record says ${onRecord(clerkVote)}.`
        : undefined,
    passed: false,
  };
}
