// A member who is called, gives no answer the transcript has, and is never called again. Tested on
// made-up words; the council and its agenda are invented. The rule is in rollcalls.ts
// (absentWhenNotCalledAgain). What it must refuse is most of this file.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Decision, Member, Word } from "../../convex/reader/index";

const roster: Member[] = ["Adams", "Baker", "Clark", "Davis", "Evans"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));

const agenda: AgendaLine[] = [
  { id: "h1", order: 1, agendaNumber: "1", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  { id: "a", order: 2, agendaNumber: "1.1", fileNumber: "30-0101", title: "A resolution approving the purchase of two street sweepers", matterType: "Resolution" },
  { id: "b", order: 3, agendaNumber: "1.2", fileNumber: "30-0102", title: "A resolution accepting a grant for library roof repairs", matterType: "Resolution" },
  { id: "c", order: 4, agendaNumber: "1.3", fileNumber: "30-0103", title: "An ordinance renaming Maple Court as Linden Court", matterType: "Ordinance" },
  { id: "h2", order: 5, agendaNumber: "2", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "d", order: 6, agendaNumber: "2.1", fileNumber: "30-0104", title: "An ordinance adopting the annual budget for the harbor district", matterType: "Ordinance" },
];

/** Words with made-up timings: one every 400 ms, and `pause` more milliseconds after any word written with a trailing "~". */
function say(text: string, pause = 0): Word[] {
  let at = 0;
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((raw) => {
      const waits = raw.endsWith("~");
      const w = waits ? raw.slice(0, -1) : raw;
      const word = { w, s: at, e: at + 300 };
      at += 400 + (waits ? pause : 0);
      return word;
    });
}

const opening = "Good morning. Would the clerk please take the roll? Adams? Here. Baker? Here. Clark? Here. Davis? Here. Evans? Here. 5 members present.";
const on = (item: string, called: string, announced: string) => `Madam Clerk, roll call on item ${item}. ${called} ${announced} Item ${item} has been adopted.`;
// Baker is called and nothing comes back; four ayes are announced and four are heard.
const unanswered = on("2.1", "Adams? Aye. Baker? Clark? Aye. Davis? Aye. Evans? Aye.", "4 ayes. 4 ayes.");
const withoutBaker = (item: string, announced = "4 ayes. 4 ayes.") => on(item, "Adams? Aye. Clark? Aye. Davis? Aye. Evans? Aye.", announced);
const baker = (decision: Decision) => decision.votes.find((vote) => vote.memberId === "baker");
const read = (text: string, pause = 0) => readMeeting(say(text, pause), roster, agenda);

describe("a member who is called, does not answer, and is never called again", () => {
  it("is absent in that roll call when the count is complete without them, and the tab is told why", () => {
    const reading = read(`${opening} ${unanswered} ${withoutBaker("1.2")} ${withoutBaker("1.3")}`);
    expect(reading.decisions).toHaveLength(3);
    expect(baker(reading.decisions[0])).toMatchObject({ vote: "absent", settledBy: "not-called-again", blankReason: null });
    expect(baker(reading.decisions[0])?.settledWhy).toBe("The clerk called this member and no answer came. The count the clerk announced is complete without them, and the clerk did not call them again in any later roll call of the meeting.");
    // In the roll calls after it they were absent already: the clerk did not call them.
    expect(baker(reading.decisions[1])).toMatchObject({ vote: "absent", settledBy: "not-called" });
    expect(baker(reading.decisions[2])).toMatchObject({ vote: "absent", settledBy: "not-called" });
    expect(reading.rollCalls[1].problems.some((problem) => problem.includes("Baker was called") && problem.includes("taken as absent"))).toBe(true);
    // The call itself is still an unanswered call.
    expect(reading.rollCalls[1].calls.find((call) => call.memberId === "baker")).toMatchObject({ answer: null, settledBy: null });
  });

  it("holds when both sides were counted aloud", () => {
    const both = on("2.1", "Adams? Aye. Baker? Clark? Aye. Davis? Nay. Evans? Aye.", "Motion passes with a vote of 3 ayes, 1 no.");
    const reading = read(`${opening} ${both} ${withoutBaker("1.2")}`);
    expect(baker(reading.decisions[0])).toMatchObject({ vote: "absent", settledBy: "not-called-again" });
  });

  it("is left blank when the clerk calls them in any later roll call", () => {
    const again = on("1.3", "Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye.", "5 ayes. 5 ayes.");
    const reading = read(`${opening} ${unanswered} ${withoutBaker("1.2")} ${again}`);
    expect(baker(reading.decisions[0])).toMatchObject({ vote: null, settledBy: null });
    expect(baker(reading.decisions[0])?.blankReason).toContain("complete without this member");
    expect(baker(reading.decisions[0])?.settledWhy).toBeUndefined();
  });

  it("is left blank when there is no later roll call, however long the clerk waited", () => {
    const reading = read(`${opening} ${unanswered.replace("Baker?", "Baker?~")}`, 8000);
    expect(reading.decisions).toHaveLength(1);
    expect(baker(reading.decisions[0])).toMatchObject({ vote: null, settledBy: null });
    expect(baker(reading.decisions[0])?.blankReason).toContain("complete without this member");
  });

  it("is left blank when the count is not complete without them", () => {
    // Two members called and not heard, and one aye short of the count: one of them gave it.
    const short = on("2.1", "Adams? Aye. Baker? Clark? Davis? Aye. Evans? Aye.", "4 ayes. 4 ayes.");
    const later = on("1.2", "Adams? Aye. Davis? Aye. Evans? Aye.", "3 ayes. 3 ayes.");
    const reading = read(`${opening} ${short} ${later}`);
    expect(baker(reading.decisions[0])).toMatchObject({ vote: null });
    expect(baker(reading.decisions[0])?.blankReason).toContain("more than one member could be the missing aye");
  });

  it("is left blank when no count was announced, or the count was heard two ways", () => {
    const none = on("2.1", "Adams? Aye. Baker? Clark? Aye. Davis? Aye. Evans? Aye.", "");
    expect(baker(read(`${opening} ${none} ${withoutBaker("1.2")}`).decisions[0])).toMatchObject({ vote: null });
    const twice = on("2.1", "Adams? Aye. Baker? Clark? Aye. Davis? Aye. Evans? Aye.", "4 ayes. 5 ayes.");
    expect(baker(read(`${opening} ${twice} ${withoutBaker("1.2")}`).decisions[0])).toMatchObject({ vote: null });
  });

  it("is not absent when a later count needs a vote nobody was heard to give: a name may have been lost there", () => {
    // Five ayes announced, four heard, and nobody called is missing an answer: somebody voted whose
    // name the transcript does not have. "Not called" is then not something the clerk did.
    const text = `${opening} ${unanswered} ${withoutBaker("1.2", "5 ayes. 5 ayes.")}`;
    // Five members were counted present, five votes are counted here, and five members have been heard
    // by name: the fifth aye is the one member of them not heard in this roll call (rollcalls.ts,
    // theRoomCounted).
    const reading = read(text);
    expect(baker(reading.decisions[1])).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(baker(reading.decisions[0])).toMatchObject({ vote: null, settledBy: null });
    // With that step switched off, as it was before 2026-12-28: blank in both.
    const before = process.env.TAKE_ONE_ROOM_COUNTED;
    process.env.TAKE_ONE_ROOM_COUNTED = "off";
    try {
      const without = read(text);
      expect(baker(without.decisions[1])).toMatchObject({ vote: null });
      expect(baker(without.decisions[0])).toMatchObject({ vote: null, settledBy: null });
    } finally {
      if (before === undefined) delete process.env.TAKE_ONE_ROOM_COUNTED;
      else process.env.TAKE_ONE_ROOM_COUNTED = before;
    }
  });

  it("is left blank when an unclear word stood where the answer should be", () => {
    const unclear = on("2.1", "Adams? Aye. Baker? Right. Clark? Aye. Davis? Aye. Evans? Aye.", "4 ayes. 4 ayes.");
    const reading = read(`${opening} ${unclear} ${withoutBaker("1.2")}`);
    expect(baker(reading.decisions[0])).toMatchObject({ vote: null });
  });
});
