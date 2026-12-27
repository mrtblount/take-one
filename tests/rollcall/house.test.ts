import { describe, expect, it } from "vitest";
import { houseUrl, lastNameOf, offeredBy, readHouse } from "../../convex/rollcall/house";
import { fixture } from "./helpers";

describe("a House roll call, read from the Clerk's file", () => {
  it("reads roll call 383 of 2026 whole, and its votes add up to its own totals", () => {
    const url = houseUrl(2026, 383);
    expect(url).toBe("https://clerk.house.gov/evs/2026/roll383.xml");
    const read = readHouse(fixture("house-2026-383.xml"), url)!;
    expect(read.rollCall).toEqual({
      key: "house-2026-383",
      chamber: "house",
      congress: 119,
      session: 2,
      year: 2026,
      number: 383,
      date: "2026-12-21",
      // 16:41 in Washington, in winter.
      at: Date.parse("2026-12-21T21:41:00Z"),
      question: "On Motion to Suspend the Rules and Concur in the Senate Amendments",
      kind: "passage",
      needs: "two thirds",
      result: "Failed",
      passed: false,
      measure: "H.R. 6504",
      billKey: "119-hr-6504",
      title: "Haiti Economic Lift Program Extension Act",
      about: null,
      amendment: null,
      yeas: 182,
      nays: 150,
      present: 0,
      notVoting: 100,
      tieBreaker: null,
      addsUp: true,
      sourceUrl: url,
    });
    expect(read.cast).toHaveLength(432);
    expect(read.cast[0]).toEqual({ id: "A000370", name: "Adams", lastName: "Adams", party: "D", state: "NC", vote: "nay" });
    expect(read.cast.filter((line) => line.state === "CO").map((line) => `${line.name} ${line.vote}`)).toEqual([
      "Boebert yea",
      "Crank yea",
      "Crow nay",
      "DeGette not-voting",
      "Evans (CO) yea",
      "Hurd (CO) yea",
      "Neguse nay",
      "Pettersen nay",
    ]);
    expect(read.cast.find((line) => line.name === "Evans (CO)")?.lastName).toBe("Evans");
  });

  it("flags a file whose votes do not come to its totals", () => {
    // The real file with all but ten members' lines taken out: its heading still says 163 to 257.
    const read = readHouse(fixture("house-2026-026-cut.xml"), "x")!;
    expect(read.cast).toHaveLength(10);
    expect(read.rollCall).toMatchObject({ yeas: 163, nays: 257, present: 1, notVoting: 16, addsUp: false });
  });

  it("reads a vote on an amendment: who offered it, and Aye and No as yea and nay", () => {
    const { rollCall, cast } = readHouse(fixture("house-2026-026-cut.xml"), "x")!;
    expect(rollCall).toMatchObject({
      question: "On Agreeing to the Amendment",
      kind: "amendment",
      needs: "a majority",
      result: "Failed",
      passed: false,
      measure: "H.R. 7006",
      billKey: "119-hr-7006",
      // The file has no description for an amendment vote, so the line naming the amendment is used.
      title: "Roy of Texas Amendment No. 1",
      amendment: { number: "1", by: "Roy of Texas", purpose: null },
    });
    expect(cast.slice(0, 2).map((line) => line.vote)).toEqual(["nay", "yea"]);
    // Delegates vote on amendments. The Clerk prints "XX" where their state would be.
    expect(cast.filter((line) => line.state === "XX").map((line) => line.name)).toEqual(["Hernández", "King-Hinds", "Moylan", "Norton", "Plaskett", "Radewagen"]);
  });

  it("reads a call of the roll as deciding nothing", () => {
    const { rollCall } = readHouse(fixture("house-2026-001-cut.xml"), "x")!;
    expect(rollCall).toMatchObject({ question: "Call of the House", kind: "quorum", needs: null, result: "Passed", passed: null, measure: null, billKey: null, title: "", present: 406, notVoting: 24 });
  });

  it("knows a call of the roll by its type, whatever the question is called", () => {
    const renamed = fixture("house-2026-001-cut.xml").replace("<vote-question>Call of the House</vote-question>", "<vote-question>Quorum Call</vote-question>");
    expect(readHouse(renamed, "x")?.rollCall).toMatchObject({ question: "Quorum Call", kind: "quorum", needs: null, passed: null });
  });

  it("reads the election of the Speaker, where each vote is a name, and checks the count of every name", () => {
    const { rollCall, cast } = readHouse(fixture("house-2025-002.xml"), houseUrl(2025, 2))!;
    expect(rollCall).toMatchObject({
      key: "house-2025-2",
      year: 2025,
      session: 1,
      question: "Election of the Speaker",
      kind: "election",
      result: "Johnson (LA)",
      passed: null,
      measure: null,
      yeas: 0,
      nays: 0,
      present: 0,
      notVoting: 0,
      addsUp: true,
    });
    const votes = new Map<string, number>();
    for (const line of cast) votes.set(line.vote, (votes.get(line.vote) ?? 0) + 1);
    expect(Object.fromEntries(votes)).toEqual({ Jeffries: 215, "Johnson (LA)": 218, Emmer: 1 });
    // One name moved from one candidate to another, and the file no longer adds up.
    const moved = fixture("house-2025-002.xml").replace("<vote>Jeffries</vote>", "<vote>Emmer</vote>");
    expect(readHouse(moved, "x")?.rollCall.addsUp).toBe(false);
  });

  it("answers null to the Clerk's note for a number that does not exist yet", () => {
    expect(fixture("house-2026-384-not-there.xml")).toHaveLength(65);
    expect(readHouse(fixture("house-2026-384-not-there.xml"), "x")).toBeNull();
    expect(readHouse("<html><body>Not found</body></html>", "x")).toBeNull();
    expect(readHouse("", "x")).toBeNull();
  });

  it("refuses a roll call that is missing a part, so nothing half-read is kept", () => {
    const whole = fixture("house-2026-383.xml");
    expect(() => readHouse(whole.replace(/<vote-data>[\s\S]*<\/vote-data>/, ""), "x")).toThrow("no heading or no votes");
    expect(() => readHouse(whole.replace(/ time-etz="[^"]*"/, ""), "x")).toThrow("no number, date or time");
    expect(() => readHouse(whole.replace("<vote>Nay</vote>", "<vote></vote>"), "x")).toThrow("no member or no answer");
  });

  it("keeps the numbers of a fourth digit and the names of members", () => {
    expect(houseUrl(2026, 7)).toBe("https://clerk.house.gov/evs/2026/roll007.xml");
    expect(houseUrl(2007, 1186)).toBe("https://clerk.house.gov/evs/2007/roll1186.xml");
    expect(lastNameOf("Scott, David")).toBe("Scott");
    expect(lastNameOf("Kiley (CA)")).toBe("Kiley");
    expect(lastNameOf("Cherfilus-McCormick")).toBe("Cherfilus-McCormick");
    expect(offeredBy("Scholten of Michigan Part B Amendment No. 39")).toBe("Scholten of Michigan");
    expect(offeredBy("Austin Scott of Georgia Amendment")).toBe("Austin Scott of Georgia");
    expect(offeredBy("Huizenga of Michigan Part A Amendment")).toBe("Huizenga of Michigan");
    expect(offeredBy("An amendment in the nature of a substitute")).toBeNull();
  });
});
