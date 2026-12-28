import { motionBehind } from "../../convex/checks";
import type { FlyerView, TabPage, TabView, Vote } from "../../convex/views";
import { count } from "../lib/format";

const WORDS: Record<Vote, string> = {
  aye: "Aye",
  no: "Nay",
  absent: "Absent",
  abstain: "Abstain",
  excused: "Excused",
  recused: "Recused",
};

/** The word to print. Some councils say "nay" and some say "no", so a no is printed as it was said. */
export function voteWord({
  vote,
  answer,
}: {
  vote: Vote;
  answer: TabView["answer"];
}): string {
  return vote === "no" && /^\W*no\b/i.test(answer?.heard ?? "")
    ? "No"
    : WORDS[vote];
}

/** The order votes are listed in when they are sorted into piles. */
export const VOTE_ORDER: Vote[] = [
  "aye",
  "no",
  "abstain",
  "recused",
  "absent",
  "excused",
];

/** The one vote that makes a count come out: "only a nay makes that count". */
const ONE: Record<Vote, string> = {
  aye: "an aye",
  no: "a nay",
  absent: "an absence",
  abstain: "an abstention",
  excused: "an excused absence",
  recused: "a recusal",
};

const ON_RECORD: Record<Vote, string> = {
  aye: "aye",
  no: "nay",
  absent: "absent",
  abstain: "abstained",
  excused: "excused",
  recused: "recused",
};

/** What a record says about a member: "The clerk's written record says absent." */
export const onRecord = (vote: Vote) => ON_RECORD[vote];

/** A tab with something to hear: it passed its checks, and there is a moment in the recording behind it. */
export type VoicedTab = TabView & {
  vote: Vote;
  clipUrl: string;
  answer: NonNullable<TabView["answer"]>;
};

export type VoicedPage = TabPage & { tab: VoicedTab };

/** Only these can be torn. A blank tab claims nothing, and a member who was not called said nothing. */
export const isVoiced = (tab: TabView): tab is VoicedTab =>
  tab.state === "posted" &&
  tab.vote !== null &&
  tab.clipUrl !== null &&
  tab.answer !== null;
export const hasVoice = (page: TabPage): page is VoicedPage =>
  isVoiced(page.tab);

type Outcome = TabPage["flyer"]["outcome"];

/** What one roll call did to several items at once, to match the stamp. */
export function decidedTogether({ passed, word }: Outcome): string {
  // A vote to continue or to reject them: "These were continued together", and when it lost,
  // "A vote to continue these together lost".
  const behind = motionBehind(word);
  if (behind !== null)
    return passed
      ? `These were ${word.toLowerCase()} together, on one roll call.`
      : `A vote to ${behind} these together lost, on one roll call.`;
  if (!passed) return "These failed together, on one roll call.";
  // A bill "ordered published" has passed the first of its two votes.
  if (word === "ORDERED PUBLISHED")
    return "These cleared a first vote together, on one roll call.";
  return "These passed together, on one roll call.";
}

/** Seats whose answer could not be made out. The counts beside the stamp leave them out. */
export const notMadeOut = (
  { ayes, noes, absent, abstain }: Outcome,
  { seats }: TabPage["city"],
) => Math.max(0, seats - ayes - noes - absent - abstain);

/** Why a tab is blank, without the time to listen at: wherever this is printed, that is a link beside it. */
export const blankReason = ({ blankReason: reason }: TabView) =>
  (reason ?? "A check failed.").replace(/\s*Listen at [\d:]+\.?\s*$/, "");

/**
 * The number the clerk read out for a flyer, the way they would say it: "12 ayes". A flyer carries it
 * when it was ayes. When only noes were read out, they are the noes on the flyer, as long as a vote
 * was settled by them and no other answer is missing. Null when neither is known.
 */
export function announcedOn(
  { tabs, outcome, checks }: FlyerView,
  city: TabPage["city"],
): string | null {
  if (checks.announcedAyes !== null) return count(checks.announcedAyes, "aye");
  const settled = tabs.some((tab) => tab.settledBy === "count");
  return settled && notMadeOut(outcome, city) === 0
    ? count(outcome.noes, "nay")
    : null;
}

/**
 * A member the clerk called once, heard nothing from, and did not call again. The count was complete
 * without them, so the reader has them absent in that roll call, and this is the reason it gives.
 */
export const notCalledAgain = (lastName: string) =>
  `The clerk called ${lastName} and no answer came. The count the clerk announced is complete without them, and the clerk did not call them again in that meeting.`;

/** How a vote was settled when the answer itself was not clear. */
export const settledByCount = (
  vote: Vote,
  announced: string | null | undefined,
) =>
  announced
    ? `The clerk announced ${announced}, and only ${ONE[vote]} makes that count.`
    : `Only ${ONE[vote]} makes the count the clerk announced.`;

/**
 * What a slip says about how a vote was settled, or nothing when it was simply heard. `announced` is
 * the count the clerk read out; only a vote settled by the count is worded with it.
 */
export function settledWords(
  tab: Pick<TabView, "settledBy" | "vote" | "note" | "lastName">,
  announced?: string | null,
): string | null {
  if (tab.settledBy === "count" && tab.vote)
    return `${tab.note ?? "That answer was not clear."} ${settledByCount(tab.vote, announced)}`;
  if (tab.settledBy === "not-called-again" && tab.vote)
    return notCalledAgain(tab.lastName);
  return tab.note;
}
