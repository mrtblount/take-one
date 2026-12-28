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

// The seventh number: a file stated as passed by a decision that none of its rows is paired with. The
// sixth counts paired rows, so it cannot see a file that is stated twice.
describe("files stated as passed beside a row that says the item was not adopted", () => {
  const continued = decision("2031-0101", { atMs: 1000, motion: "procedural", putOff: "continued" });
  // Hours later the consent calendar is read out with the continued item still in it.
  const calendar = decision("2031-0102", { atMs: 9000, kind: "together", fileNumbers: ["2031-0102", "2031-0101", "2031-0103"], lineIds: ["2031-0102", "2031-0101", "2031-0103"] });
  const official = record([["2031-0101", "Continued"], ["2031-0102", "Adopted"], ["2031-0103", "Adopted"]]);

  it("counts the file, which every other number has as found and right, the sixth included", () => {
    const result = score([continued, calendar], official);
    // The clerk's one row for the file is paired with the vote that continued it.
    expect(result).toMatchObject({ rows: 3, found: 3, resultCorrect: 3, resultWrong: 0, correct: 9, wrong: 0, blank: 0, passedNotSo: 0 });
    expect(result).toMatchObject({ passedBeside: 1, passedBesideFiles: ["2031-0101 (Continued)"] });
  });

  it("counts a file once, however many decisions say it passed", () => {
    const again = decision("2031-0101", { atMs: 12000 });
    expect(score([continued, calendar, again], official)).toMatchObject({ passedBeside: 1, passedNotSo: 0 });
  });

  it("counts nothing when the calendar does not list the file, or the other statement does not say it passed", () => {
    const without = { ...calendar, fileNumbers: ["2031-0102", "2031-0103"], lineIds: ["2031-0102", "2031-0103"] };
    expect(score([continued, without], official)).toMatchObject({ passedBeside: 0, passedBesideFiles: [] });
    // A second step on the way, and a vote that failed: neither says the item passed.
    expect(score([continued, decision("2031-0101", { atMs: 9000, motion: "procedural" }), decision("2031-0101", { atMs: 9500, result: "failed" })], official).passedBeside).toBe(0);
  });

  it("counts nothing when some row of the record does adopt the file at this meeting", () => {
    // Continued, taken up again and adopted: two rows, and a third statement that it passed.
    const twoRows = record([["2031-0101", "Continued"], ["2031-0101", "Adopted"]]);
    const adopted = decision("2031-0101", { atMs: 5000 });
    const restated = decision("2031-0101", { atMs: 9000 });
    expect(score([continued, adopted, restated], twoRows)).toMatchObject({ found: 2, passedBeside: 0, passedNotSo: 0 });
  });

  it("counts nothing for a bill with no row at all: that is the fifth number's", () => {
    const result = score([decision("2031-0109")], official);
    expect(result).toMatchObject({ passedBeside: 0, statedNotRecorded: 1 });
  });

  it("is beside the sixth when one statement is paired and says passed and another is not paired", () => {
    // The vote to continue is read as the item passing, and the calendar says it passed as well.
    const misread = decision("2031-0101", { atMs: 1000 });
    expect(score([misread, calendar], official)).toMatchObject({ passedNotSo: 1, passedBeside: 1 });
  });

  it("adds up across meetings, and is the seventh line of every summary", () => {
    const total = addScores([score([continued, calendar], official), score([decision("2031-0102")], record([["2031-0102", "Adopted"]]))]);
    expect(total).toMatchObject({ passedBeside: 1, passedBesideFiles: [] });
    expect(summaryLines(total)).toHaveLength(7);
    expect(summaryLines(total)[6]).toBe("passed beside 1 files are stated as passed by a decision paired with none of their rows, where every row the clerk's record has for the file says it was not adopted at that vote; in none of the figures above");
  });
});
