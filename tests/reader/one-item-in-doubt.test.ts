// What a roll call is on when a number was said nearby, and what one vote on one item costs.
//
// Three council meetings lost their whole consent calendar to one member's "no" on one of its items:
// noted after the roll call with the name cut off, noted with the name misheard beside a number the
// clerk put right, and said by the member herself in the middle of the roll call. Two of them also
// had a vote tied to a consent item because its number was said nearby. Each rule here is what the
// reader does instead, with the cases it still refuses.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Reading } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";
import { allAye, castroExcused, consent, everyone, files, passes, roster, say } from "./made-up";

/** A consent calendar of five items, then three items taken one at a time, one of them in two parts. */
const agenda: AgendaLine[] = [
  { id: "h3", order: 1, agendaNumber: "3", fileNumber: null, title: "MODIFICATIONS TO THE AGENDA", matterType: null },
  { id: "h4", order: 2, agendaNumber: "4", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  { id: "guards", order: 3, agendaNumber: "4.1", fileNumber: "41-0201", title: "A resolution awarding a contract for school crossing guards", matterType: "Resolution" },
  { id: "launch", order: 4, agendaNumber: "4.2", fileNumber: "41-0202", title: "A resolution setting fees for the municipal boat launch", matterType: "Resolution" },
  { id: "alley", order: 5, agendaNumber: "4.3", fileNumber: "41-0203", title: "An ordinance vacating the alley behind Juniper Street", matterType: "Ordinance" },
  { id: "benches", order: 6, agendaNumber: "4.4", fileNumber: "41-0204", title: "A resolution accepting a donation of park benches", matterType: "Resolution" },
  { id: "towing", order: 7, agendaNumber: "4.5", fileNumber: "41-0205", title: "A resolution renewing the contract for vehicle towing", matterType: "Resolution" },
  { id: "h5", order: 8, agendaNumber: "5", fileNumber: null, title: "ACTION ON OTHER ITEMS", matterType: null },
  { id: "planning", order: 9, agendaNumber: "5.1", fileNumber: "51-0301", title: "A resolution confirming an appointment to the planning commission", matterType: "Resolution" },
  { id: "union", order: 10, agendaNumber: "5.2", fileNumber: "51-0302", title: "A resolution approving the agreement with the firefighters union", matterType: "Resolution" },
  { id: "salary", order: 11, agendaNumber: null, fileNumber: "51-0303", title: "2) An ordinance amending the salary schedule for firefighters", matterType: "Ordinance" },
  { id: "audit", order: 12, agendaNumber: "5.3", fileNumber: "51-0304", title: "A resolution receiving the audit of the capital program", matterType: "Resolution" },
];
const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
/** Talk long enough that what was said before it is no longer part of the words that introduce the roll call. */
const debate =
  "Thank you. The staff report is in the packet. This has been before the committee twice and it comes with a recommendation. I have been through the figures with the department and I am satisfied with them. The department has answered every question that was put to it. I would ask my colleagues to support it tonight. Are there any other questions from the council? Seeing none, we will go to the vote.";
const movedBy = "moved by Councilmember Abel, seconded by Councilmember Boone.";
const calendar = ["41-0201", "41-0202", "41-0203", "41-0204", "41-0205"];
const without = (...left: string[]) => calendar.filter((file) => !left.includes(file));
const decisionOn = (reading: Reading, file: string) => reading.decisions.find((decision) => filesOf(decision).includes(file));
const voteOf = (reading: Reading, file: string, memberId: string) => decisionOn(reading, file)?.votes.find((vote) => vote.memberId === memberId);

describe("a roll call with no number in its own words", () => {
  const takenUp = "Going to item 5.2, adopt a resolution approving the agreement with the firefighters union. We will hear from the speakers on this item.";
  const inPassing = "I want to point to another item on tonight's agenda, item 4.3, an ordinance vacating the alley behind Juniper Street, where the same thing happened. Thank you.";
  const onRoll = `On roll, a motion ${movedBy}`;

  it("is on the item the announcement names, when another item was named after it was taken up", () => {
    const reading = read(`${takenUp} ${inPassing} ${debate} ${onRoll} ${allAye} Item 5.2 and both pieces of legislation were approved with 6 ayes.`);
    expect(files(reading)).toEqual([["51-0302", "51-0303"]]);
    expect(reading.decisions[0]).toMatchObject({ motion: "passage", result: "passed", announcedAyes: 6 });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
    // The consent item named in passing is not decided, so the calendar's own roll call still holds it.
    expect(decisionOn(reading, "41-0203")).toBeUndefined();
  });

  it("is tied to nothing when the announcement names an item that was not taken up before it", () => {
    const reading = read(`${takenUp} ${inPassing} ${debate} ${onRoll} ${allAye} Item 5.3 was approved with 6 ayes.`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The announcement names"))).toBe(true);
  });

  it("is tied to nothing when the words that introduce it name one item and the announcement another", () => {
    // No debate in between: the item named in passing stands in the words that introduce the roll call.
    const reading = read(`${takenUp} ${inPassing} ${onRoll} ${allAye} Item 5.2 and both pieces of legislation were approved with 6 ayes.`);
    expect(reading.decisions).toEqual([]);
    expect(reading.rollCalls[0].problems).toContain("The item named before the roll call and the item named in the announcement are different.");
  });

  it("is on the item taken up, as before, when the announcement names no item or the same one", () => {
    for (const announced of [passes, "Item 5.2 was approved with 6 ayes."]) {
      const reading = read(`${takenUp} ${debate} ${onRoll} ${allAye} ${announced}`);
      expect(files(reading), announced).toEqual([["51-0302", "51-0303"]]);
    }
  });
});

describe("three items named close together", () => {
  const motion = `On the motion to adopt, ${movedBy}`;

  it("are not one list when they stand in different parts of the agenda", () => {
    // Two consent items are named while the agenda is modified; then an item of another part is taken up.
    const modified = "Moving to item 3, modifications to the agenda. The request is that you continue items 4.3 and 4.4 to the next council meeting. Thank you. 4.3, 4.4. Yes.";
    const reading = read(`${modified} Skipping to item 5.1, to be taken out of order. Adopt a resolution confirming an appointment to the planning commission. ${debate} ${motion} ${allAye} ${passes}`);
    expect(files(reading)).toEqual([["51-0301"]]);
  });

  it("are one list, as before, when they stand under one heading of the agenda", () => {
    const list = "Item 5.1, a resolution confirming an appointment to the planning commission. Item 5.2, a resolution approving the agreement with the firefighters union. Item 5.3, a resolution receiving the audit of the capital program.";
    const reading = read(`${list} ${debate} ${motion} ${allAye} ${passes}`);
    expect(files(reading)).toEqual([["51-0301", "51-0302", "51-0303", "51-0304"]]);
  });
});

describe("a count said of one item after the roll call", () => {
  const noted = "with the no vote for 4.3 from Councilmember Castro.";

  it("is not the roll call's count, and a note that says a full note again is that note", () => {
    const { reading } = consent(noted, allAye, "The consent calendar has been approved with 6 ayes and noting the 1 no vote on item 4.3.");
    expect(reading.unlinked).toEqual([]);
    expect(reading.rollCalls[0].partialNotes).toBeUndefined();
    expect(reading.rollCalls[0].announcement).toMatchObject({ ayes: 6, noes: null, result: "passed" });
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The clerk announced"))).toBe(false);
    expect(files(reading)).toEqual([["41-0203"], without("41-0203")]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["castro"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone.filter((id) => id !== "castro"));
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("still is the count when it is said of the roll call", () => {
    const calls = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro? No.");
    const { reading } = consent("as read.", calls, "The consent calendar has been approved with 5 ayes, 1 no.");
    expect(reading.rollCalls[0].announcement).toMatchObject({ ayes: 5, noes: 1 });
    expect(votersOf(reading.decisions[0], "no")).toEqual(["castro"]);
  });

  it("puts the item in doubt when it may be telling something new", () => {
    // More votes than are known, another item, another kind of vote: each may be somebody else's.
    const cases: [string, string][] = [
      ["The consent calendar has been approved with 6 ayes and noting the 2 no votes on item 4.3.", "41-0203"],
      ["The consent calendar has been approved with 6 ayes and noting the 1 no vote on item 4.4.", "41-0204"],
      ["The consent calendar has been approved with 6 ayes and noting the 1 abstention on item 4.3.", "41-0203"],
    ];
    for (const [announced, file] of cases) {
      const { reading } = consent(noted, allAye, announced);
      expect(reading.rollCalls[0].partialNotes, announced).toHaveLength(1);
      expect(votersOf(decisionOn(reading, file)!, null), announced).toEqual(everyone);
      // The rest of the calendar is decided.
      expect(votersOf(decisionOn(reading, "41-0201")!, "aye"), announced).toEqual(everyone);
    }
  });
});

describe("a vote noted on a calendar item the reader had left out in doubt", () => {
  const inDoubt = "with item 4.2 as discussed earlier,";

  it("is about that item: the rest of the calendar is decided", () => {
    const { reading } = consent(`${inDoubt} and noting a no vote on item 4.2.`);
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([without("41-0202")]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("A vote of “no” was noted on 4.2, about which nothing is stated from this roll call"))).toBe(true);
  });

  it("takes nothing from a named member's other votes", () => {
    const { reading } = consent(`${inDoubt} and noting Councilmember Castro's no on item 4.2.`);
    expect(files(reading)).toEqual([without("41-0202")]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });

  it("still stops the roll call when the item was decided by a roll call of its own", () => {
    const earlier = `Item 4.3, an ordinance vacating the alley behind Juniper Street. There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 4.3. ${allAye} ${passes}`;
    const later = `There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve the consent calendar, noting a no vote on item 4.3. ${allAye} ${passes}`;
    const reading = read(`${earlier} ${later}`);
    expect(files(reading)).toEqual([["41-0203"]]);
    expect(reading.unlinked).toEqual([1]);
  });
});

describe("a number the clerk puts right, and an amendment named before its item", () => {
  it("leave the number taken back alone and keep the amended item in the calendar", () => {
    for (const note of ["noting the amendments made to item 4.2— I'm sorry, 4.4.", "noting the amendment to item 4.4."]) {
      const { reading } = consent(note);
      expect(files(reading), note).toEqual([calendar]);
      expect(votersOf(reading.decisions[0], "aye"), note).toEqual(everyone);
    }
  });

  it("still leave out a number said for a reason the words do not show", () => {
    // Nothing between the two numbers puts the first right, and nothing says what is done with either.
    const { reading } = consent("with item 4.2— and then 4.4 as discussed.");
    expect(files(reading)).toEqual([without("41-0202", "41-0204")]);
  });
});

describe("a member who answers her name with her vote on one item", () => {
  const statement = "I would like to register a no vote on item 4.3 due to the waivers for not complying with our purchasing rules.";
  const saidBack = "Okay, in the future, please do those on item 3. Council member, that was an aye on the rest of the consent calendar? Yes.";
  const others = "Councilmember Castro is excused. Councilmember Dunn? Aye. Councilmember Ellis? Aye. Councilmember Frost? Aye.";
  const calls = (boone: string) => `Councilmember Abel? Aye. Councilmember Boone? ${boone} ${others}`;
  const fiveAyes = "The consent calendar passes with a vote of 5 ayes.";

  it("is read: her no on that item, her aye on the rest, and the roll call goes on through it", () => {
    const { reading } = consent("as read.", calls(`${statement} Otherwise, aye. ${saidBack}`), fiveAyes);
    expect(reading.rollCalls).toHaveLength(1);
    expect(reading.rollCalls[0].calls.map((call) => call.memberId)).toEqual(everyone);
    expect(reading.rollCalls[0].unreadNotes).toBeUndefined();
    expect(files(reading)).toEqual([["41-0203"], without("41-0203")]);
    expect(voteOf(reading, "41-0203", "boone")).toMatchObject({ vote: "no", settledBy: "exception" });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["abel", "dunn", "ellis", "frost"]);
    expect(votersOf(reading.decisions[0], "excused")).toEqual(["castro"]);
    expect(voteOf(reading, "41-0201", "boone")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(reading.decisions[1]).toMatchObject({ announcedAyes: 5, checks: { matchesAnnouncement: true } });
  });

  it("takes no answer for the rest from words that do not agree", () => {
    const { reading } = consent("as read.", calls(`${statement} Otherwise, aye. Council member, that was a no on the rest of the consent calendar? Yes.`), "The consent calendar passes.");
    expect(voteOf(reading, "41-0203", "boone")).toMatchObject({ vote: "no" });
    expect(voteOf(reading, "41-0201", "boone")).toMatchObject({ vote: null });
    expect(voteOf(reading, "41-0201", "abel")).toMatchObject({ vote: "aye" });
  });

  it("is not read as her own when it names another member", () => {
    const { reading } = consent("as read.", calls("I would like to note Councilmember Dunn's no vote on item 4.3. Otherwise, aye."), fiveAyes);
    const boone = reading.rollCalls.flatMap((rollCall) => rollCall.calls).find((call) => call.memberId === "boone");
    expect(boone?.exceptions ?? []).toEqual([]);
    // Nobody is stated to have voted no on that item from words whose speaker is not known.
    for (const decision of reading.decisions) expect(votersOf(decision, "no")).toEqual([]);
  });

  it("holds a roll call together when it was left hanging on a member who spoke at length", () => {
    const protest = "How are we voting on something we did not even see? We did not see the second presentation. We only saw one of the two presentations tonight, and nobody told us that they were being taken together. He said it out loud. But we did not see it on the screen, so how can anybody say aye on something we did not see? Are you an aye or a no? Aye.";
    const { reading } = consent("as read.", calls(protest), fiveAyes);
    // The clerk had called Boone and nothing was announced: the roll call goes on at the next name.
    expect(reading.rollCalls).toHaveLength(1);
    expect(reading.rollCalls[0].calls.map((call) => call.memberId)).toEqual(everyone);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["abel", "boone", "dunn", "ellis", "frost"]);
    expect(votersOf(reading.decisions[0], "excused")).toEqual(["castro"]);
  });
});

describe("another vote stated for a member after the roll call", () => {
  it("leaves that member blank, and the count does not lean on either vote", () => {
    const { reading } = consent("as read.", castroExcused, "Motion passes with a vote of 5 ayes.", "Do you want to vote from back there? There's an aye from long distance, aye from Councilmember Castro, and aye from myself.");
    expect(files(reading)).toEqual([calendar]);
    const castro = voteOf(reading, "41-0201", "castro");
    expect(castro?.vote).toBeNull();
    expect(castro?.blankReason).toMatch(/^Two different votes were stated for this member in this roll call: “Castro is excused” and then “aye from Councilmember Castro”\. Listen at /);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone.filter((id) => id !== "castro"));
  });

  it("changes nothing when it says what the member answered, or names the member in another sentence", () => {
    const same = consent("as read.", castroExcused, "the consent calendar passes with a vote of 5 ayes.", "Noting that Councilmember Castro is excused,").reading;
    expect(votersOf(same.decisions[0], "excused")).toEqual(["castro"]);
    const apart = consent("as read.", allAye, passes, "Thank you, Councilmember Dunn. No further speakers.").reading;
    expect(votersOf(apart.decisions[0], "aye")).toEqual(everyone);
  });
});
