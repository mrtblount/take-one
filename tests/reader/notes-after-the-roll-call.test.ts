// A vote noted after the roll call: "Noting Councilmember Ellis's no on item 4.2 as well." The words
// between the last answer and the end of the announcement are read by the same rules as the motion.
// A complete note is applied, a half-read one blanks its item for everyone, and words that note a
// vote on nothing that can be read stop the whole roll call.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import type { Reading } from "../../convex/reader/index";
import { votersOf } from "./helpers";
import { allAye, consent, everyone, files, passes, plainly } from "./made-up";

const others = (...away: string[]) => everyone.filter((member) => !away.includes(member));
const refused = (reading: Reading) => {
  expect(reading.decisions).toEqual([]);
  expect(reading.unlinked).toEqual([0]);
  expect(reading.rollCalls[0].problems).toContain("No decisions are made from this roll call, because its motion notes a vote that could not be read.");
};

describe("a complete note after the roll call", () => {
  it("is applied like one in the motion, in several wordings", () => {
    const wordings = [
      "Noting Councilmember Ellis's no on item 4.2 as well.",
      "Noting a no on item 4.2 from Councilmember Ellis.",
      "Councilmember Ellis is also a no on item 4.2.",
      "Also noting Councilmember Ellis voting no on item 4.2 too.",
      "Oh, I did not know we were on that one. Sorry. Noting Councilmember Ellis's no on item 4.2 as well.",
    ];
    for (const after of wordings) {
      const { reading } = consent(plainly, allAye, passes, after);
      expect(reading.unlinked, after).toEqual([]);
      expect(reading.rollCalls[0].unreadNotes, after).toBeUndefined();
      expect(reading.rollCalls[0].partialNotes, after).toBeUndefined();
      expect(files(reading), after).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
      const [launch, rest] = reading.decisions;
      expect(launch.result, after).toBe("passed");
      expect(votersOf(launch, "no"), after).toEqual(["ellis"]);
      expect(votersOf(launch, "aye"), after).toEqual(others("ellis"));
      const ellis = launch.votes.find((vote) => vote.memberId === "ellis");
      expect(ellis?.settledBy, after).toBe("exception");
      // The words that say so come after the last answer.
      expect(ellis?.exceptionEvidence?.from, after).toBeGreaterThanOrEqual(reading.rollCalls[0].span.to);
      expect(votersOf(rest, "aye"), after).toEqual(everyone);
      expect(rest.announcedAyes, after).toBe(6);
    }
  });

  it("is read inside the announcement itself", () => {
    const { reading } = consent(plainly, allAye, "Motion passes with a vote of 6 ayes, noting Councilmember Ellis's no on item 4.2.");
    expect(files(reading)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["ellis"]);
    expect(reading.decisions.map((decision) => decision.result)).toEqual(["passed", "passed"]);
  });

  it("does not make its item the one the result is announced for", () => {
    // "Noting … no on item 4.2, the motion passes": 4.2 is where Ellis voted no, not what passed alone.
    const { reading } = consent(plainly, allAye, "Noting Councilmember Ellis's no on item 4.2, the motion passes.");
    expect(files(reading)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["ellis"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);

    // With a count in the same sentence, the count is taken for that item's, and six ayes do not fit a
    // no. Ellis's tab is blank there; it does not say aye.
    const counted = consent(plainly, allAye, "Noting Councilmember Ellis's no on item 4.2, the motion passes with a vote of 6 ayes.").reading;
    expect(files(counted)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(votersOf(counted.decisions[0], "aye")).toEqual(others("ellis"));
    expect(votersOf(counted.decisions[0], null)).toEqual(["ellis"]);
  });

  it("adds to what the motion noted on the same item, and never replaces it", () => {
    for (const after of ["Noting Councilmember Ellis's no on item 4.2 as well.", "Also noting a no on item 4.2 from Councilmember Ellis.", "Noting Councilmember Ellis's no on item 4.2 too."]) {
      const { reading } = consent("noting a no on item 4.2 from Councilmember Dunn.", allAye, passes, after);
      expect(files(reading), after).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
      expect(votersOf(reading.decisions[0], "no"), after).toEqual(["dunn", "ellis"]);
      expect(votersOf(reading.decisions[0], "aye"), after).toEqual(others("dunn", "ellis"));
      expect(votersOf(reading.decisions[1], "aye"), after).toEqual(everyone);
    }
  });

  it("says the same as the motion did without changing anything", () => {
    const { reading } = consent("noting Councilmember Dunn's no on item 4.2.", allAye, passes, "Noting Councilmember Dunn's no on item 4.2 as well.");
    expect(votersOf(reading.decisions[0], "no")).toEqual(["dunn"]);
    expect(votersOf(reading.decisions[0], null)).toEqual([]);
  });

  it("leaves a member blank on an item when it gives them another vote than was stated before", () => {
    // The motion said no; after the roll call the clerk says abstaining. Neither is taken for Dunn.
    const clerkTwice = consent("noting Councilmember Dunn's no on item 4.2.", allAye, passes, "Noting Councilmember Dunn abstaining on item 4.2.").reading;
    expect(files(clerkTwice)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(votersOf(clerkTwice.decisions[0], null)).toEqual(["dunn"]);
    expect(votersOf(clerkTwice.decisions[0], "aye")).toEqual(others("dunn"));
    expect(clerkTwice.decisions[0].votes.find((vote) => vote.memberId === "dunn")?.blankReason).toMatch(/^Two different votes were stated for this member on this item: “Councilmember Dunn's no on item 4\.2” and then “Councilmember Dunn abstaining on item 4\.2”\. Listen at 0:00:\d\d\.$/);

    // Dunn said no in the roll call; after it the clerk notes an abstention for Dunn.
    const ownThenClerk = consent(plainly, allAye.replace("Councilmember Dunn? Aye.", "Councilmember Dunn? No on 4.2, aye on the rest."), passes, "Noting Councilmember Dunn's abstention on item 4.2.").reading;
    expect(votersOf(ownThenClerk.decisions[0], null)).toEqual(["dunn"]);
    expect(votersOf(ownThenClerk.decisions[0], "aye")).toEqual(others("dunn"));
    expect(votersOf(ownThenClerk.decisions[1], "aye")).toEqual(everyone);
  });

  it("names an item that is not part of the motion: that member is blank on everything, as with a note in the motion", () => {
    const { reading } = consent(plainly, allAye, passes, "Noting Councilmember Ellis's no on item 7.1 as well.");
    expect(reading.decisions).toHaveLength(1);
    expect(votersOf(reading.decisions[0], null)).toEqual(["ellis"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(others("ellis"));
  });

  it("does not take the count that follows it for an item number", () => {
    // "…on item 4.2. 5 ayes, 1 no." The 5 counts ayes; it is not item 4.5.
    const { reading } = consent(plainly, allAye, "5 ayes, 1 no. Motion passes.", "Noting Councilmember Ellis's no on item 4.2.");
    expect(reading.rollCalls[0].exceptions.map((exception) => [exception.memberId, exception.answer, exception.refs])).toEqual([["ellis", "no", ["4.2"]]]);
    expect(files(reading)[0]).toEqual(["41-0202"]);
  });
});

describe("a half-read note after the roll call", () => {
  it("blanks its item for everyone and nothing else", () => {
    const { reading } = consent(plainly, allAye, passes, "Oh, I did not know we were on that one. Sorry. Noting Councilmember 5's no on item 4.2 as well.");
    expect(reading.unlinked).toEqual([]);
    expect(reading.rollCalls[0].partialNotes).toMatchObject([{ answer: "no", refs: ["4.2"], why: "no-name", named: [] }]);
    expect(reading.rollCalls[0].partialNotes?.[0].evidence.from).toBeGreaterThanOrEqual(reading.rollCalls[0].span.to);
    expect(files(reading)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    const [launch, rest] = reading.decisions;
    expect(launch.result).toBe("passed");
    expect(votersOf(launch, null)).toEqual(everyone);
    for (const vote of launch.votes) expect(vote.blankReason).toMatch(/^A vote of “no” was noted on this item with no name that could be read: “Councilmember 5's no on item 4\.2 as well”\. Listen at 0:00:\d\d\.$/);
    expect(votersOf(rest, "aye")).toEqual(everyone);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("After the roll call a vote on 4.2 is noted in words that do not settle whose it is"))).toBe(true);
  });

  it("gives a reason that covers the note in the motion and the note after the roll call", () => {
    const { reading } = consent("noting nos on item 4.2 from Councilmember Frost and a no on item 4.4 from Councilmembers Dunn and Ellis.", allAye, passes, "Noting Councilmember 5's no on item 4.2 as well.");
    expect(reading.rollCalls[0].partialNotes).toMatchObject([
      { refs: ["4.2"], why: "one-name-for-several", named: ["frost"] },
      { refs: ["4.2"], why: "no-name" },
    ]);
    expect(files(reading)).toEqual([["41-0202"], ["41-0204"], ["41-0201", "41-0203", "41-0205"]]);
    const [launch, benches, rest] = reading.decisions;
    expect(votersOf(launch, null)).toEqual(everyone);
    for (const vote of launch.votes) {
      expect(vote.blankReason).toMatch(
        /^More than one vote of “no” was noted on this item and one name could be read, so it is not known whose they are: “nos on item 4\.2 from Councilmember Frost”\. A vote of “no” was noted on this item with no name that could be read: “Councilmember 5's no on item 4\.2 as well”\. Listen at 0:00:\d\d\.$/,
      );
    }
    expect(votersOf(benches, "no")).toEqual(["dunn", "ellis"]);
    expect(votersOf(rest, "aye")).toEqual(everyone);
  });

  it("takes away a vote the motion noted for a named member on that item", () => {
    // Dunn's no was stated plainly. The note after the roll call is about somebody the reader cannot
    // name, and for all it knows that is a correction of what was said about Dunn.
    const { reading } = consent("noting a no on item 4.2 from Councilmember Dunn.", allAye, passes, "Noting Councilmember 5's abstention on item 4.2 as well.");
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("still stops the whole roll call when it names an item that is not part of the motion", () => {
    const { reading } = consent(plainly, allAye, passes, "Noting Councilmember 5's no on item 7.1 as well.");
    refused(reading);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The motion notes a vote on 7.1, which is not among the items of this roll call"))).toBe(true);
  });

  it("is still read when nothing is announced after it, and then nothing is stated about its item", () => {
    const { reading } = consent(plainly, allAye, "Thank you. We will now hear from the public.", "Noting Councilmember 5's no on item 4.2 as well.");
    expect(reading.rollCalls[0].announcement).toBeNull();
    expect(reading.rollCalls[0].partialNotes).toMatchObject([{ refs: ["4.2"], why: "no-name" }]);
    expect(files(reading)).toEqual([["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });
});

describe("words after the roll call that note a vote on nothing that can be read", () => {
  it("stop the whole roll call when they name no member either", () => {
    const after = "Can I be recorded as abstaining on the towing contract?";
    const { reading } = consent(plainly, allAye, passes, after);
    refused(reading);
    expect(reading.rollCalls[0].unreadNotes?.length).toBeGreaterThan(0);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("After the roll call a vote is noted in words that could not be read"))).toBe(true);
    // The roll call says why nothing narrower is safe.
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("Any member's vote on any item of this roll call may be the one meant"))).toBe(true);
  });

  it("cost the member they name, and nobody else", () => {
    for (const after of ["Noting Councilmember Ellis's no as well.", "Sorry, Councilmember Ellis abstains."]) {
      const { reading } = consent(plainly, allAye, passes, after);
      expect(reading.unlinked, after).toEqual([]);
      expect(reading.decisions, after).toHaveLength(1);
      expect(votersOf(reading.decisions[0], null), after).toEqual(["ellis"]);
      expect(votersOf(reading.decisions[0], "aye"), after).toEqual(others("ellis"));
    }
    // The items that were read carry the noted vote; the member is blank on the others.
    const { reading } = consent(plainly, allAye, passes, "Noting Councilmember Ellis's no on items 4.2 through 4.4 as well.");
    expect(reading.unlinked).toEqual([]);
    const launch = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "41-0202"));
    expect(launch?.items).toHaveLength(1);
    expect(votersOf(launch!, "no")).toEqual(["ellis"]);
    const rest = reading.decisions.find((decision) => decision.items.length > 1);
    expect(votersOf(rest!, null)).toEqual(["ellis"]);
    expect(votersOf(rest!, "aye")).toEqual(others("ellis"));
  });

  it("do not, when they are the count", () => {
    // "1 abstention" counts votes. It is the announcement's business, and it notes nobody's vote.
    const calls = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro? Abstain.");
    for (const announced of ["Motion passes with 5 ayes, 1 abstention.", "Motion passes with 5 ayes and one abstention.", "5 ayes, 1 recusal. Motion passes."]) {
      const { reading } = consent(plainly, calls, announced);
      expect(reading.unlinked, announced).toEqual([]);
      expect(reading.rollCalls[0].unreadNotes, announced).toBeUndefined();
      expect(reading.decisions, announced).toHaveLength(1);
      expect(votersOf(reading.decisions[0], "abstain"), announced).toEqual(["castro"]);
      expect(votersOf(reading.decisions[0], "aye"), announced).toEqual(others("castro"));
    }
  });

  it("do not, when they say again what that member answered", () => {
    const calls = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro? Abstain.");
    const said = consent(plainly, calls, "Motion passes with 5 ayes, Councilmember Castro abstaining.").reading;
    expect(said.unlinked).toEqual([]);
    expect(votersOf(said.decisions[0], "abstain")).toEqual(["castro"]);
    // The same words when Castro answered aye are news, and no item says what they are about: Castro
    // is blank on the roll call, and nobody else is.
    const news = consent(plainly, allAye, "Motion passes with 5 ayes, Councilmember Castro abstaining.").reading;
    expect(news.unlinked).toEqual([]);
    expect(votersOf(news.decisions[0], null)).toEqual(["castro"]);
    expect(votersOf(news.decisions[0], "aye")).toEqual(others("castro"));
  });

  it("are not looked for past the end of the announcement", () => {
    const { reading } = consent(plainly, allAye, "Motion passes with a vote of 6 ayes. Thank you. Moving on to item 7.1. Councilmember Ellis has said she is a no on item 7.1.");
    expect(reading.unlinked).toEqual([]);
    expect(reading.rollCalls[0].exceptions).toEqual([]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });
});
