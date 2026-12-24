import type { TabPage, TabView, Vote } from "../../convex/views";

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

/** A tab with something to hear: it passed its checks, and there is a moment in the recording behind it. */
export type VoicedTab = TabView & {
  vote: Vote;
  clipUrl: string;
  answer: NonNullable<TabView["answer"]>;
};

export type VoicedPage = TabPage & { tab: VoicedTab };

/** Only these can be torn. A blank tab claims nothing, and a member who was not called said nothing. */
export const hasVoice = (page: TabPage): page is VoicedPage =>
  page.tab.state === "posted" &&
  page.tab.vote !== null &&
  page.tab.clipUrl !== null &&
  page.tab.answer !== null;
