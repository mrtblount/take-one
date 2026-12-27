import { describe, expect, it } from "vitest";
import { newestListed, offeredBy, readSenate, senateListUrl, senateUrl } from "../../convex/rollcall/senate";
import { fixture } from "./helpers";

describe("a Senate roll call, read from the Senate's file", () => {
  it("reads vote 340 of 2026 whole, and its votes add up to its own count", () => {
    const url = senateUrl(2026, 340);
    expect(url).toBe("https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00340.xml");
    const read = readSenate(fixture("senate-2026-340.xml"), url)!;
    expect(read.rollCall).toEqual({
      key: "senate-2026-340",
      chamber: "senate",
      congress: 119,
      session: 2,
      year: 2026,
      number: 340,
      date: "2026-12-20",
      // 03:17 AM in Washington, in winter.
      at: Date.parse("2026-12-20T08:17:00Z"),
      question: "On Cloture on the Motion to Proceed",
      kind: "procedure",
      needs: "three fifths",
      result: "Cloture on the Motion to Proceed Rejected",
      passed: false,
      measure: "S. 4784",
      billKey: "119-s-4784",
      title: "Upon Reconsideration, Motion to Invoke Cloture on the Motion to Proceed to S. 4784",
      about:
        "An original bill to authorize appropriations for fiscal year 2027 for military activities of the Department of Defense, for military construction, and for defense activities of the Department of Energy, to prescribe military personnel strengths for such fiscal year, and for other purposes.",
      amendment: null,
      yeas: 56,
      nays: 42,
      present: 0,
      notVoting: 2,
      tieBreaker: null,
      addsUp: true,
      sourceUrl: url,
    });
    expect(read.cast).toHaveLength(100);
    expect(read.cast.filter((line) => line.state === "CO")).toEqual([
      { id: "S330", name: "Michael Bennet", lastName: "Bennet", party: "D", state: "CO", vote: "nay" },
      { id: "S408", name: "John Hickenlooper", lastName: "Hickenlooper", party: "D", state: "CO", vote: "nay" },
    ]);
  });

  it("reads a vote on an amendment: its number, whose it is, what it would do, and the bill it would change", () => {
    const { rollCall } = readSenate(fixture("senate-2026-014-cut.xml"), "x")!;
    expect(rollCall).toMatchObject({
      question: "On the Amendment",
      kind: "amendment",
      result: "Amendment Rejected",
      passed: false,
      measure: "H.R. 7148",
      billKey: "119-hr-7148",
      title: "Paul Amdt. No. 4272",
      about: "To eliminate funding for refugee and entrant assistance.",
      amendment: { number: "S.Amdt. 4272", by: "Paul", purpose: "To eliminate funding for refugee and entrant assistance." },
      // Four of the hundred lines are in this cut file, so it must not add up.
      addsUp: false,
    });
  });

  it("keeps the Vice President's vote apart from the count when the Senate tied", () => {
    const { rollCall } = readSenate(fixture("senate-2026-009-cut.xml"), "x")!;
    expect(rollCall).toMatchObject({
      question: "On the Point of Order",
      kind: "procedure",
      result: "Point of Order Well Taken",
      passed: true,
      yeas: 50,
      nays: 50,
      tieBreaker: { by: "Vice President of the United States", vote: "Yea" },
      measure: "S.J.Res. 98",
      billKey: "119-sjres-98",
    });
  });

  it("reads a nomination, which has a number and no bill", () => {
    const { rollCall } = readSenate(fixture("senate-2026-001-cut.xml"), "x")!;
    expect(rollCall).toMatchObject({
      key: "senate-2026-1",
      date: "2026-01-05",
      at: Date.parse("2026-01-05T22:31:00Z"),
      question: "On the Nomination",
      kind: "nomination",
      needs: "a majority",
      result: "Nomination Confirmed",
      passed: true,
      measure: "PN12-1",
      billKey: null,
      title: "Confirmation: Keith Bass, of Texas, to be an Assistant Secretary of Defense",
      about: "Keith Bass, of Texas, to be an Assistant Secretary of Defense",
      amendment: null,
    });
  });

  it("reads afternoon, noon and midnight from a twelve-hour clock", () => {
    const at = (printed: string) => readSenate(fixture("senate-2026-001-cut.xml").replace(/<vote_date>[^<]*</, `<vote_date>${printed}<`), "x")!.rollCall.at;
    expect(at("July 15, 2026,  12:05 PM")).toBe(Date.parse("2026-07-15T16:05:00Z"));
    expect(at("July 15, 2026,  12:05 AM")).toBe(Date.parse("2026-07-15T04:05:00Z"));
    expect(at("July 15, 2026,  11:59 PM")).toBe(Date.parse("2026-07-16T03:59:00Z"));
  });

  it("cuts a very long line about a vote, and says it was cut", () => {
    const long = `${"Somebody, of Somewhere, to be something; ".repeat(40)}the end`;
    const { rollCall } = readSenate(fixture("senate-2026-001-cut.xml").replace(/<vote_document_text>[^<]*</, `<vote_document_text>${long}<`), "x")!;
    expect(rollCall.about!.length).toBeLessThanOrEqual(501);
    expect(rollCall.about!.endsWith("…")).toBe(true);
  });

  it("answers null to a file that is not a roll call, and refuses one missing a part", () => {
    expect(readSenate("<html><body>Access denied</body></html>", "x")).toBeNull();
    expect(readSenate(fixture("senate-list-2026-cut.xml"), "x")).toBeNull();
    expect(() => readSenate(fixture("senate-2026-340.xml").replace(/<members>[\s\S]*<\/members>/, ""), "x")).toThrow("no number, date, time or votes");
  });
});

describe("the Senate's list of a session's votes", () => {
  it("gives the highest number listed", () => {
    expect(senateListUrl(2026)).toBe("https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml");
    expect(senateListUrl(2027)).toBe("https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_120_1.xml");
    expect(newestListed(fixture("senate-list-2026-cut.xml"))).toBe(340);
    expect(newestListed("<vote_summary><congress>120</congress><votes></votes></vote_summary>")).toBe(0);
    expect(newestListed("<html>no list</html>")).toBeNull();
  });
});

describe("whose amendment it is, from the Senate's title for the vote", () => {
  it("takes the name just before the amendment's number", () => {
    expect(offeredBy("Paul Amdt. No. 4272")).toBe("Paul");
    expect(offeredBy("Cortez Masto Amdt. No. 5463")).toBe("Cortez Masto");
    expect(offeredBy("Scott (SC) Amdt. No. 4308, as amended")).toBe("Scott (SC)");
    expect(offeredBy("Motion to Table Lee Amdt. No. 4236")).toBe("Lee");
    expect(offeredBy("Motion to Waive All Applicable Budgetary Discipline Re: Van Hollen Amdt. No. 5632")).toBe("Van Hollen");
    expect(offeredBy("Motion to Invoke Cloture on Husted Amdt. No. 4732")).toBe("Husted");
    expect(offeredBy("Motion to Invoke Cloture: Tuberville Amdt. No. 4421 to the Motion to Concur in the House Amendment to S. 1383 with Amendment")).toBe("Tuberville");
  });

  it("gives nobody when no name is there", () => {
    expect(offeredBy("Amdt. No. 6776")).toBeNull();
    expect(offeredBy("Motion to Invoke Cloture Re: Amdt. No. 4308")).toBeNull();
    expect(offeredBy("Motion to Proceed to S. 2")).toBeNull();
    expect(offeredBy("A motion about the second Amdt. No. 5")).toBeNull();
  });
});
