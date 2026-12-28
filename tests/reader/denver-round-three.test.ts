// What Denver's four meetings of the locked test taught the reader, tested on made-up words. The
// council and its agenda here are invented; the wording follows Denver's chair and clerk. Each rule
// has cases it must still refuse.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Reading, Word } from "../../convex/reader/index";
import { NO_LONGER_CALLED } from "../../convex/reader/rollcalls";
import { filesOf } from "./helpers";

const names = ["Abbott", "Brennan", "Castillo", "Dunmore", "Ellison", "Fairbanks", "Greer"];
const roster: Member[] = names.map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

// Resolutions and bills in the order of the agenda, which is the order a block motion reads them in.
const agenda: AgendaLine[] = [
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
const everything = ["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396", "31-0335", "31-0370"];

const welcome = "Good evening and welcome to this meeting of the council. We have a full agenda tonight and I thank everyone for their patience.";
const opening = `${welcome} Madam Secretary, roll call. ${names.map((name, index) => `${index === 0 ? "Council members " : ""}${name}? Here.`).join(" ")} 7 members present. There are 7 members present. Thank you. We have no communications this evening.`;
const calls = (called: string[] = names, said: Record<string, string> = {}) => called.map((name, index) => `${index === 0 ? "Council members " : ""}${name}? ${said[name] ?? "Aye."}`).join(" ");
// What the chair says between the motion and the roll call. In the real meetings the list itself is
// long enough to stand clear of the roll call; here it is short, so these words do that.
const reminder =
  "Thank you. Council members, remember that this is a block vote and you will need to vote aye. Otherwise this is your last chance to call something out for a separate vote, and I see nobody in the queue, so we will go ahead. Thank you, Council Member Greer, for reading all of that into the record for us tonight.";
/** A block motion with `list` read into it. `before` is said earlier in the meeting, `after` once the block has passed. */
const block = (list: string, before = "", after = ""): Reading =>
  readMeeting(
    say(
      `${opening} ${before} I move that the resolutions be adopted and the bills on final consideration do pass in a block for the following items: Series 31, ${list} ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted and the bills do pass. ${after}`,
    ),
    roster,
    agenda,
  );
const postponed = (file: string) => `Council Resolution ${file} has been called out for a postponement by Council Member Greer. No motion is required. Council Resolution ${file} has been postponed to Monday, March 3rd. Madam Secretary, please put the next item on our screens.`;
const notes = (reading: Reading) => reading.rollCalls.flatMap((rollCall) => rollCall.problems);

describe("a list read into a block motion, past what the reader of it says besides the numbers", () => {
  it("goes on past a number broken off and said again", () => {
    // "26-1621, 26-6— 26-1584": the dash is the member breaking off.
    expect(filesOf(block("0412, 0413, 04— 0414, 0415, 0395, 0396, 0335 and 0370.").decisions[0])).toEqual(everything);
  });

  it("goes on when the list is started over from a number already read", () => {
    // "for the following items: 26-1685, a series of 26-1685, 1686, ...".
    expect(filesOf(block("0412, a series of 0412, 0413, 0414, 0415, 0395, 0396, 0335 and 0370.").decisions[0])).toEqual(everything);
    expect(filesOf(block("0412, 0413, 0414, sorry, let me start that again, 0413, 0414, 0415, 0395, 0396, 0335 and 0370.").decisions[0])).toEqual(everything);
  });

  it("goes on past something said aside in a sentence of its own", () => {
    // "1798, 1741. See back of page. 1728, 1727".
    expect(filesOf(block("0412, 0413, 0414, 0415. See back of page. 0395, 0396, 0335 and 0370.").decisions[0])).toEqual(everything);
  });

  it("leaves out a number that steps out of the agenda's order, says so, and keeps the rest", () => {
    // 0395 stands after 0415 on the agenda; said between 0413 and 0414 it was misheard. The item it
    // names was postponed earlier in the meeting, so nothing else puts it in the block.
    const reading = block("0412, 0413, 0395, 0414, 0415, 0396, 0335 and 0370.", postponed("31-0395"));
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0396", "31-0335", "31-0370"]);
    expect(notes(reading).some((note) => note.includes("31-0395 was read in the list of items out of the agenda's order"))).toBe(true);
  });

  it("refuses: words that carry on the sentence the numbers are in end the list", () => {
    // What "but not" and "separately" say about the numbers after them is not for the reader to guess.
    expect(filesOf(block("0412, 0413, 0414, 0415, but not 0395, 0396, 0335 or 0370.").decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
    expect(filesOf(block("0412, 0413, 0414, 0415, and then we will take 0395 separately.").decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
    // After a word that does not say no, a number the meeting takes up by itself is left out. (When
    // nothing else in the meeting names the item and nothing is said about the number, it is read:
    // tests/reader/lists-and-leads-under-damage.test.ts.)
    const cut = block(
      "0412, 0413, 0414, 0415, 0395, 0396, 0335 and hallelujah 0370.",
      "",
      "Madam Secretary, please put the next item on our screens. Council Bill 31-0370. Council Member Greer, will you please put Council Bill 31-0370 on the floor for final passage?",
    );
    expect(filesOf(cut.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396", "31-0335"]);
    // The number left out is said, so it does not pass in silence.
    expect(notes(cut)).toContain("31-0370 was read in the list of items after words that are not numbers, and the meeting names it somewhere else as well, where it may have been taken out of this motion; it is not listed.");
    expect(notes(block("0412, 0413, 0414, 0415, but not 0395, 0396, 0335 or 0370.")).some((note) => note.includes("4 more numbers that are on the agenda follow those words and are not listed"))).toBe(true);
  });

  it("refuses: a sentence between two numbers that has a number in it, or goes on too long", () => {
    // The sentence is about that number: the list ends before it.
    expect(filesOf(block("0412, 0413, 0414, 0415. We will take 0395 next week. 0396, 0335 and 0370.").decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
    const long = "I am sorry, I have lost my place on this page and I need a moment to find it again.";
    expect(filesOf(block(`0412, 0413, 0414, 0415. ${long} 0395, 0396, 0335 and 0370.`).decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
  });

  it("refuses: a restart or an aside with a word in it that says no", () => {
    // "but not 0415 or 0395": 0415 has been read already, which is how a restart looks.
    expect(filesOf(block("0412, 0413, 0414, 0415, but not 0415 or 0395, 0396, 0335 and 0370.").decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
    expect(filesOf(block("0412, 0413, 0414, 0415. Not the ones on the back. 0395, 0396, 0335 and 0370.").decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
  });

  it("refuses: a number broken off with nothing said again after it", () => {
    expect(filesOf(block("0412, 0413, 0414, 0415, 03— and that is all of them.").decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415"]);
  });

  it("refuses: a motion that does not say where its list begins is read as an unbroken run, as before", () => {
    const text = `${opening} I move that the resolutions be adopted in a block: Series 31, 0412, 0413, 0414, 0415. See back of page. 0395, 0396, 0335 and 0370. ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted.`;
    const reading = readMeeting(say(text), roster, agenda);
    // With nothing to mark the list off, the last unbroken run of four is the list.
    expect(filesOf(reading.decisions[0])).toEqual(["31-0395", "31-0396", "31-0335", "31-0370"]);
  });
});

describe("an item of the block's part of the agenda that the list, as it could be read, does not name", () => {
  // On 2026-12-28, in the pull request that made this change, such an item was stated as part of the
  // block for a quarter of an hour, when the list held the rest of its part and nothing else in the
  // meeting named it. That was taken out before the change was merged: nobody was heard to read its
  // number into the motion, and the reader states only what the words say. What the rule found is
  // kept as a note on the roll call. The cases below are the ones the rule refused; they get no note
  // either.
  const inBlock = (reading: Reading) => reading.decisions[0].items.map((entry) => `${entry.fileNumber} ${entry.how}`);
  const noted = (reading: Reading) => notes(reading).filter((note) => note.includes("the list did not name as it could be read"));
  const withoutOne = "0412, 0413, 0415, 0395, 0396, 0335 and 0370.";

  it("is not stated, and a note on the roll call names it, when the list holds the rest of its part and nothing else in the meeting names it", () => {
    // "1779, 1784" where the agenda has 1771 between them: here 0414 is the number lost.
    const reading = block(withoutOne);
    expect(reading.decisions).toHaveLength(1);
    expect(inBlock(reading)).toEqual(["31-0412 block-list", "31-0413 block-list", "31-0415 block-list", "31-0395 block-list", "31-0396 block-list", "31-0335 block-list", "31-0370 block-list"]);
    expect(noted(reading)).toEqual([
      "The part of the agenda this block covers has one item the list did not name as it could be read: 31-0414. Nothing else in the meeting names it either. No decision is stated on it, because nobody was heard to read its number into the motion.",
    ]);
  });

  it("names every such item in the one note", () => {
    // Two of the six resolutions lost, with the two bills: the list still holds three quarters of what the part has left.
    const agendaWithMore: AgendaLine[] = [
      ...agenda.slice(0, 7),
      { id: "r7", order: 7.1, agendaNumber: null, fileNumber: "31-0397", title: "A resolution approving a proposed easement for the Harbor Trail", matterType: "Resolution" },
      { id: "r8", order: 7.2, agendaNumber: null, fileNumber: "31-0398", title: "A resolution approving a proposed grant for the Harbor Trail", matterType: "Resolution" },
      ...agenda.slice(7),
    ];
    const text = `${opening} I move that the resolutions be adopted and the bills on final consideration do pass in a block for the following items: Series 31, 0412, 0413, 0415, 0395, 0396, 0398, 0335 and 0370. ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted and the bills do pass.`;
    const reading = readMeeting(say(text), roster, agendaWithMore);
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0415", "31-0395", "31-0396", "31-0398", "31-0335", "31-0370"]);
    expect(noted(reading)).toHaveLength(1);
    expect(noted(reading)[0]).toContain("has 2 items the list did not name as it could be read: 31-0414, 31-0397.");
    expect(noted(reading)[0]).toContain("No decision is stated on them");
  });

  it("names the items of a part the motion names in its own words and the list read nothing of", () => {
    // Denver 12718, 1:18:12: "I move that resolutions be adopted and bills on final consideration be
    // placed upon final consideration and do pass in a block for the following items." Then the
    // resolutions, "0674, 0675, Oh my gosh, that's it", and none of the bills. The clerk has the bills
    // in the block. Nobody was heard to read their numbers, so they are not stated, and the note says so.
    const reading = block("0412, 0413, 0414, 0415, 0395 and 0396. Oh my gosh, that is it.");
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396"]);
    expect(noted(reading)).toEqual([
      "The part of the agenda this block covers has 2 items the list did not name as it could be read: 31-0335, 31-0370. Nothing else in the meeting names them either. No decision is stated on them, because nobody was heard to read their numbers into the motion.",
    ]);
  });

  it("refuses: a part the list read nothing of, when the motion does not name it", () => {
    // "I move that the resolutions be adopted in a block": the bills are not what this motion is on.
    const text = `${opening} I move that the resolutions be adopted in a block for the following items: Series 31, 0412, 0413, 0414, 0415, 0395 and 0396. ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted.`;
    const reading = readMeeting(say(text), roster, agenda);
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396"]);
    expect(noted(reading)).toEqual([]);
  });

  it("refuses: an item the meeting names by number anywhere else, before the block or after it", () => {
    // Postponed before the block, with no roll call: the list leaves it out on purpose.
    const before = block(withoutOne, postponed("31-0414"));
    expect(filesOf(before.decisions[0])).not.toContain("31-0414");
    expect(noted(before)).toEqual([]);
    // Taken up after the block: whatever is done with it there, it was not in the block.
    const later = block(withoutOne, "", "Madam Secretary, please put Council Resolution 31-0414 on our screens. Council Member Greer, your comments.");
    expect(filesOf(later.decisions[0])).not.toContain("31-0414");
    expect(noted(later)).toEqual([]);
  });

  it("refuses: a word that says no in the motion after its list", () => {
    const reading = block("0412, 0413, 0415, 0395, 0396, 0335 and 0370, but nothing else on that page.");
    expect(filesOf(reading.decisions[0])).not.toContain("31-0414");
    expect(noted(reading)).toEqual([]);
  });

  it("refuses: a part of the agenda the list holds too little of", () => {
    // Three of the six resolutions, and three left: the list does not hold the rest of the part.
    const half = block("0412, 0413, 0414, 0335 and 0370.");
    expect(filesOf(half.decisions[0])).toEqual(["31-0412", "31-0413", "31-0414", "31-0335", "31-0370"]);
    expect(noted(half)).toEqual([]);
    // One of the two bills: fewer than three items of that part are in the list.
    const oneBill = block("0412, 0413, 0414, 0415, 0395, 0396 and 0335.");
    expect(filesOf(oneBill.decisions[0])).not.toContain("31-0370");
    expect(noted(oneBill)).toEqual([]);
  });

  it("refuses: a motion that does not say where its list begins", () => {
    const text = `${opening} I move that the resolutions be adopted in a block: Series 31, 0412, 0413, 0415, 0395, 0396, 0335 and 0370. ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted.`;
    const reading = readMeeting(say(text), roster, agenda);
    expect(filesOf(reading.decisions[0])).not.toContain("31-0414");
    expect(noted(reading)).toEqual([]);
  });

  it("refuses: words that do not hold the meeting from its opening roll call", () => {
    // The item may have been postponed before these words begin.
    const text = `${welcome} I move that the resolutions be adopted and the bills on final consideration do pass in a block for the following items: Series 31, ${withoutOne} ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted and the bills do pass.`;
    const reading = readMeeting(say(text), roster, agenda);
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0413", "31-0415", "31-0395", "31-0396", "31-0335", "31-0370"]);
    expect(noted(reading)).toEqual([]);
  });
});

describe("a member the clerk stops calling", () => {
  const vote = (file: string, called: string[], count: string, said: Record<string, string> = {}) =>
    `Seeing no other council members in the queue, Madam Secretary, roll call on Council Resolution ${file}. ${calls(called, said)} Madam Secretary, close the voting and announce the results. ${count} Council Resolution ${file} has been adopted. Thank you. Madam Secretary, please put the next item on our screens.`;
  const withoutGreer = names.filter((name) => name !== "Greer");
  const greer = (reading: Reading, decision: number) => reading.decisions[decision].votes.find((entry) => entry.memberId === "greer");
  const first = vote("31-0412", names, "7 ayes. 7 ayes.");

  it("is absent in each of two or more roll calls at the end of the meeting, when every count is complete without them", () => {
    const reading = readMeeting(say(`${opening} ${first} ${vote("31-0413", withoutGreer, "6 ayes. 6 ayes.")} ${vote("31-0414", withoutGreer, "6 ayes. 6 ayes.")}`), roster, agenda);
    expect(reading.decisions).toHaveLength(3);
    expect(greer(reading, 0)).toMatchObject({ vote: "aye" });
    expect(greer(reading, 1)).toMatchObject({ vote: "absent", settledBy: "not-called", settledWhy: NO_LONGER_CALLED });
    expect(greer(reading, 2)).toMatchObject({ vote: "absent", settledBy: "not-called", settledWhy: NO_LONGER_CALLED });
  });

  it("refuses: one roll call at the end may be a name the transcript lost", () => {
    const reading = readMeeting(say(`${opening} ${first} ${vote("31-0413", withoutGreer, "6 ayes. 6 ayes.")}`), roster, agenda);
    expect(greer(reading, 1)).toMatchObject({ vote: null });
    expect(greer(reading, 1)?.blankReason).toContain("complete without this member");
  });

  it("refuses: a member the clerk calls again later was in the room", () => {
    const reading = readMeeting(say(`${opening} ${first} ${vote("31-0413", withoutGreer, "6 ayes. 6 ayes.")} ${vote("31-0414", withoutGreer, "6 ayes. 6 ayes.")} ${vote("31-0415", names, "7 ayes. 7 ayes.")}`), roster, agenda);
    expect(greer(reading, 1)).toMatchObject({ vote: null });
    expect(greer(reading, 2)).toMatchObject({ vote: null });
    expect(greer(reading, 3)).toMatchObject({ vote: "aye" });
  });

  it("refuses: a count that is not complete without the member", () => {
    // Seven ayes were announced and six heard: the seventh is hers, whose name was lost.
    const reading = readMeeting(say(`${opening} ${first} ${vote("31-0413", withoutGreer, "7 ayes. 7 ayes.")} ${vote("31-0414", withoutGreer, "7 ayes. 7 ayes.")}`), roster, agenda);
    expect(greer(reading, 1)).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(greer(reading, 2)).toMatchObject({ vote: "aye", settledBy: "count" });
  });

  it("refuses: a roll call with no count announced", () => {
    const reading = readMeeting(say(`${opening} ${first} ${vote("31-0413", withoutGreer, "")} ${vote("31-0414", withoutGreer, "6 ayes. 6 ayes.")}`), roster, agenda);
    expect(greer(reading, 1)).toMatchObject({ vote: null });
    expect(greer(reading, 2)).toMatchObject({ vote: null });
  });
});
