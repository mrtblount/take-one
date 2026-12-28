import { describe, expect, it } from "vitest";
import type { FlyerView, PoleView, TabView, Vote } from "../convex/views";
import { byMonth } from "../src/data/towns";
import { decidedTogether } from "../src/flyer/votes";
import { onlyOf, pilesOf, sheetOf, totalsOf } from "../src/votes/sheet";

type Said = Vote | "blank";

function tab(lastName: string, said: Said, more: Partial<TabView> = {}): TabView {
  const vote = said === "blank" ? null : said;
  return {
    id: `${lastName} ${said}`,
    memberId: lastName.toLowerCase(),
    memberName: `Pat ${lastName}`,
    lastName,
    order: 0,
    vote,
    state: vote ? "posted" : "blank",
    blankReason: vote ? null : "The answer was not clear.",
    settledBy: vote ? "heard" : null,
    clipUrl: null,
    clipMs: 0,
    remark: null,
    answer: null,
    listenUrl: "",
    clerkVote: null,
    note: null,
    checks: { quoteFound: null, inOwnTurn: null, nameOnRoster: true, matchesClerk: null },
    torn: 0,
    ...more,
  };
}

function flyer(headline: string, order: number, tabs: TabView[]): FlyerView {
  return {
    id: headline,
    order,
    kind: "decision",
    fileNumber: null,
    headline,
    gist: "",
    stage: null,
    outcome: { word: "PASSED", passed: true, ayes: 0, noes: 0, absent: 0, abstain: 0 },
    paper: "white",
    voteAtMs: 0,
    state: "posted",
    checks: { tallyAddsUp: true, announcedAyes: null, everyoneAccountedFor: true, matchesClerk: null },
    officialTitle: "",
    sourceUrl: "",
    tabs,
    tornTotal: 0,
  };
}

function pole(date: string, flyers: FlyerView[], held: PoleView["held"] = []): PoleView {
  return {
    city: { slug: "town", name: "Town", state: "CO", body: "City Council", seats: 3 },
    meeting: { key: `town-${date}`, date, title: "", durationMs: 60_000, sourceUrl: "", playerUrl: "" },
    members: [],
    flyers,
    held,
    takeFirst: null,
    stage: "posted",
    made: [],
  };
}

const withdrawn = { id: "h", fileNumber: "26-1", title: "A park", reasons: ["The clerk’s record says it was not adopted."] };
const older = pole("2026-12-14", [flyer("A fee", 0, [tab("Young", "no"), tab("Adams", "aye")])], [withdrawn]);
const newer = pole("2026-12-21", [
  flyer("A street", 1, [tab("Adams", "aye"), tab("Baker", "blank")]),
  flyer("A pay raise", 0, [tab("Baker", "no", { clerkVote: "absent", checks: { quoteFound: null, inOwnTurn: null, nameOnRoster: true, matchesClerk: false } }), tab("Adams", "no")]),
]);

describe("a council's meetings on one sheet", () => {
  const sheet = sheetOf([older, newer]);

  it("puts the newest meeting first, and each meeting's decisions in the order they hang", () => {
    expect(sheet.days.map(({ date, rows }) => [date, rows.map((row) => row.flyer.headline)])).toEqual([
      ["2026-12-21", ["A pay raise", "A street"]],
      ["2026-12-14", ["A fee"]],
    ]);
  });

  it("has a column for everybody who voted at any of them, by last name", () => {
    expect(sheet.voters.map(({ lastName }) => lastName)).toEqual(["Adams", "Baker", "Young"]);
  });

  it("puts each vote in its own member's column, whatever order the roll was called in", () => {
    const [raise, street] = sheet.days[0].rows;
    expect(raise.boxes.map((box) => box?.vote)).toEqual(["no", "no", undefined]);
    expect(street.boxes[0]?.vote).toBe("aye");
  });

  it("keeps a member with no tab apart from one whose answer could not be made out", () => {
    const [, street] = sheet.days[0].rows;
    expect(street.boxes[1]).toMatchObject({ vote: null, state: "blank" });
    expect(street.boxes[2]).toBeNull();
  });

  it("lists what is not on the pole with its reasons, and gives it no votes", () => {
    expect(sheet.days[1].held).toEqual([withdrawn]);
    expect(sheet.days[1].rows).toHaveLength(1);
  });

  it("does not change what it was given", () => {
    expect(newer.flyers.map(({ headline }) => headline)).toEqual(["A street", "A pay raise"]);
  });

  it("is empty when there is nothing to put on it", () => {
    expect(sheetOf([])).toEqual({ voters: [], days: [] });
  });
});

describe("one member's votes", () => {
  const sheet = sheetOf([older, newer]);

  it("leaves only the decisions they have a tab on", () => {
    const young = onlyOf(sheet, "young");
    expect(young.voters).toHaveLength(1);
    expect(young.days.flatMap(({ rows }) => rows.map((row) => row.flyer.headline))).toEqual(["A fee"]);
  });

  it("counts a blank as a blank, and a vote that differs as the vote that was heard", () => {
    expect(totalsOf(onlyOf(sheet, "baker"))).toEqual({ decisions: 2, votes: { no: 1 }, blank: 1, differ: 1 });
    expect(totalsOf(onlyOf(sheet, "adams"))).toEqual({ decisions: 3, votes: { aye: 2, no: 1 }, blank: 0, differ: 0 });
  });

  it("is empty for somebody who is not on the sheet", () => {
    expect(onlyOf(sheet, "nobody")).toEqual({ voters: [], days: [] });
  });
});

describe("votes sorted into piles", () => {
  it("goes ayes, noes, the rest, and the blank ones last", () => {
    const boxes = [tab("A", "blank"), tab("B", "absent"), tab("C", "no"), null, tab("D", "aye"), tab("E", "no")];
    expect(pilesOf(boxes).map(({ vote, tabs }) => [vote, tabs.map(({ lastName }) => lastName)])).toEqual([
      ["aye", ["D"]],
      ["no", ["C", "E"]],
      ["absent", ["B"]],
      [null, ["A"]],
    ]);
  });
});

describe("meetings by month", () => {
  it("cuts the list where the month changes, and does not join two Decembers", () => {
    const dates = ["2027-01-04", "2026-12-21", "2026-12-14", "2025-12-15"].map((date) => ({ date }));
    expect(byMonth(dates).map(({ month, of }) => [month, of.length])).toEqual([
      ["2027-01", 1],
      ["2026-12", 2],
      ["2025-12", 1],
    ]);
    expect(byMonth([])).toEqual([]);
  });
});

describe("what one roll call did to several items at once", () => {
  const outcome = (word: string, passed = true) => ({ word, passed, ayes: 6, noes: 0, absent: 0, abstain: 0 });

  it("matches the stamp", () => {
    expect(decidedTogether(outcome("PASSED"))).toBe("These passed together, on one roll call.");
    expect(decidedTogether(outcome("ADOPTED"))).toBe("These passed together, on one roll call.");
    expect(decidedTogether(outcome("ORDERED PUBLISHED"))).toBe("These cleared a first vote together, on one roll call.");
    expect(decidedTogether(outcome("FAILED", false))).toBe("These failed together, on one roll call.");
  });

  it("says continued or rejected for a vote that was not on adopting them, and never passed", () => {
    expect(decidedTogether(outcome("CONTINUED"))).toBe("These were continued together, on one roll call.");
    expect(decidedTogether(outcome("REJECTED"))).toBe("These were rejected together, on one roll call.");
    // The motion lost: they were not continued, and nothing failed.
    expect(decidedTogether(outcome("NOT CONTINUED", false))).toBe("A vote to continue these together lost, on one roll call.");
    expect(decidedTogether(outcome("NOT REJECTED", false))).toBe("A vote to reject these together lost, on one roll call.");
  });
});
