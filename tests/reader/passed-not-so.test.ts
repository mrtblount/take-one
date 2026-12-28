// The scorer's sixth number: rows the reader states as passed where the clerk's record says the item
// was not adopted at that vote. The row is found, the motion did carry and every vote may agree, so the
// other numbers cannot see it (eval/scoring.md).

import { describe, expect, it } from "vitest";
import { notAdoptedThere, saysPassed } from "../../convex/reader/index";
import type { DecisionsExport } from "../../convex/reader/index";
import { addScores, scoreMeeting, summaryLines, type City, type OfficialSnapshot } from "../../eval/score";

const cities: City[] = [{ slug: "harbor", name: "Harbor", members: ["Adams", "Baker", "Clark"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name })) }];
const ayes = cities[0].members.map((member) => ({ memberId: member.id, vote: "aye" as const }));

type Decision = DecisionsExport["decisions"][number];
const decision = (file: string, more: Partial<Decision> = {}): Decision => ({ atMs: 1000, kind: "decision", motion: "passage", fileNumbers: [file], lineIds: [file], result: "passed", votes: ayes, ...more });

/** A clerk's record with one row for each file, three ayes, the flag "Pass" and the action given. */
function record(rows: [file: string, action: string][]): OfficialSnapshot {
  const items = rows.map(([file, action], index) => ({ EventItemId: index + 1, EventItemMatterFile: file, EventItemMinutesSequence: index + 1, EventItemPassedFlagName: "Pass", EventItemActionName: action, EventItemTitle: `Bill ${file}` }));
  const votesByEventItemId: OfficialSnapshot["votesByEventItemId"] = {};
  for (const item of items) votesByEventItemId[String(item.EventItemId)] = cities[0].members.map((member) => ({ VotePersonName: member.name, VoteValueName: "Aye" }));
  return { items, votesByEventItemId };
}

const score = (decisions: Decision[], official: OfficialSnapshot) => scoreMeeting({ meetingKey: "harbor-1", decisions }, official, cities);

describe("what a decision says, and what a clerk's action says", () => {
  it("a decision says its items passed when nothing says otherwise and the motion carried", () => {
    expect(saysPassed(decision("1"))).toBe(true);
    expect(saysPassed(decision("1", { motion: "amendment" }))).toBe(true);
    // No result was read: a flyer goes by the count of the votes heard.
    expect(saysPassed(decision("1", { result: null }))).toBe(true);
    expect(saysPassed(decision("1", { result: null, votes: ayes.map((vote) => ({ ...vote, vote: "no" as const })) }))).toBe(false);
    expect(saysPassed(decision("1", { result: "failed" }))).toBe(false);
    // A step on the way, a vote that put the item off, a vote that turned it down: none says it passed.
    expect(saysPassed(decision("1", { motion: "procedural" }))).toBe(false);
    expect(saysPassed(decision("1", { motion: "procedural", putOff: "continued" }))).toBe(false);
    expect(saysPassed(decision("1", { turnedDown: "rejected" }))).toBe(false);
  });

  it("a clerk's action says the item was not adopted at that vote by its first words", () => {
    for (const action of ["Continued", "postponed to a date certain", "Not Adopted", "No Action Taken", "Withdrawn with No New Date", "Denied", "Rescheduled"]) expect(notAdoptedThere(action), action).toBe(true);
    for (const action of ["Adopted", "Adopted as Amended", "Approved On Introduction and Scheduled for Final Passage", "Passed Finally", "placed upon final consideration and do pass", "Received and Filed", "", null]) expect(notAdoptedThere(action), String(action)).toBe(false);
  });
});

describe("rows stated as passed where the record says the item was not adopted", () => {
  it("counts the row, which every other number has as found and right", () => {
    // A vote to continue an item, read as the item passing. The clerk's row says "Continued", with the
    // flag "Pass" (the motion carried) and the same three ayes.
    const result = score([decision("2031-0101"), decision("2031-0102")], record([["2031-0101", "Continued"], ["2031-0102", "Adopted"]]));
    expect(result).toMatchObject({ rows: 2, found: 2, resultCorrect: 2, resultWrong: 0, correct: 6, wrong: 0, blank: 0 });
    expect(result).toMatchObject({ passedNotSo: 1, passedNotSoFiles: ["2031-0101 (Continued)"] });
  });

  it("counts nothing when the decision says what became of the item, or is a step, or failed", () => {
    const official = record([["2031-0101", "Continued"], ["2031-0102", "Not Adopted"], ["2031-0103", "Withdrawn with No New Date"], ["2031-0104", "Not Adopted"]]);
    const result = score([decision("2031-0101", { motion: "procedural", putOff: "continued" }), decision("2031-0102", { turnedDown: "rejected" }), decision("2031-0103", { motion: "procedural" }), decision("2031-0104", { result: "failed" })], official);
    expect(result.found).toBe(4);
    expect(result).toMatchObject({ passedNotSo: 0, passedNotSoFiles: [] });
  });

  it("counts a decision with no result read whose ayes outnumber its noes: a flyer stamps that as passed", () => {
    const result = score([decision("2031-0101", { result: null })], record([["2031-0101", "postponed to a date certain"]]));
    expect(result.passedNotSo).toBe(1);
  });

  it("adds up across meetings, and is the sixth line of every summary", () => {
    const one = score([decision("2031-0101")], record([["2031-0101", "No Action Taken"]]));
    const two = score([decision("2031-0102")], record([["2031-0102", "Adopted"]]));
    const total = addScores([one, two]);
    expect(total).toMatchObject({ passedNotSo: 1, passedNotSoFiles: [] });
    expect(summaryLines(total)[5]).toBe("passed, not   1 of the 2 rows found are stated as passed where the clerk's record says the item was not adopted at that vote; in none of the figures above");
  });
});
