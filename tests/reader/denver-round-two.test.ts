// What Denver's three meetings opened on 2026-12-28 taught the reader, tested on made-up words. The
// council and its agenda here are invented; the wording follows Denver's chair and clerk. Each rule
// has cases it must still refuse.

import { describe, expect, it } from "vitest";
import { findRollCalls, readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Word } from "../../convex/reader/index";
import { answers, filesOf } from "./helpers";

const roster: Member[] = ["Abbott", "Brennan", "Castillo", "Dunmore", "Ellison", "Fairbanks", "Greer"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

const names = ["Abbott", "Brennan", "Castillo", "Dunmore", "Ellison", "Fairbanks", "Greer"];
const calls = (said: string[] = []) => names.map((name, index) => `${index === 0 ? "Council members " : ""}${name}? ${said[index] ?? "Aye."}`).join(" ");

// Resolutions and bills in the order of the agenda, which is the order a block motion reads them in.
const agenda: AgendaLine[] = [
  { id: "h0", order: -1, agendaNumber: null, fileNumber: null, title: "MAYOR'S PROPOSED 2032 BUDGET", matterType: null },
  { id: "budget", order: 0, agendaNumber: null, fileNumber: "31-0400", title: "Mayor’s Proposed 2032 Budget", matterType: "Resolution" },
  { id: "h1", order: 1, agendaNumber: null, fileNumber: null, title: "RESOLUTIONS", matterType: null },
  { id: "r1", order: 2, agendaNumber: null, fileNumber: "31-0412", title: "A resolution approving a proposed agreement with Harbor Paving for street repairs", matterType: "Resolution" },
  { id: "r2", order: 3, agendaNumber: null, fileNumber: "31-0413", title: "A resolution approving the appointment of Dana Whitlock to the Library Board", matterType: "Resolution" },
  { id: "r3", order: 4, agendaNumber: null, fileNumber: "31-0414", title: "A resolution approving the appointment of Lee Okafor to the Library Board", matterType: "Resolution" },
  { id: "r4", order: 5, agendaNumber: null, fileNumber: "31-0415", title: "A resolution approving the appointment of Ines Varga to the Library Board", matterType: "Resolution" },
  { id: "r5", order: 6, agendaNumber: null, fileNumber: "31-0395", title: "A resolution approving a proposed contract with Tidewater Electric for signal upgrades", matterType: "Resolution" },
  { id: "r6", order: 7, agendaNumber: null, fileNumber: "31-0396", title: "A resolution approving a proposed lease of the old depot to the Rail Museum", matterType: "Resolution" },
  { id: "h2", order: 8, agendaNumber: null, fileNumber: null, title: "BILLS FOR FINAL CONSIDERATION", matterType: null },
  { id: "b1", order: 9, agendaNumber: null, fileNumber: "31-0335", title: "A bill for an ordinance vacating the alley behind Mill Street", matterType: "Bill" },
  { id: "b2", order: 10, agendaNumber: null, fileNumber: "31-0370", title: "A bill for an ordinance amending the zoning map for the Foundry District", matterType: "Bill" },
];

const opening = "Good evening and welcome to this meeting of the council. We have a full agenda tonight and I thank everyone for their patience.";
const reminder =
  "Thank you. Council members, remember that this is a block vote and you will need to vote aye. Otherwise this is your last chance to call something out for a separate vote, and I see nobody in the queue, so we will go ahead. Thank you, Council Member Greer, for reading all of that into the record for us tonight.";
const block = (list: string) =>
  readMeeting(say(`${opening} I move that the resolutions be adopted and the bills on final consideration do pass in a block for the following items: Series 31, ${list} ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted and the bills do pass.`), roster, agenda);

describe("a file number that the speech model wrote as two pieces, inside a block list", () => {
  it("is read when the pieces make a number on the agenda at the place the list has got to", () => {
    // "0413, 04, 14, 04, 15, 0395": 0414 and 0415 come after 0413 and before 0395 on the agenda.
    const reading = block("0412, 0413, 04, 14, 04, 15, 0395, 0396, 0335 and 0370.");
    expect(reading.decisions).toHaveLength(1);
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396", "31-0335", "31-0370"]);
  });

  it("leaves out a piece that makes nothing, says so, and keeps the rest of the list", () => {
    // "0413, 13, 04, 14, ...": the first piece is a stray; "0396, 03, and 0335": so is this one.
    const reading = block("0412, 0413, 13, 04, 14, 04, 15, 0395, 0396, 03, and 0335, 0370.");
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396", "31-0335", "31-0370"]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("could not be made out as a file number"))).toBe(true);
  });

  it("does not make a number that is out of the agenda's order, or not on the agenda", () => {
    // "03, 70" would make 0370, which the agenda has after 0395: not where the list has got to.
    const outOfPlace = block("0412, 0413, 03, 70, 0414, 0415, 0395, 0396 and 0335.");
    expect(filesOf(outOfPlace.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396", "31-0335"]);
    // "04, 99": no such file.
    const unknown = block("0412, 0413, 04, 99, 0395, 0396, 0335 and 0370.");
    expect(filesOf(unknown.decisions[0])).toEqual(["31-0412", "31-0413", "31-0395", "31-0396", "31-0335", "31-0370"]);
  });

  it("is the list that follows the motion's own words for it, not a later run of numbers", () => {
    // "...for the following items: ..., but not ...": the items left out are a run of four as well.
    const reading = block("0412, 0413, 0414, 0415, but not 0395, 0396, 0335 or 0370.");
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
  });

  it("is read as a list, pieces and all, when it is short enough to stand just before the roll call", () => {
    const text = `${opening} I move that the resolutions be adopted in a block for the following items: Series 31, 0412, 0413, 04, 14, 04, 15, 0395 and 0396. It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted.`;
    const reading = readMeeting(say(text), roster, agenda);
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396"]);
    expect(reading.decisions[0].items.every((item) => item.how === "block-list")).toBe(true);
  });

  it("still ends the list at words that are not numbers", () => {
    const reading = block("0412, 0413, 0414, 0415, and then we will take 03, 95 separately.");
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
  });
});

describe("a run of file numbers named by its two ends", () => {
  const vote = (named: string) => readMeeting(say(`${opening} Seeing no other members in the queue, Madam Secretary, roll call on Council Resolution ${named}. ${calls(["Nay."])} 6 ayes. 6 ayes. Council Resolution ${named} have been adopted.`), roster, agenda);

  it("is every agenda line numbered between them", () => {
    const reading = vote("310412 through 310415");
    expect(reading.decisions).toHaveLength(1);
    expect(filesOf(reading.decisions[0]).sort()).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
    expect(reading.decisions[0]).toMatchObject({ kind: "together", result: "passed" });
  });

  it("is only the two named when they are joined by “and”, or do not run upward", () => {
    expect(filesOf(vote("310412 and 310415").decisions[0]).sort()).toEqual(["31-0412", "31-0415"]);
    expect(filesOf(vote("310415 through 310412").decisions[0]).sort()).toEqual(["31-0412", "31-0415"]);
  });
});

describe("an answer said twice, or put right, after the member's name", () => {
  const rest = "Brennan? Here. Castillo? Here. Dunmore? Here. Ellison? Here. Fairbanks? Here. Greer? Here. 7 members present.";

  it("is read at the opening roll call: “Aye, here.” and “Aye, or present, excuse me.” are present", () => {
    for (const first of ["Aye, here.", "Aye, or present, excuse me.", "Here, present."]) {
      const [call] = findRollCalls(say(`${opening} Madam Secretary, roll call. Council members Abbott? ${first} ${rest}`), roster);
      expect(call.kind, first).toBe("attendance");
      expect(answers(call)[0], first).toBe("abbott=present");
      expect(call.announcement?.present, first).toBe(7);
    }
  });

  it("settles nothing in a vote: nobody votes “here”", () => {
    const [vote] = findRollCalls(say(`${opening} Madam Secretary, roll call on Council Bill 31-0335. Council members Abbott? Aye, here. Brennan? Aye. Castillo? Aye. Dunmore? Aye. Ellison? Aye. Fairbanks? Aye. Greer? Aye. Council Bill 31-0335 has passed.`), roster);
    expect(vote.kind).toBe("vote");
    expect(vote.calls[0]).toMatchObject({ memberId: "abbott", answer: null, heard: "Aye, here", settledBy: null });
  });

  it("is not read when it ends on a vote after something else, or says aye and no", () => {
    const [attendance] = findRollCalls(say(`${opening} Madam Secretary, roll call. Council members Abbott? Here, aye. ${rest}`), roster);
    expect(attendance.calls.find((call) => call.memberId === "abbott" && call.settledBy === "heard")).toBeUndefined();
    const [vote] = findRollCalls(say(`${opening} Madam Secretary, roll call on Council Bill 31-0335. Council members Abbott? Aye, no. Brennan? Aye. Castillo? Aye. Dunmore? Aye. Ellison? Aye. Fairbanks? Aye. Greer? Aye. Council Bill 31-0335 has passed.`), roster);
    expect(vote.calls.find((call) => call.memberId === "abbott" && call.settledBy === "heard")).toBeUndefined();
  });
});

describe("a roll call on a postponement", () => {
  const vote = (lead: string, announced: string) => readMeeting(say(`${opening} All right, Madam Secretary, ${lead} ${calls(["Aye.", "Nay.", "Aye.", "Aye.", "Nay.", "Aye.", "Aye."])} 5 ayes. 5 ayes. ${announced}`), roster, agenda);

  it("has “has been postponed” for its result, and is a step, not the bill's passage", () => {
    const reading = vote("roll call on the postponement of Council Bill 31-0335.", "Council Bill 310335 has been postponed to, what did we say, March 9th.");
    expect(reading.decisions).toHaveLength(1);
    expect(reading.decisions[0]).toMatchObject({ motion: "procedural", result: "passed", resultWords: "has been postponed", announcedAyes: 5 });
    expect(filesOf(reading.decisions[0])).toEqual(["31-0335"]);
  });

  it("failed when the item has not been postponed", () => {
    const reading = vote("roll call on the postponement of Council Bill 31-0335.", "Council Bill 310335 has not been postponed.");
    expect(reading.decisions[0]).toMatchObject({ result: "failed" });
  });

  it("is the only kind of roll call for which “postponed” is a result", () => {
    // The roll call is on the bill. What is said after the count is about another item, postponed with no vote.
    const reading = vote("roll call on Council Bill 31-0335.", "Council Resolution 310412 has been postponed to March 9th.");
    expect(reading.decisions.every((decision) => decision.result === null)).toBe(true);
  });
});

describe("a roll call that names nothing, after a motion that says an item's title in its own words", () => {
  const motion = "Council Member Castillo, we need a motion regarding the proposed budget and the public hearing notice. Thank you, Madam President. I move that the clerk is instructed to publish notice that the mayor's proposed budget for 2032 is open for inspection in the council office, and that any resident may register an objection to it. Thank you.";
  const bare = `It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The motion passes.`;

  it("is on that item when the motion says the whole title, in any order, and names no other", () => {
    const reading = readMeeting(say(`${opening} ${motion} ${bare}`), roster, agenda);
    expect(reading.decisions).toHaveLength(1);
    expect(filesOf(reading.decisions[0])).toEqual(["31-0400"]);
    expect(reading.decisions[0].items[0].how).toBe("title");
    expect(reading.decisions[0]).toMatchObject({ result: "passed", announcedAyes: 7 });
  });

  it("is left untied when only some of the title is said, or the words are far apart", () => {
    const some = motion.replace("the mayor's proposed budget for 2032", "the proposed budget for 2032");
    expect(readMeeting(say(`${opening} ${some} ${bare}`), roster, agenda).unlinked).toEqual([0]);
    const apart = motion.replace("the mayor's proposed budget for 2032", "the budget, which the mayor's office sent us as proposed back in the fall for the year 2032,");
    expect(readMeeting(say(`${opening} ${apart} ${bare}`), roster, agenda).unlinked).toEqual([0]);
  });

  it("is left untied when an item has been named by number since the last roll call, or the roll call says what it is on", () => {
    const numbered = motion.replace("Thank you, Madam President.", "Thank you, Madam President. This goes with Council Bill 31-0335 from last week, as you know, and with nothing else on tonight's list that I am aware of, so I will be brief about it and simply read what the charter asks me to read into the record here.");
    expect(readMeeting(say(`${opening} ${numbered} ${bare}`), roster, agenda).unlinked).toEqual([0]);
    const said = bare.replace("Madam Secretary, roll call.", "Madam Secretary, roll call on the notice.");
    expect(readMeeting(say(`${opening} ${motion} ${said}`), roster, agenda).unlinked).toEqual([0]);
  });
});
