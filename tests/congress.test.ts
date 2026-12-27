import { describe, expect, it } from "vitest";
import { placeOf, PLACES, poleOf, sheetOfVotes, tabOf } from "../src/congress/places";
import { bare, billPage, byDay, clipped, endOf, headlineOf, howOften, isDay, isProcedure, markFor, nextToTake, paperOf, peopleOn, pilesOf, seatOf, stampOf, summaryOf, tallyOf, wordFor, type Ballot, type RollCall } from "../src/congress/words";

type Printed = Parameters<typeof headlineOf>[0];
const printed = (more: Partial<Printed>): Printed => ({ chamber: "house", kind: "passage", question: "On Passage", title: "", about: null, measure: null, amendment: null, ...more });

const ballot = (lastName: string, vote: string, more: Partial<Ballot> = {}): Ballot => ({
  who: lastName, name: `Pat ${lastName}`, lastName, party: "D", state: "CO", chamber: "house", district: 1, phone: null, office: null, seated: true, vote, ...more,
});
const cast = (date: string, chamber: RollCall["chamber"], ballots: Ballot[] = []) => ({ date, chamber, ballots });

describe("places with a seat in Congress", () => {
  it("knows fifty states, D.C. and five territories, the states first", () => {
    expect(PLACES).toHaveLength(56);
    expect(PLACES.filter(({ isState }) => isState)).toHaveLength(50);
    expect(PLACES[0].name).toBe("Alabama");
    expect(PLACES[50].isState).toBe(false);
  });
  it("takes a code however it is typed, and nothing that is not one", () => {
    expect(placeOf("co")).toMatchObject({ code: "CO", name: "Colorado", said: "Colorado" });
    expect(placeOf("dc")?.said).toBe("the District of Columbia");
    for (const not of ["zz", "", undefined, "Colorado", "constructor", "__"]) expect(placeOf(not)).toBeNull();
  });
  it("gives each page an address", () => {
    const co = { code: "CO" };
    expect([poleOf(co), poleOf(co, "2026-12-20"), sheetOfVotes(co), tabOf(co, "house-2026-383", "C001121")]).toEqual([
      "/congress/co", "/congress/co/2026-12-20", "/congress/co/votes", "/congress/co/house-2026-383/C001121",
    ]);
  });
});

describe("a roll call's headline", () => {
  it("is the bill's own name when it has one", () => {
    expect(headlineOf(printed({ title: "Export Controls Modernization Act", measure: "S. 6088" }))).toBe("Export Controls Modernization Act");
  });
  it("loses the legal wrapping of a long title, and says when it was cut", () => {
    expect(bare("A bill to authorize support for Ukraine, and for other purposes.")).toBe("authorize support for Ukraine");
    const head = headlineOf(printed({ title: "To direct the Secretary of Agriculture to convey certain National Forest System land located in Franklin County, Mississippi, and for other purposes" }));
    expect(head).toBe("Direct the Secretary of Agriculture to convey certain National Forest System land…");
  });
  it("uses the line that says what a Senate bill is, not the one with only its number", () => {
    expect(headlineOf(printed({ chamber: "senate", question: "On Passage of the Bill", title: "H.R. 6644, as amended", about: "A bill a bill to increase the supply of housing in America, and for other purposes.", measure: "H.R. 6644" }))).toBe("Increase the supply of housing in America");
  });
  it("names a nominee and the job", () => {
    const line = "Gregory Todd Butler, of Mississippi, to be U.S. Circuit Judge for the Fifth Circuit";
    expect(headlineOf(printed({ chamber: "senate", kind: "nomination", question: "On the Nomination", title: `Confirmation: ${line}`, about: null, measure: "PN1429-2" }))).toBe("Gregory Todd Butler, to be U.S. Circuit Judge for the Fifth Circuit");
  });
  it("never lets a step on the way read as the decision", () => {
    const cloture = printed({ chamber: "senate", kind: "procedure", question: "On the Cloture Motion", title: "Motion to Invoke Cloture: Brian S. Meyers to be U.S. District Judge", about: "Brian S. Meyers, of North Carolina, to be United States District Judge", measure: "PN1429-8" });
    expect(headlineOf(cloture)).toBe("End debate: Brian S. Meyers");
    expect(headlineOf(printed({ kind: "procedure", question: "On Motion to Commit", title: "Protect College Sports Act" }))).toBe("Send back to committee: Protect College Sports Act");
    expect(headlineOf(printed({ kind: "procedure", question: "On Agreeing to the Resolution", title: "Providing for consideration of the bill (S. 4668) Protect College Sports Act" }))).toBe("Set the terms of debate: Protect College Sports Act");
    expect(headlineOf(printed({ question: "Passage, Objections of the President To The Contrary Notwithstanding", title: "Epstein Files Transparency Act II" }))).toMatch(/^Override the President’s veto: /);
  });
  it("prints the chamber's own line when it does not know the question", () => {
    expect(headlineOf(printed({ chamber: "senate", kind: "procedure", question: "On Something New", title: "Motion to do a thing", about: "A bill to do another." }))).toBe("Motion to do a thing");
  });
  it("says what an amendment does, or whose it is when the file does not say", () => {
    const by = (purpose: string | null) => headlineOf(printed({ kind: "amendment", question: "On the Amendment", measure: "S. 2", amendment: { number: "1", by: "Paul", purpose } }));
    expect(by("To limit price increases for college athletics tickets.")).toBe("Limit price increases for college athletics tickets");
    expect(by("To improve the bill.")).toBe("Paul amendment to S. 2");
    expect(by(null)).toBe("Paul amendment to S. 2");
  });
  it("is never cut on a small word", () => {
    expect(clipped("one two three of the four", 17)).toBe("one two three…");
    expect(clipped("short", 17)).toBe("short");
  });
});

describe("what is printed on a flyer", () => {
  it("stamps how the result ends, and never turns a no into a yes", () => {
    expect(["Cloture Motion Agreed to", "Nomination Confirmed", "Motion Rejected", "Amendment Not Agreed to", "Point of Order Not Well Taken", "Passed", "Something else"].map(stampOf)).toEqual([
      "AGREED TO", "CONFIRMED", "REJECTED", "NOT AGREED TO", "NOT WELL TAKEN", "PASSED", "SOMETHING ELSE",
    ]);
  });
  it("prints a vote it does not know as it came", () => {
    expect(["yea", "nay", "not-voting", "present", "Jeffries"].map(wordFor)).toEqual(["Yea", "Nay", "Not voting", "Present", "Jeffries"]);
    expect(["yea", "nay", "not-voting", "present"].map(markFor)).toEqual(["aye", "no", "absent", "abstain"]);
  });
  it("keeps white paper for procedure", () => {
    expect(isProcedure({ kind: "quorum" })).toBe(true);
    expect(paperOf({ chamber: "house", kind: "procedure", number: 1 })).toBe("white");
    expect(paperOf({ chamber: "senate", kind: "passage", number: 2 })).not.toBe("white");
  });
  it("finds a bill's page only for something that is a bill", () => {
    expect(billPage("119-hr-6504")).toBe("https://www.congress.gov/bill/119th-congress/house-bill/6504");
    expect(billPage("119-sconres-33")).toBe("https://www.congress.gov/bill/119th-congress/senate-concurrent-resolution/33");
    expect(billPage("119-xx-1")).toBeNull();
    expect(billPage(null)).toBeNull();
  });
  it("says where somebody sits with as much as the record has", () => {
    expect(seatOf(ballot("Crow", "nay", { district: 6 }), "Colorado")).toBe("Democrat, Colorado’s 6th district");
    expect(seatOf(ballot("Boebert", "yea", { party: "R", district: null }), "Colorado")).toBe("Republican, representative from Colorado");
    expect(seatOf(ballot("Bennet", "nay", { chamber: "senate", district: null }), "Colorado")).toBe("Democrat, senator from Colorado");
    expect([2, 3, 11, 12, 21, 52].map((district) => seatOf(ballot("X", "yea", { district }), "Texas").split(" ")[2])).toEqual(["2nd", "3rd", "11th", "12th", "21st", "52nd"]);
  });
  it("starts a summary after its title and ends it at the end of a sentence", () => {
    expect(summaryOf("Some Act\nThis bill does one thing. It does another.")).toBe("This bill does one thing. It does another.");
    expect(summaryOf("Some Act\nThis bill does one thing. It does another.", 30)).toBe("This bill does one thing.");
  });
});

describe("days in Washington", () => {
  it("end at midnight there, in winter and in summer", () => {
    expect(new Date(endOf("2026-12-21")).toISOString()).toBe("2026-12-22T05:00:00.000Z");
    expect(new Date(endOf("2026-07-22")).toISOString()).toBe("2026-07-23T04:00:00.000Z");
    expect(new Date(endOf("2026-12-31")).toISOString()).toBe("2027-01-01T05:00:00.000Z");
  });
  it("have to be real", () => {
    expect(["2026-12-21", "2026-02-30", "votes", "2026-1-1", undefined].map(isDay)).toEqual([true, false, false, false, false]);
  });
  it("are told apart in the order they come", () => {
    const days = byDay([cast("2026-12-21", "house"), cast("2026-12-20", "senate"), cast("2026-12-20", "senate")]);
    expect(days.map(({ date, of }) => [date, of.length])).toEqual([["2026-12-21", 1], ["2026-12-20", 2]]);
  });
  it("say how often each chamber voted", () => {
    const h = cast("", "house"), s = cast("", "senate");
    expect(howOften([h, h, h])).toBe("The House voted 3 times.");
    expect(howOften([s])).toBe("The Senate voted once.");
    expect(howOften([h, h, s])).toBe("The House voted twice and the Senate once.");
  });
});

describe("a state's members", () => {
  const senator = ballot("Bennet", "nay", { chamber: "senate" });
  it("are the senators, and then the representatives by name, each once", () => {
    const rollCalls = [cast("", "house", [ballot("Neguse", "nay"), ballot("Crow", "yea")]), cast("", "senate", [senator]), cast("", "house", [ballot("Crow", "nay")])];
    expect(peopleOn(rollCalls).map(({ lastName }) => lastName)).toEqual(["Bennet", "Crow", "Neguse"]);
  });
  it("are sorted into piles, the ones who did not vote last", () => {
    const piles = pilesOf([ballot("D", "not-voting"), ballot("C", "nay"), ballot("B", "yea"), ballot("A", "nay"), ballot("E", "present")]);
    expect(piles.map(({ vote, of }) => [vote, of.map(({ lastName }) => lastName).join("")])).toEqual([["yea", "B"], ["nay", "AC"], ["present", "E"], ["not-voting", "D"]]);
  });
  it("are counted one at a time, and not voting is never a nay", () => {
    const rollCalls = [cast("", "house", [ballot("Crow", "yea"), ballot("Hurd", "nay")]), cast("", "house", [ballot("Crow", "not-voting")]), cast("", "house", [ballot("Crow", "yea")])];
    expect(tallyOf(rollCalls, "Crow")).toEqual([["yea", 2], ["not-voting", 1]]);
  });
});

describe("the tab a newcomer is pointed at", () => {
  const all = [ballot("A", "yea"), ballot("B", "yea"), ballot("C", "nay"), ballot("D", "not-voting")];
  it("is somebody who voted, and voted the rarer way", () => {
    expect(nextToTake(all, () => false, 4)?.lastName).toBe("C");
  });
  it("is one that is still there", () => {
    expect(nextToTake(all, ({ lastName }) => lastName === "C", 4)?.vote).toBe("yea");
    expect(nextToTake(all, () => true, 4)).toBeNull();
  });
  it("is in the last row when there are many rows", () => {
    expect(nextToTake(all, () => false, 1)?.lastName).toBe("D");
  });
});
