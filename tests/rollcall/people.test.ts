import { describe, expect, it } from "vitest";
import { partyLetter, personFromVote, readPeople, rosterOf } from "../../convex/rollcall/people";
import { fixture } from "./helpers";

// Five people from the public list, each exactly as it has them: a senator, a representative, Puerto
// Rico's Resident Commissioner, a senator sworn in days ago, and a senator who was a representative before.
const people = readPeople(JSON.parse(fixture("legislators-current-cut.json")));

describe("the list of members that volunteers keep", () => {
  it("makes a row for each, from their latest term", () => {
    expect(people).toHaveLength(5);
    expect(people[0]).toEqual({
      who: "B001267",
      senateId: "S330",
      chamber: "senate",
      name: "Michael F. Bennet",
      lastName: "Bennet",
      party: "D",
      state: "CO",
      district: null,
      phone: "202-224-5852",
      office: "261 Russell Senate Office Building Washington DC 20510",
      site: "https://www.bennet.senate.gov",
      termEnds: "2029-01-03",
      seated: true,
      termBegan: "2023-01-03",
    });
    expect(people[1]).toMatchObject({ who: "D000197", senateId: null, chamber: "house", name: "Diana DeGette", state: "CO", district: 1, party: "D" });
    expect(people[2]).toMatchObject({ who: "H001103", chamber: "house", state: "PR", district: 0 });
  });

  it("leaves blank what the list does not have yet", () => {
    expect(people[3]).toMatchObject({ who: "B000944", name: "Sherrod Brown", chamber: "senate", state: "OH", phone: null, office: null, site: null });
  });

  it("seats somebody where they sit now, not where they sat before", () => {
    expect(people[4]).toMatchObject({ who: "H001082", senateId: "S442", name: "Kevin Hern", chamber: "senate", state: "OK", district: null });
  });

  it("keeps the day each present term began, which says whether a chamber's list could know the member yet", () => {
    expect(people.map((person) => [person.lastName, person.termBegan])).toEqual([
      ["Bennet", "2023-01-03"],
      ["DeGette", "2025-01-03"],
      ["Hernández Rivera", "2025-01-03"],
      // Sworn in days ago, and months ago.
      ["Brown", "2026-12-15"],
      ["Hern", "2026-11-30"],
    ]);
  });

  it("skips an entry with no id or no term, and refuses something that is not a list", () => {
    expect(readPeople([{ name: { last: "Nobody" } }, { id: { bioguide: "X000001" }, name: { last: "Termless" }, terms: [] }])).toEqual([]);
    expect(() => readPeople(null)).toThrow("not a list");
    expect(() => readPeople({})).toThrow("not a list");
    expect([partyLetter("Democrat"), partyLetter("Republican"), partyLetter("Independent")]).toEqual(["D", "R", "I"]);
  });
});

describe("turning a vote file's lines into ballots", () => {
  const known = people.map(({ who, senateId, state }) => ({ who, senateId, state }));

  it("gives a senator the id the House would use, when the list has one", () => {
    const { ballots, strangers } = rosterOf(known).place("senate", [{ id: "S330", name: "Michael Bennet", lastName: "Bennet", party: "D", state: "CO", vote: "nay" }]);
    expect(ballots).toEqual([{ who: "B001267", state: "CO", vote: "nay" }]);
    expect(strangers).toEqual([]);
  });

  it("uses the member's own state where the House prints a placeholder", () => {
    const { ballots } = rosterOf(known).place("house", [{ id: "H001103", name: "Hernández", lastName: "Hernández", party: "D", state: "XX", vote: "not-voting" }]);
    expect(ballots).toEqual([{ who: "H001103", state: "PR", vote: "not-voting" }]);
  });

  it("makes a row from the vote file for somebody who is not on the list, once", () => {
    const roster = rosterOf(known);
    const graham = { id: "S293", name: "Lindsey Graham", lastName: "Graham", party: "R", state: "SC", vote: "yea" };
    const boebert = { id: "B000825", name: "Boebert", lastName: "Boebert", party: "R", state: "CO", vote: "yea" };
    const first = roster.place("senate", [graham]);
    expect(first.ballots).toEqual([{ who: "S293", state: "SC", vote: "yea" }]);
    expect(first.strangers).toEqual([
      { who: "S293", senateId: "S293", chamber: "senate", name: "Lindsey Graham", lastName: "Graham", party: "R", state: "SC", district: null, phone: null, office: null, site: null, termEnds: null, seated: false },
    ]);
    // The next roll call of the same run does not send the same person again.
    expect(roster.place("senate", [{ ...graham, vote: "nay" }])).toEqual({ ballots: [{ who: "S293", state: "SC", vote: "nay" }], strangers: [] });
    expect(roster.place("house", [boebert]).strangers).toEqual([personFromVote("house", boebert)]);
    expect(personFromVote("house", boebert)).toMatchObject({ who: "B000825", senateId: null, chamber: "house", seated: false });
  });

  it("does not take a representative's id for a senator's", () => {
    // In the House, an id is looked up as the House's own, never as a Senate id.
    const { ballots, strangers } = rosterOf(known).place("house", [{ id: "S330", name: "Somebody", lastName: "Somebody", party: "D", state: "CO", vote: "yea" }]);
    expect(ballots).toEqual([{ who: "S330", state: "CO", vote: "yea" }]);
    expect(strangers).toHaveLength(1);
  });
});
