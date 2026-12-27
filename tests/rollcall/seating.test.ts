// The rule that decides who is sitting, run on the real lists: eight seats of the House Clerk's list,
// seven senators of the Senate's, and five people of the volunteers' list, all of December 2026.
import { describe, expect, it } from "vitest";
import { personFromVote, readPeople, type Listed, type Person } from "../../convex/rollcall/people";
import { readHouseRoster, readSenateRoster } from "../../convex/rollcall/rosters";
import { seating, type Sources } from "../../convex/rollcall/seating";
import { fixture } from "./helpers";

const house = readHouseRoster(fixture("house-roster-cut.xml"));
const senate = readSenateRoster(fixture("senate-roster-cut.xml"));
// Bennet, DeGette, Hernández, Brown and Hern. Boebert and Darline Graham are not among them.
const listed = readPeople(JSON.parse(fixture("legislators-current-cut.json")));
const all: Sources = { house, senate, listed, lastSenateVote: null, today: "2026-12-27" };

/** A row as a vote file makes it: the printed name, no district, not seated. */
const fromHouse = (id: string, name: string, state: string, party = "D") => personFromVote("house", { id, name, lastName: name.replace(/,.*$/, ""), party, state, vote: "yea" });
const fromSenate = (id: string, first: string, lastName: string, state: string, party = "R") => personFromVote("senate", { id, name: `${first} ${lastName}`, lastName, party, state, vote: "yea" });
/** A row as the volunteers' list alone made it, before the chambers' lists were read. */
const fromList = (who: string): Person => {
  const { termBegan: _began, ...person } = listed.find((one) => one.who === who)!;
  return person;
};
const decisionFor = (stored: Person[], sources: Sources, who: string) => seating(stored, sources).decisions.find((decision) => decision.now.who === who);

describe("a member on their chamber's own list", () => {
  it("is sitting, with the chamber's details, though the volunteers' list does not have them", () => {
    // Lauren Boebert voted on December 21, 2026 and was stored as the vote file prints her.
    const boebert = decisionFor([fromHouse("B000825", "Boebert", "CO", "R")], all, "B000825");
    expect(boebert).toEqual({
      was: "B000825",
      now: {
        who: "B000825",
        senateId: null,
        chamber: "house",
        name: "Lauren Boebert",
        lastName: "Boebert",
        party: "R",
        state: "CO",
        district: 4,
        phone: "202-225-4761",
        office: "1713 Longworth House Office Building Washington DC 20515-0604",
        site: null,
        termEnds: null,
        seated: true,
      },
      why: "on the House's list, printed 2026-12-03",
    });
  });

  it("is added when nothing is stored for them yet", () => {
    expect(decisionFor([], all, "B000825")).toMatchObject({ was: null, now: { name: "Lauren Boebert", seated: true } });
    expect(decisionFor([], all, "B001323")).toMatchObject({ was: null, now: { name: "Nicholas J. Begich III", state: "AK", district: 0, seated: true } });
  });

  it("keeps the website and the end of the term from the volunteers' list, which the chamber's list does not carry", () => {
    expect(decisionFor([fromList("D000197")], all, "D000197")?.now).toEqual({
      who: "D000197",
      senateId: null,
      chamber: "house",
      name: "Diana DeGette",
      lastName: "DeGette",
      party: "D",
      state: "CO",
      district: 1,
      phone: "202-225-4431",
      office: "2111 Rayburn House Office Building Washington DC 20515-0601",
      site: "https://degette.house.gov",
      termEnds: "2027-01-03",
      seated: true,
    });
    // For a row that is already right, nothing changes.
    expect(decisionFor([fromList("D000197")], all, "D000197")?.now).toEqual(fromList("D000197"));
  });

  it("gets an office and a phone from the Senate's list when the volunteers' list has none yet", () => {
    expect(fromList("B000944")).toMatchObject({ phone: null, office: null, site: null });
    expect(decisionFor([fromList("B000944")], all, "B000944")?.now).toMatchObject({
      name: "Sherrod Brown",
      senateId: "S307",
      phone: "202-224-3353",
      office: "B40C Dirksen Senate Office Building Washington DC 20510",
      site: "https://www.brown.senate.gov/",
      termEnds: "2029-01-03",
      seated: true,
    });
  });

  it("sits where the list printed later says, when both chambers' lists name them", () => {
    // The House's list of December 3 still named a member who was in the Senate by December 15.
    const stale = { ...house, sitting: [...house.sitting, { ...senate.sitting.find((member) => member.who === "H001082")!, district: 1 }] };
    expect(decisionFor([fromList("H001082")], { ...all, house: stale }, "H001082")).toMatchObject({ now: { chamber: "senate", district: null, seated: true }, why: "on the Senate's list, printed 2026-12-15" });
  });
});

describe("somebody on no chamber's list", () => {
  it("is not sitting when the volunteers' list does not have them either", () => {
    const lindsey = fromSenate("S293", "Lindsey", "Graham", "SC");
    expect(decisionFor([lindsey], all, "S293")).toEqual({ was: "S293", now: lindsey, why: "not on the Senate's list, printed 2026-12-15, and not on the volunteers' list" });
  });

  it("gets their name, district and last day from the House's list when it says they left a seat", () => {
    // Jimmy Gomez resigned on December 3, 2026 and his seat is empty. David Scott died in April and his seat was filled.
    const stored = [fromHouse("G000585", "Gomez", "CA"), fromHouse("S001157", "Scott, David", "GA")];
    expect(decisionFor(stored, all, "G000585")).toEqual({
      was: "G000585",
      now: { ...stored[0], name: "Jimmy Gomez", lastName: "Gomez", district: 34, termEnds: "2026-12-03", seated: false },
      why: "the House's list, printed 2026-12-03, says they left the seat on 2026-12-03",
    });
    expect(decisionFor(stored, all, "S001157")?.now).toMatchObject({ name: "David Scott", lastName: "Scott", state: "GA", district: 13, termEnds: "2026-04-22", phone: null, seated: false });
  });

  it("is not made a former member by the seat they left, when they sit in the other chamber now", () => {
    // The House's list names Kevin Hern as having left Oklahoma's first district. He is a senator.
    expect(house.left.map((gone) => gone.who)).toContain("H001082");
    expect(decisionFor([fromList("H001082")], all, "H001082")).toMatchObject({ now: { chamber: "senate", district: null, termEnds: "2027-01-03", seated: true }, why: "on the Senate's list, printed 2026-12-15" });
  });

  it("loses the seat when the volunteers' list still has them and the chamber's list, printed after their term began, does not", () => {
    const stays: Listed = { ...listed.find((one) => one.who === "D000197")!, who: "X000001", termBegan: "2025-01-03" };
    const stored = [{ ...fromList("D000197"), who: "X000001" }];
    expect(decisionFor(stored, { ...all, listed: [...listed, stays] }, "X000001")).toMatchObject({ now: { seated: false }, why: "not on the House's list, printed 2026-12-03, though the volunteers' list still has them" });
    // Somebody like that with nothing stored gets no row at all.
    expect(decisionFor([], { ...all, listed: [...listed, stays] }, "X000001")).toBeUndefined();
  });

  it("is sitting when their term began on or after the day the chamber's list was printed, which is too early to have them", () => {
    const sworn: Listed = { ...listed.find((one) => one.who === "D000197")!, who: "X000002", name: "New Member", termBegan: "2026-12-10" };
    expect(decisionFor([], { ...all, listed: [...listed, sworn] }, "X000002")).toMatchObject({
      was: null,
      now: { name: "New Member", seated: true },
      why: "on the volunteers' list with a term that began 2026-12-10; the House's list was printed 2026-12-03, too early to have them",
    });
    const sameDay: Listed = { ...sworn, who: "X000003", termBegan: "2026-12-03" };
    expect(decisionFor([], { ...all, listed: [...listed, sameDay] }, "X000003")?.now.seated).toBe(true);
  });
});

describe("two Grahams of South Carolina", () => {
  // Lindsey Graham cast his last vote on June 24, 2026. Darline Graham has voted since July 14, under another Senate id.
  const lindsey = fromSenate("S293", "Lindsey", "Graham", "SC");
  const darline = fromSenate("S441", "Darline", "Graham", "SC");
  const december = { date: "2026-12-20", voters: ["S441", "S365"] };

  it("are never taken for one another", () => {
    const { decisions, ties } = seating([lindsey, darline], { ...all, lastSenateVote: december });
    const [his, hers] = ["S293", "S441"].map((who) => decisions.find((decision) => decision.was === who)!);
    expect(his.now).toEqual(lindsey);
    expect(his.why).toBe("not on the Senate's list, printed 2026-12-15, and not on the volunteers' list");
    // She is on the Senate's list and votes under that name now, so her row is seated. Her id is not changed.
    expect(hers.now).toEqual({ ...darline, name: "Darline Graham", phone: "202-224-5972", office: "211 Russell Senate Office Building Washington DC 20510", site: "https://www.dgraham.senate.gov/", seated: true });
    expect(hers.why).toBe("the Senate's list, printed 2026-12-15, has one senator of this state and last name, and this is who votes under that name now");
    expect(ties.some((tie) => tie.from === "S293" || tie.from === "S441")).toBe(false);
  });

  it("are not matched while the newest roll call is older than the Senate's list", () => {
    // If the record stopped in June, Lindsey would be the Graham in its newest roll call.
    const { decisions, notes } = seating([lindsey], { ...all, lastSenateVote: { date: "2026-06-24", voters: ["S293"] } });
    expect(decisions.find((decision) => decision.was === "S293")?.now).toEqual(lindsey);
    expect(notes).toContain("Darline Graham (G000608) is on the Senate's list, and nothing ties them to a Senate id yet. They are seated once the volunteers' list has them, or once they vote.");
    // And with no roll call stored at all, she gets no row: nothing would tie it to her votes.
    expect(seating([], all).decisions.some((decision) => decision.now.who === "G000608")).toBe(false);
  });

  it("keep her seat through a recess, when the Senate prints its list again and has not voted since", () => {
    const seated = seating([lindsey, darline], { ...all, lastSenateVote: december }).decisions.find((decision) => decision.was === "S441")!.now;
    expect(seated.seated).toBe(true);
    // The list is printed again on December 22. The newest roll call is still the one of December 20.
    const reprinted = { ...senate, printed: "2026-12-22" };
    const { decisions } = seating([lindsey, seated], { ...all, senate: reprinted, lastSenateVote: december });
    expect(decisions.find((decision) => decision.was === "S441")?.now).toEqual(seated);
    expect(decisions.find((decision) => decision.was === "S293")?.now).toEqual(lindsey);
    // When the Senate's list no longer has a Graham of South Carolina, her row is not seated any more.
    const without = { ...reprinted, sitting: reprinted.sitting.filter((member) => member.lastName !== "Graham") };
    expect(seating([lindsey, seated], { ...all, senate: without, lastSenateVote: december }).decisions.find((decision) => decision.was === "S441")?.now.seated).toBe(false);
  });

  it("are not matched when two untied senators of the state share the name", () => {
    const another = fromSenate("S999", "Somebody", "Graham", "SC");
    const { decisions } = seating([darline, another], { ...all, lastSenateVote: { date: "2026-12-20", voters: ["S441", "S999"] } });
    expect(decisions.filter((decision) => decision.was === "S441" || decision.was === "S999").map((decision) => decision.now)).toEqual([darline, another]);
  });

  it("each keep one record when the volunteers' list ties her Senate id to her", () => {
    const tied: Listed = { ...listed.find((one) => one.who === "B001267")!, who: "G000608", senateId: "S441", name: "Darline Graham", lastName: "Graham Nordone", state: "SC", party: "R", termBegan: "2026-07-14", termEnds: "2027-01-03" };
    const { decisions, ties } = seating([lindsey, darline], { ...all, listed: [...listed, tied], lastSenateVote: december });
    // Her row, stored under the Senate's id, takes the id used everywhere else. His is untouched.
    expect(decisions.find((decision) => decision.was === "S441")).toMatchObject({ now: { who: "G000608", senateId: "S441", name: "Darline Graham", lastName: "Graham", termEnds: "2027-01-03", seated: true }, why: "on the Senate's list, printed 2026-12-15" });
    expect(decisions.find((decision) => decision.was === "S293")?.now).toEqual(lindsey);
    expect(ties).toContainEqual({ from: "S441", to: "G000608" });
    expect(ties.some((tie) => tie.from === "S293")).toBe(false);
  });
});

describe("a senator first met in a vote file", () => {
  it("takes the id the volunteers' list ties them to, on the same row", () => {
    const { decisions, ties, notes } = seating([fromSenate("S330", "Michael", "Bennet", "CO", "D")], all);
    expect(decisions.filter((decision) => decision.now.lastName === "Bennet")).toEqual([
      expect.objectContaining({ was: "S330", now: expect.objectContaining({ who: "B001267", senateId: "S330", name: "Michael F. Bennet", phone: "202-224-5852", seated: true }) }),
    ]);
    expect(ties).toEqual([
      { from: "S330", to: "B001267" },
      { from: "S307", to: "B000944" },
      { from: "S442", to: "H001082" },
    ]);
    expect(notes).toEqual([
      "Darline Graham (G000608) is on the Senate's list, and nothing ties them to a Senate id yet. They are seated once the volunteers' list has them, or once they vote.",
      "Angus S. King, Jr. (K000383) is on the Senate's list, and nothing ties them to a Senate id yet. They are seated once the volunteers' list has them, or once they vote.",
      "John Thune (T000250) is on the Senate's list, and nothing ties them to a Senate id yet. They are seated once the volunteers' list has them, or once they vote.",
      "Todd Young (Y000064) is on the Senate's list, and nothing ties them to a Senate id yet. They are seated once the volunteers' list has them, or once they vote.",
    ]);
  });

  it("is left alone, and said to have two rows, when a row under the other id is there already", () => {
    const { decisions, notes } = seating([fromSenate("S330", "Michael", "Bennet", "CO", "D"), fromList("B001267")], all);
    expect(decisions.filter((decision) => decision.now.lastName === "Bennet").map((decision) => decision.was)).toEqual(["B001267"]);
    expect(notes[0]).toBe("Michael Bennet has two rows, S330 and B001267. The second is theirs; the first was left as it is.");
  });
});

describe("a list that was not read", () => {
  const seatedBoebert = decisionFor([fromHouse("B000825", "Boebert", "CO", "R")], all, "B000825")!.now;

  it("costs nobody their seat: not the House's list", () => {
    // Boebert is seated by the House's list alone. On a day that list cannot be read, she stays.
    const { decisions } = seating([seatedBoebert, fromList("D000197")], { ...all, house: null });
    expect(decisions.find((decision) => decision.was === "B000825")).toEqual({ was: "B000825", now: seatedBoebert, why: "left as it was: the House's list was not read" });
    expect(decisions.find((decision) => decision.was === "D000197")).toMatchObject({ now: { seated: true }, why: "left as it was: the House's list was not read" });
  });

  it("costs nobody their seat: not the volunteers' list", () => {
    // Somebody seated who is not on the House's list could be a member sworn in after it was printed. Only the volunteers' list can say.
    const sworn = { ...fromList("D000197"), who: "X000002" };
    expect(decisionFor([sworn], { ...all, listed: null }, "X000002")).toEqual({ was: "X000002", now: sworn, why: "left as it was: the volunteers' list was not read" });
    // The chamber's list still seats and corrects whoever it has.
    expect(decisionFor([fromHouse("B000825", "Boebert", "CO", "R")], { ...all, listed: null }, "B000825")?.now).toEqual(seatedBoebert);
  });

  it("leaves the volunteers' list to seat whoever it has, as it did before the chambers' lists were read", () => {
    const { decisions } = seating([fromSenate("S330", "Michael", "Bennet", "CO", "D")], { ...all, house: null, senate: null });
    expect(decisions.map((decision) => [decision.was, decision.now.who, decision.now.name, decision.now.seated])).toEqual([
      ["S330", "B001267", "Michael F. Bennet", true],
      [null, "D000197", "Diana DeGette", true],
      [null, "H001103", "Pablo José Hernández", true],
      [null, "B000944", "Sherrod Brown", true],
      [null, "H001082", "Kevin Hern", true],
    ]);
    expect(decisions[0].why).toBe("on the volunteers' list, and the Senate's list was not read");
  });

  it("changes nothing at all when no list was read", () => {
    const stored = [seatedBoebert, fromSenate("S293", "Lindsey", "Graham", "SC")];
    const { decisions, ties } = seating(stored, { ...all, house: null, senate: null, listed: null });
    expect(decisions.map((decision) => decision.now)).toEqual(stored);
    expect(ties).toEqual([]);
  });
});

describe("a list that is far too short", () => {
  it("is not believed, and costs nobody their seat", () => {
    // Twenty members are seated and the list names seven: something is wrong with the list.
    const seated = Array.from({ length: 20 }, (_, at) => ({ ...fromList("D000197"), who: `X0000${String(at).padStart(2, "0")}` }));
    const { decisions, notes } = seating(seated, { ...all, listed: null });
    expect(notes).toContain("the House's list names 7 members and 20 are seated here: it was not believed.");
    expect(decisions.filter((decision) => decision.was?.startsWith("X")).every((decision) => decision.now.seated)).toBe(true);
    // The same list is believed when it names at least nine in ten of those seated.
    expect(seating(seated.slice(0, 7), { ...all, listed: null }).notes.filter((line) => line.includes("not believed"))).toEqual([]);
  });

});

describe("a chamber's list printed before a term ended", () => {
  // January 5, 2027. The House's list is still the one of December 3, and the volunteers' list is up to date.
  const january = { ...all, today: "2027-01-05" };
  const degette = fromList("D000197");

  it("does not keep somebody seated whose term is over and whom the volunteers' list no longer has", () => {
    expect(degette.termEnds).toBe("2027-01-03");
    const without = listed.filter((person) => person.who !== "D000197");
    expect(decisionFor([degette], { ...january, listed: without }, "D000197")).toEqual({
      was: "D000197",
      now: { ...degette, seated: false },
      why: "their term ended 2027-01-03, after the House's list was printed (2026-12-03), and the volunteers' list no longer has them",
    });
  });

  it("keeps them seated while the volunteers' list still has them, or was not read, or the term is not over", () => {
    expect(decisionFor([degette], january, "D000197")?.now.seated).toBe(true);
    expect(decisionFor([degette], { ...january, listed: null }, "D000197")?.now.seated).toBe(true);
    const without = listed.filter((person) => person.who !== "D000197");
    expect(decisionFor([degette], { ...all, listed: without }, "D000197")?.now.seated).toBe(true);
  });

  it("believes a list printed after the term ended, whatever the volunteers' list has", () => {
    const reprinted = { ...house, printed: "2027-01-04" };
    const without = listed.filter((person) => person.who !== "D000197");
    expect(decisionFor([degette], { ...january, house: reprinted, listed: without }, "D000197")).toMatchObject({ now: { seated: true }, why: "on the House's list, printed 2027-01-04" });
  });

  it("seats a new member the volunteers' list has from the first day of the term, before the chamber's list is printed again", () => {
    const sworn: Listed = { ...listed.find((one) => one.who === "D000197")!, who: "X000009", name: "New In January", termBegan: "2027-01-03", termEnds: "2029-01-03" };
    expect(decisionFor([], { ...january, listed: [...listed, sworn] }, "X000009")?.now).toMatchObject({ name: "New In January", seated: true });
  });

  it("has no last day to go by for somebody the volunteers' list never had", () => {
    // Boebert is seated by the House's list alone and has no term end stored. She stays until the House prints a list without her.
    const boebert = decisionFor([fromHouse("B000825", "Boebert", "CO", "R")], all, "B000825")!.now;
    expect(decisionFor([boebert], january, "B000825")?.now.seated).toBe(true);
  });
});
