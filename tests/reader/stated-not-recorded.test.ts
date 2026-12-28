// The scorer's fifth number: bills the reader states a decision on that the clerk's record has no vote
// for. The other four are out of the clerk's rows and cannot see such a bill (eval/scoring.md).

import { describe, expect, it } from "vitest";
import type { DecisionsExport } from "../../convex/reader/index";
import { addScores, billKey, scoreMeeting, statedBills, summaryLines, type City, type OfficialSnapshot } from "../../eval/score";

const cities: City[] = [{ slug: "harbor", name: "Harbor", members: ["Adams", "Baker", "Clark"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name })) }];
const everyone = (vote: "aye" | "no") => cities[0].members.map((member) => ({ memberId: member.id, vote }));

type Decision = DecisionsExport["decisions"][number];
const decision = (fileNumbers: string[], more: Partial<Decision> = {}): Decision => ({ atMs: 1000, kind: fileNumbers.length > 1 ? "together" : "decision", motion: "passage", fileNumbers, lineIds: fileNumbers, result: "passed", votes: everyone("aye"), ...more });

/** A clerk's record: each file number given has a row with three ayes; `noVotes` are items on the record with no vote. */
function record(withVotes: string[], noVotes: string[] = []): OfficialSnapshot {
  const items = [...withVotes, ...noVotes].map((file, index) => ({ EventItemId: index + 1, EventItemMatterFile: file, EventItemMinutesSequence: index + 1, EventItemPassedFlagName: withVotes.includes(file) ? "Pass" : null, EventItemTitle: `Bill ${file}`, EventItemActionName: withVotes.includes(file) ? "Passed Finally" : "Read and referred" }));
  const votesByEventItemId: OfficialSnapshot["votesByEventItemId"] = {};
  items.forEach((item) => {
    if (withVotes.includes(item.EventItemMatterFile)) votesByEventItemId[String(item.EventItemId)] = cities[0].members.map((member) => ({ VotePersonName: member.name, VoteValueName: "Aye" }));
  });
  return { items: items as OfficialSnapshot["items"], votesByEventItemId };
}

const score = (decisions: Decision[], official: OfficialSnapshot) => scoreMeeting({ meetingKey: "harbor-1", decisions }, official, cities);

describe("bills stated with no vote in the clerk's record", () => {
  it("is nothing when every bill a decision is stated on has a row with votes", () => {
    const result = score([decision(["2031-0101", "2031-0102"])], record(["2031-0101", "2031-0102"]));
    expect(result).toMatchObject({ found: 2, stated: 2, statedNotRecorded: 0, statedNotRecordedFiles: [] });
  });

  it("counts a bill that was only read and referred and is listed under somebody else's roll call", () => {
    // The clerk voted on two bills. The reader lists five under that roll call. Every row is found,
    // every vote is right, and no decision is left unpaired: the four old numbers are perfect.
    const result = score([decision(["2031-0201", "2031-0202", "2031-0203", "2031-0101", "2031-0102"])], record(["2031-0101", "2031-0102"], ["2031-0201", "2031-0202", "2031-0203"]));
    expect(result).toMatchObject({ rows: 2, found: 2, correct: 6, wrong: 0, blank: 0, extraDecisions: [] });
    expect(result).toMatchObject({ stated: 5, statedNotRecorded: 3, statedNotRecordedFiles: ["2031-0201", "2031-0202", "2031-0203"] });
  });

  it("counts a bill the record does not have at all, and counts each bill once however many decisions list it", () => {
    const result = score([decision(["2031-0101"], { motion: "amendment" }), decision(["2031-0101"], { atMs: 2000 }), decision(["2031-0999"], { atMs: 3000 }), decision(["2031-0999"], { atMs: 4000, motion: "procedural" })], record(["2031-0101"]));
    expect(result).toMatchObject({ stated: 2, statedNotRecorded: 1, statedNotRecordedFiles: ["2031-0999"] });
  });

  it("does not count a bill for a row that was not found or whose votes are blank: the clerk has a vote for it", () => {
    const blank = decision(["2031-0101"], { votes: cities[0].members.map((member) => ({ memberId: member.id, vote: null })) });
    const result = score([blank], record(["2031-0101", "2031-0102"]));
    expect(result).toMatchObject({ rows: 2, found: 1, blank: 3, stated: 1, statedNotRecorded: 0 });
  });

  it("compares file numbers without spaces, capitals or the century", () => {
    expect(billKey("2026-1183")).toBe(billKey("26-1183"));
    expect(billKey(" 26-1183a ")).toBe("26-1183A");
    // A number that only begins with 20 keeps it.
    expect(billKey("20-1183")).toBe("20-1183");
    expect(billKey("2031")).toBe("2031");
    expect(statedBills([decision(["26-0101", "2026-0102"])], ["2026-0101", "26-0102"])).toEqual({ stated: 2, notRecorded: [] });
  });

  it("adds up across meetings, and is the fifth line of every summary", () => {
    const one = score([decision(["2031-0201", "2031-0101"])], record(["2031-0101"], ["2031-0201"]));
    const two = score([decision(["2031-0102"])], record(["2031-0102"]));
    const total = addScores([one, two]);
    expect(total).toMatchObject({ stated: 3, statedNotRecorded: 1, statedNotRecordedFiles: [] });
    const lines = summaryLines(total);
    expect(lines).toHaveLength(5);
    expect(lines[4]).toBe("not recorded  1 of the 3 bills the reader states a decision on have no vote in the clerk's record (33.3%); in none of the figures above");
    // The four lines before it are what they would be without that bill.
    expect(lines[0]).toBe("found         2 of 2 rows (100.0%)");
    expect(summaryLines(score([], record(["2031-0101"])))[4]).toContain("0 of the 0 bills");
  });
});
