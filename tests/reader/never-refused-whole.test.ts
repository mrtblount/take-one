// A roll call that has been tied to its lines is not thrown away whole when the doubt has a name.
//
// Four consent calendars in a row were found and then refused whole over one clause of the clerk's
// statement of the motion, or one member's words in the roll call. Every reason the reader had for
// refusing a tied roll call now ends as the narrowest blank the words allow:
//
//   a doubt that names a member costs that member;
//   a doubt that names an item costs that item for everyone;
//   a doubt that names neither still costs the whole roll call, and the roll call says why.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { Reading } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";
import { agenda, allAye, consent, consentRead, everyone, files, motion, passes, roster, say } from "./made-up";

const calendar = ["41-0201", "41-0202", "41-0203", "41-0204", "41-0205"];
const without = (...left: string[]) => calendar.filter((file) => !left.includes(file));
const others = (...ids: string[]) => everyone.filter((id) => !ids.includes(id));
const on = (reading: Reading, file: string) => reading.decisions.find((decision) => filesOf(decision).includes(file));
const SAYS_WHY = "nothing narrower than the whole roll call is safe to leave out";
const refusedWhole = (reading: Reading) => {
  expect(reading.decisions).toEqual([]);
  expect(reading.unlinked).toEqual([0]);
  expect(reading.rollCalls[0].problems.some((problem) => problem.includes(SAYS_WHY))).toBe(true);
};

describe("a doubt that names a member costs that member", () => {
  it("a named note whose list of items goes on: the noted vote stands on the items read, and the member is blank on the others", () => {
    const { reading } = consent("noting Councilmember Dunn's no on item 4.3 and the one after it.");
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([["41-0203"], without("41-0203")]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["dunn"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(others("dunn"));
    expect(votersOf(reading.decisions[1], null)).toEqual(["dunn"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(others("dunn"));
  });

  it("\"and the amendment …\" is the next clause of the motion, not more of the list: nobody is blank", () => {
    const { reading } = consent("noting Councilmember Dunn's no on item 4.3 and the amendment read in for item 4.4.");
    expect(files(reading)).toEqual([["41-0203"], without("41-0203")]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["dunn"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("a note with no item that names whose vote it is, in the motion: that member is blank on the roll call", () => {
    for (const note of ["noting Councilmember Ellis's abstention.", "noting the no vote from Councilmember Ellis."]) {
      const { reading } = consent(note);
      expect(reading.unlinked, note).toEqual([]);
      expect(files(reading), note).toEqual([calendar]);
      expect(votersOf(reading.decisions[0], null), note).toEqual(["ellis"]);
      expect(votersOf(reading.decisions[0], "aye"), note).toEqual(others("ellis"));
      expect(reading.decisions[0].votes.find((vote) => vote.memberId === "ellis")?.blankReason, note).toMatch(/was noted for this member on items that could not all be read/);
    }
  });
});

describe("a doubt that names an item costs that item for everyone", () => {
  it("a vote on an item said inside the roll call by nobody known", () => {
    // Other talk comes between the last name called and the statement, so it is not clear whose it is.
    const calls = allAye.replace("Councilmember Boone? Aye.", "Councilmember Boone? Aye. Sorry about that, go ahead. No on 4.3.");
    const { reading } = consent("as read.", calls);
    expect(reading.unlinked).toEqual([]);
    expect(reading.rollCalls[0].partialNotes).toMatchObject([{ refs: ["4.3"], why: "no-name" }]);
    expect(files(reading)).toEqual([["41-0203"], without("41-0203")]);
    expect(votersOf(on(reading, "41-0203")!, null)).toEqual(everyone);
    expect(votersOf(on(reading, "41-0201")!, "aye")).toEqual(everyone);
  });

  it("a number in the consent motion that nothing placed, when it is an item of the calendar", () => {
    const { reading } = consent("with file 41-0203 as it was discussed.");
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([without("41-0203")]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });
});

describe("a number in the announcement of a calendar vote", () => {
  it("qualifies the motion and is not what the motion is on", () => {
    // Before, the roll call was tied to item 4.3 alone, and the rest of the calendar was lost.
    const { reading } = consent("as read.", allAye, "Item 4.3 and the rest of the consent calendar are approved with 6 ayes.");
    expect(files(reading)).toEqual([calendar]);
    expect(reading.decisions[0]).toMatchObject({ kind: "together", motion: "passage", result: "passed", announcedAyes: 6 });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });
});

describe("a doubt that names neither a member nor an item", () => {
  it("still costs the whole roll call, and the roll call says why", () => {
    // A count of votes that are somebody's, a note on a number that is nothing on the agenda, and a
    // statement about "the rest" by nobody known.
    refusedWhole(consent("noting two abstentions.").reading);
    refusedWhole(consent("noting a no vote on item 9.9.").reading);
    const calls = allAye.replace("Councilmember Boone? Aye.", "Councilmember Boone? Aye. Sorry about that, go ahead. Aye on everything except the last two.");
    refusedWhole(consent("as read.", calls).reading);
  });

  it("so does a note that names a member in words shared with a half-read note", () => {
    // "Abstentions … from Castro" speaks of more members than it names, and the second note took
    // Castro's name from it: which reading of those words is right is not known, and the list of the
    // second goes on.
    const text = `${consentRead} ${motion} noting abstentions on item 4.2 from Castro and a no vote on item 4.2 and the one after it from Council Members Ellis and Dunn. ${allAye} ${passes}`;
    const reading = readMeeting(say(text), roster, agenda);
    expect(reading.decisions).toEqual([]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes(SAYS_WHY))).toBe(true);
  });
});
