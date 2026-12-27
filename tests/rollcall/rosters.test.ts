// Each chamber's own list of its members. The two fixtures are the real lists of December 2026 with
// most members taken out: eight seats of the House (one of them vacant) and seven senators.
import { describe, expect, it } from "vitest";
import { HOUSE_ROSTER, SENATE_ROSTER, phoneOf, readHouseRoster, readSenateRoster } from "../../convex/rollcall/rosters";
import { fixture } from "./helpers";

describe("the House Clerk's list of members", () => {
  const xml = fixture("house-roster-cut.xml");
  const roster = readHouseRoster(xml);

  it("reads the day the Clerk printed on it, and everybody who sits", () => {
    expect(HOUSE_ROSTER).toBe("https://clerk.house.gov/xml/lists/MemberData.xml");
    expect(roster.chamber).toBe("house");
    expect(roster.printed).toBe("2026-12-03");
    // Seven of the eight seats have somebody in them. California's 34th is vacant.
    expect(roster.sitting.map((member) => `${member.state}-${member.district} ${member.name}`)).toEqual([
      "AK-0 Nicholas J. Begich III",
      "CA-3 Kevin Kiley",
      "CO-1 Diana DeGette",
      "CO-4 Lauren Boebert",
      "GA-13 Everton Blair Jr.",
      "OK-1 Mark Tedford",
      "PR-0 Pablo José Hernández",
    ]);
  });

  it("reads Lauren Boebert, whom the volunteers' list does not have", () => {
    expect(roster.sitting.find((member) => member.who === "B000825")).toEqual({
      who: "B000825",
      name: "Lauren Boebert",
      lastName: "Boebert",
      party: "R",
      state: "CO",
      district: 4,
      phone: "202-225-4761",
      office: "1713 Longworth House Office Building Washington DC 20515-0604",
      site: null,
    });
  });

  it("writes an office and a phone the way the volunteers' list does, so nothing changes for a member on both", () => {
    expect(roster.sitting.find((member) => member.who === "D000197")).toMatchObject({
      name: "Diana DeGette",
      phone: "202-225-4431",
      office: "2111 Rayburn House Office Building Washington DC 20515-0601",
    });
    expect(roster.sitting.find((member) => member.who === "B001323")?.office).toBe("153 Cannon House Office Building Washington DC 20515-0200");
  });

  it("gives a member at large and a delegate district 0, and takes the state from the state, not from the seat's code", () => {
    expect(roster.sitting.find((member) => member.who === "B001323")).toMatchObject({ state: "AK", district: 0 });
    expect(roster.sitting.find((member) => member.who === "H001103")).toMatchObject({ state: "PR", district: 0, lastName: "Hernández" });
  });

  it("keeps the party a member belongs to, not the one they sit with", () => {
    expect(xml).toContain("<party>I</party><caucus>R</caucus>");
    expect(roster.sitting.find((member) => member.who === "K000401")?.party).toBe("I");
  });

  it("names whoever left a seat during this Congress, with the day: a seat still empty, and seats filled since", () => {
    expect(roster.left).toEqual([
      { who: "G000585", name: "Jimmy Gomez", lastName: "Gomez", state: "CA", district: 34, on: "2026-12-03" },
      { who: "S001157", name: "David Scott", lastName: "Scott", state: "GA", district: 13, on: "2026-04-22" },
      { who: "H001082", name: "Kevin Hern", lastName: "Hern", state: "OK", district: 1, on: "2026-11-27" },
    ]);
    // A vacant seat is nobody's.
    expect(roster.sitting.some((member) => member.state === "CA" && member.district === 34)).toBe(false);
  });

  it("refuses a file that is not the list, has no date, or was cut off before its end", () => {
    expect(() => readHouseRoster("<html><body>Not found</body></html>")).toThrow("not the list");
    expect(() => readHouseRoster(xml.replace(' publish-date="December 3, 2026"', ""))).toThrow("has no date");
    expect(() => readHouseRoster(xml.slice(0, Math.floor(xml.length / 2)))).toThrow("not the list");
    expect(() => readHouseRoster("")).toThrow("not the list");
  });
});

describe("the Senate's list of senators", () => {
  const xml = fixture("senate-roster-cut.xml");
  const roster = readSenateRoster(xml);

  it("reads the day it was last changed, and everybody on it", () => {
    expect(SENATE_ROSTER).toBe("https://www.senate.gov/general/contact_information/senators_cfm.xml");
    expect(roster.chamber).toBe("senate");
    expect(roster.printed).toBe("2026-12-15");
    expect(roster.left).toEqual([]);
    expect(roster.sitting.map((member) => `${member.who} ${member.name} (${member.party}-${member.state})`)).toEqual([
      "B001267 Michael F. Bennet (D-CO)",
      "B000944 Sherrod Brown (D-OH)",
      "G000608 Darline Graham (R-SC)",
      "H001082 Kevin Hern (R-OK)",
      "K000383 Angus S. King, Jr. (I-ME)",
      "T000250 John Thune (R-SD)",
      "Y000064 Todd Young (R-IN)",
    ]);
  });

  it("reads a senator with their office, phone and website", () => {
    expect(roster.sitting[0]).toEqual({
      who: "B001267",
      name: "Michael F. Bennet",
      lastName: "Bennet",
      party: "D",
      state: "CO",
      district: null,
      phone: "202-224-5852",
      office: "261 Russell Senate Office Building Washington DC 20510",
      site: "https://www.bennet.senate.gov",
    });
  });

  it("has what the volunteers' list does not have yet for a senator sworn in days ago", () => {
    expect(roster.sitting.find((member) => member.who === "B000944")).toMatchObject({ phone: "202-224-3353", office: "B40C Dirksen Senate Office Building Washington DC 20510", site: "https://www.brown.senate.gov/" });
  });

  it("puts a name's ending after the last name, where people write it", () => {
    expect(xml).toContain("<first_name>Angus S., Jr.</first_name>");
    expect(roster.sitting.find((member) => member.who === "K000383")).toMatchObject({ name: "Angus S. King, Jr.", lastName: "King" });
  });

  it("reads an address printed over two lines as one", () => {
    expect(roster.sitting.find((member) => member.who === "Y000064")?.office).toBe("185 Dirksen Senate Office Building Washington DC 20510");
  });

  it("lists the Graham who sits now: Darline, not Lindsey", () => {
    expect(roster.sitting.filter((member) => member.lastName === "Graham")).toEqual([expect.objectContaining({ who: "G000608", name: "Darline Graham", state: "SC" })]);
  });

  it("refuses a file that is not the list, has no date, or was cut off before its end", () => {
    expect(() => readSenateRoster("<html><body>Access denied</body></html>")).toThrow("not the list");
    expect(() => readSenateRoster(xml.replace(/<last_updated>[^<]*<\/last_updated>/, ""))).toThrow("has no date");
    expect(() => readSenateRoster(xml.slice(0, Math.floor(xml.length / 2)))).toThrow("not the list");
    expect(() => readSenateRoster(fixture("house-roster-cut.xml"))).toThrow("not the list");
  });
});

describe("a phone number", () => {
  it("is written one way whichever list it came from", () => {
    expect(phoneOf("(202) 225-4761")).toBe("202-225-4761");
    expect(phoneOf(" (202)224-5852 ")).toBe("202-224-5852");
    expect(phoneOf("202-224-5852")).toBe("202-224-5852");
    expect(phoneOf("")).toBeNull();
  });
});
