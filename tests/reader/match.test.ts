// Pairing the clerk's rows with decisions, and turning the clerk's raw record into roster ids and answers.

import { describe, expect, it } from "vitest";
import { clerkAnswer, matchClerkRows, memberForClerkName, normaliseClerkRecord, putsOff, sameVote, turnsDown } from "../../convex/reader/index";
import type { ClerkRow, DecisionsExport, Member } from "../../convex/reader/index";

const roster: Member[] = [
  { id: "houston", name: "Ken Houston", lastName: "Houston" },
  { id: "jenkins", name: "Kevin Jenkins", lastName: "Jenkins" },
  { id: "romero-campbell", name: "Diana Romero Campbell", lastName: "Romero Campbell" },
  { id: "mejia", name: "Melissa Mejía", lastName: "Mejía" },
];

function row(rowId: string, fileNumber: string | null, sequence: number): ClerkRow {
  return { rowId, fileNumber, sequence, passed: true, votes: [] };
}

function decision(atMs: number, motion: "passage" | "amendment" | "procedural", fileNumbers: string[], kind: "decision" | "together" = "decision"): DecisionsExport["decisions"][number] {
  return { atMs, kind, motion, fileNumbers, lineIds: [], result: "passed", votes: [] };
}

describe("normaliseClerkRecord", () => {
  it("cleans the clerk's names and vote values", () => {
    expect(memberForClerkName("Ken Houston ", roster)?.id).toBe("houston");
    expect(memberForClerkName("Kevin  Jenkins", roster)?.id).toBe("jenkins");
    expect(memberForClerkName("Diana Romero Campbell", roster)?.id).toBe("romero-campbell");
    expect(memberForClerkName("Melissa Mejia", roster)?.id).toBe("mejia");
    expect(memberForClerkName("Someone Else", roster)).toBeNull();
    expect(clerkAnswer("Aye")).toBe("aye");
    expect(clerkAnswer("Nay")).toBe("no");
    expect(clerkAnswer("No")).toBe("no");
    expect(clerkAnswer("Abstained")).toBe("abstain");
    expect(clerkAnswer("Excused")).toBe("excused");
    expect(clerkAnswer("Absent")).toBe("absent");
    // Pittsburgh's clerk: not there for this vote. One kind with absent and excused.
    expect(clerkAnswer("Out of Room")).toBe("absent");
    expect(sameVote(clerkAnswer("Out of Room") ?? "aye", "excused")).toBe(true);
    expect(clerkAnswer("Vacant")).toBeNull();
  });

  it("places a member the clerk records as out of the room, instead of counting them as a stranger", () => {
    const rows = normaliseClerkRecord([{ EventItemId: 1, EventItemMatterFile: "2026-0001", EventItemPassedFlagName: "Pass" }], { "1": [{ VotePersonName: "Ken Houston", VoteValueName: "Out of Room" }, { VotePersonName: "Kevin Jenkins", VoteValueName: "Aye" }] }, roster);
    expect(rows[0].votes).toEqual([
      { memberId: "houston", vote: "absent" },
      { memberId: "jenkins", vote: "aye" },
    ]);
    expect(rows[0].strangers).toBeUndefined();
  });

  it("treats absent and excused as one kind of vote, and abstain and recused as one kind", () => {
    expect(sameVote("absent", "excused")).toBe(true);
    expect(sameVote("abstain", "recused")).toBe(true);
    expect(sameVote("aye", "no")).toBe(false);
    expect(sameVote("absent", "abstain")).toBe(false);
  });

  it("keeps only rows with recorded votes and lists people it could not place", () => {
    const rows = normaliseClerkRecord(
      [
        { EventItemId: 1, EventItemMatterFile: " 27-0216 ", EventItemMinutesSequence: 45, EventItemPassedFlagName: "Pass", EventItemActionName: "Adopted", EventItemTitle: "Collision  repair" },
        { EventItemId: 2, EventItemMatterFile: "27-0999", EventItemMinutesSequence: 46, EventItemPassedFlagName: "Pass" },
        { EventItemId: 3, EventItemMatterFile: null, EventItemMinutesSequence: 32, EventItemPassedFlagName: "Fail" },
      ],
      {
        "1": [
          { VotePersonName: "Ken Houston ", VoteValueName: "Abstained" },
          { VotePersonName: "Kevin  Jenkins", VoteValueName: "Aye" },
          { VotePersonName: "Pat Stranger", VoteValueName: "Aye" },
        ],
        "3": [{ VotePersonName: "Melissa Mejía", VoteValueName: "Nay" }],
      },
      roster,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ rowId: "1", fileNumber: "27-0216", sequence: 45, passed: true, action: "Adopted", title: "Collision repair" });
    expect(rows[0].votes).toEqual([
      { memberId: "houston", vote: "abstain" },
      { memberId: "jenkins", vote: "aye" },
    ]);
    expect(rows[0].strangers).toEqual([{ name: "Pat Stranger", value: "Aye" }]);
    expect(rows[1]).toMatchObject({ rowId: "3", fileNumber: null, passed: false });
  });
});

describe("matchClerkRows", () => {
  it("pairs a row with the decision that lists its file number, and a together decision with every file it lists", () => {
    const rows = [row("a", "26-1762", 26), row("b", "26-1830", 43), row("c", "26-1785", 46)];
    const decisions = [decision(1000, "passage", ["26-1762"]), decision(2000, "passage", ["26-1830", "26-1785"], "together")];
    expect(matchClerkRows(rows, decisions)).toEqual({ rows: [0, 1, 1], unmatchedDecisions: [] });
  });

  it("pairs several rows for one file number with its decisions in order when the counts are equal", () => {
    // Amended, amended, amended, passed as amended: minutes order against time order.
    const rows = [row("pass", "26-1540", 38), row("am1", "26-1540", 35), row("am3", "26-1540", 37), row("am2", "26-1540", 36)];
    const decisions = [decision(100, "amendment", ["26-1540"]), decision(200, "amendment", ["26-1540"]), decision(300, "amendment", ["26-1540"]), decision(400, "passage", ["26-1540"])];
    expect(matchClerkRows(rows, decisions).rows).toEqual([3, 0, 2, 1]);
  });

  it("counts a procedural decision when the clerk has a row for it", () => {
    const rows = [row("out-of-order", "26-1843", 19), row("published", "26-1843", 107)];
    const decisions = [decision(100, "procedural", ["26-1843"]), decision(900, "passage", ["26-1843"])];
    expect(matchClerkRows(rows, decisions).rows).toEqual([0, 1]);
  });

  it("drops procedural decisions when the counts differ", () => {
    // Opening a hearing has no row; the vote on the item has one.
    const rows = [row("adopted", "27-0229", 26)];
    const decisions = [decision(100, "procedural", ["27-0229"]), decision(200, "passage", ["27-0229"])];
    expect(matchClerkRows(rows, decisions)).toEqual({ rows: [1], unmatchedDecisions: [0] });
  });

  it("pairs from the end when the counts still differ, and leaves the rest not found", () => {
    // Three rows, four decisions; two are left after dropping the procedural ones: the last two rows are paired.
    const rows = [row("am1", "26-1", 1), row("am2", "26-1", 2), row("pass", "26-1", 3)];
    const decisions = [decision(40, "procedural", ["26-1"]), decision(50, "procedural", ["26-1"]), decision(100, "amendment", ["26-1"]), decision(200, "passage", ["26-1"])];
    expect(matchClerkRows(rows, decisions)).toEqual({ rows: [null, 2, 3], unmatchedDecisions: [0, 1] });
    // Equal counts pair in order even when one decision is procedural: nothing is dropped.
    expect(matchClerkRows(rows, decisions.slice(1)).rows).toEqual([0, 1, 2]);
    // One row, two decisions: the row is paired with the later decision.
    expect(matchClerkRows([row("pass", "26-2", 9)], [decision(100, "amendment", ["26-2"]), decision(200, "passage", ["26-2"])])).toEqual({ rows: [1], unmatchedDecisions: [0] });
  });

  it("never pairs a row that has no file number, and reports decisions no row was paired with", () => {
    const rows = [row("block", null, 40), row("x", "26-9", 41)];
    const decisions = [decision(100, "passage", ["26-8"]), decision(200, "passage", ["26-9"])];
    expect(matchClerkRows(rows, decisions)).toEqual({ rows: [null, 1], unmatchedDecisions: [0] });
  });

  it("compares file numbers without regard to spacing or capitals", () => {
    expect(matchClerkRows([row("a", "CB 26-17", 1)], [decision(100, "passage", ["cb26-17"])]).rows).toEqual([0]);
  });
});

describe("a vote that puts an item off", () => {
  const acted = (rowId: string, fileNumber: string, sequence: number, action: string): ClerkRow => ({ ...row(rowId, fileNumber, sequence), action });
  const putOff = (atMs: number, fileNumbers: string[], word: "continued" | "scheduled" | "postponed" = "continued"): DecisionsExport["decisions"][number] => ({ ...decision(atMs, "procedural", fileNumbers), putOff: word });

  it("knows a clerk's action of that kind by its first word", () => {
    for (const action of ["Continued", "Scheduled", "Rescheduled", "postponed to a date certain", "Referred", "* Continued"]) expect(putsOff(action), action).toBe(true);
    // A passage that also sets a date, a withdrawal, and everything else.
    for (const action of ["Approved On Introduction and Scheduled for Final Passage", "Withdrawn with No New Date", "Adopted", "Read and referred", "Not Adopted", "", null, undefined]) expect(putsOff(action), String(action)).toBe(false);
  });

  it("is paired with the row the clerk gave an action of that kind, whatever its word", () => {
    // "To schedule this item to the next agenda" is "Continued" in the clerk's record.
    expect(matchClerkRows([acted("c", "26-28", 40, "Continued")], [putOff(900, ["26-28"], "scheduled")])).toEqual({ rows: [0], unmatchedDecisions: [] });
  });

  it("is paired even when another procedural vote was taken on the same item", () => {
    // An urgency finding and then a continuance, and the clerk has a row for the continuance alone.
    // Before, both were set aside as procedural when the counts differed, and the row was not found.
    const rows = [acted("c", "26-28", 40, "Continued")];
    expect(matchClerkRows(rows, [decision(100, "procedural", ["26-28"]), putOff(900, ["26-28"])])).toEqual({ rows: [1], unmatchedDecisions: [0] });
  });

  it("never stands for the item's passage", () => {
    // The vote to continue was read and the later vote to adopt was not: the row for the adoption is not found.
    expect(matchClerkRows([acted("a", "26-28", 41, "Adopted")], [putOff(900, ["26-28"])])).toEqual({ rows: [null], unmatchedDecisions: [0] });
    // A motion to continue that lost, and then the item passed: each with its own row.
    const rows = [acted("a", "26-28", 41, "Adopted"), acted("c", "26-28", 40, "Continued")];
    expect(matchClerkRows(rows, [putOff(900, ["26-28"]), decision(1200, "passage", ["26-28"])]).rows).toEqual([1, 0]);
    // The same with the continuance not read at all: the passage still finds its own row, and the row
    // for the continuance is paired with nothing.
    expect(matchClerkRows(rows, [decision(1200, "passage", ["26-28"])]).rows).toEqual([0, null]);
  });

  it("pairs from the end when there are more such votes than rows", () => {
    // A motion to continue that lost and one that carried; the clerk recorded the one that carried.
    expect(matchClerkRows([acted("c", "26-28", 40, "Continued")], [putOff(500, ["26-28"]), putOff(900, ["26-28"])])).toEqual({ rows: [1], unmatchedDecisions: [0] });
  });

  it("covers every item of a motion that continues several", () => {
    const rows = [acted("a", "27-37", 20, "Continued"), acted("b", "27-41", 21, "Continued"), acted("c", "27-50", 22, "Adopted")];
    const decisions = [{ ...putOff(900, ["27-37", "27-41"]), kind: "together" as const }, decision(900, "passage", ["27-50"])];
    expect(matchClerkRows(rows, decisions)).toEqual({ rows: [0, 0, 1], unmatchedDecisions: [] });
  });

  it("leaves a row of that kind to the other decisions when no decision puts the item off", () => {
    // As before: a decision that does not say it puts the item off is paired by the old rule.
    expect(matchClerkRows([acted("c", "26-28", 40, "Continued")], [decision(900, "passage", ["26-28"])]).rows).toEqual([0]);
    expect(matchClerkRows([acted("c", "26-28", 40, "postponed to a date certain")], [decision(900, "procedural", ["26-28"])]).rows).toEqual([0]);
  });
});

describe("a vote that turns an item down", () => {
  const acted = (rowId: string, fileNumber: string, sequence: number, action: string): ClerkRow => ({ ...row(rowId, fileNumber, sequence), action });
  const turnedDown = (atMs: number, fileNumbers: string[], word: "rejected" | "denied" = "rejected"): DecisionsExport["decisions"][number] => ({ ...decision(atMs, "passage", fileNumbers), turnedDown: word });

  it("knows a clerk's action of that kind by its first words", () => {
    for (const action of ["Not Adopted", "Denied", "Rejected", "* Not Adopted"]) expect(turnsDown(action), action).toBe(true);
    // An adoption, a continuance, a withdrawal, and "adopted" with the flag "Fail", which is a motion to adopt that lost.
    for (const action of ["Adopted", "Continued", "Withdrawn with No New Date", "No Action Taken", "adopted", "", null, undefined]) expect(turnsDown(action), String(action)).toBe(false);
  });

  it("is paired with the row the clerk gave an action of that kind", () => {
    // "To reject the slate" carried: the clerk's row says "Not Adopted", with the flag "Pass".
    expect(matchClerkRows([acted("n", "26-69", 42, "Not Adopted")], [turnedDown(900, ["26-69"])])).toEqual({ rows: [0], unmatchedDecisions: [] });
  });

  it("never stands for the item's passage, and leaves that row to the decision that adopts it", () => {
    // The reader says the item was rejected and the clerk says it was adopted: the row is not found.
    expect(matchClerkRows([acted("a", "26-69", 42, "Adopted")], [turnedDown(900, ["26-69"])])).toEqual({ rows: [null], unmatchedDecisions: [0] });
    // One roll call, two pieces: the one it adopts and the one it turns down, each with its own row.
    const rows = [acted("n", "27-129", 6, "Not Adopted"), acted("a", "27-130", 7, "Adopted")];
    expect(matchClerkRows(rows, [decision(900, "passage", ["27-130"]), turnedDown(900, ["27-129"])]).rows).toEqual([1, 0]);
  });

  it("leaves a row of that kind to the other decisions when no decision turns the item down", () => {
    // As before: a decision that says nothing of the kind is paired by the old rule, and the scorer's
    // sixth number is what holds a "passed" against the row.
    expect(matchClerkRows([acted("n", "26-69", 42, "Not Adopted")], [decision(900, "passage", ["26-69"])]).rows).toEqual([0]);
  });
});
