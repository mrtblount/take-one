// What a roll call on the consent calendar is on, and three formulas a clerk uses around it.
//
// The calendar is a section of the agenda. A motion to approve it is on that whole section, less what
// the meeting took out of it, whichever of its items happened to be mentioned since the last roll
// call. The numbers a motion names are read by the clerk's formula for each: continued or removed
// (left out), as amended (stays), anything else (that one item is left out, and only that one).
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { outcomeWord, readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Reading } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";
import { allAye, everyone, roster, say } from "./made-up";

const subjects = ["street sweepers", "library roof", "Juniper alley", "park benches", "vehicle towing", "school crossing guards", "boat launch fees", "harbor dredging", "bus shelters", "storm drains", "tree planting", "animal shelter"];
/** A calendar of twelve items and one added late, then two items taken one at a time, one of them added late. */
const agenda: AgendaLine[] = [
  { id: "h4", order: 1, agendaNumber: "4", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  ...subjects.map((subject, at) => ({ id: `c${at + 1}`, order: at + 2, agendaNumber: `4.${at + 1}`, fileNumber: `41-03${String(at + 1).padStart(2, "0")}`, title: `A resolution on ${subject} for the coming year`, matterType: "Resolution" })),
  { id: "c13", order: 14, agendaNumber: "S4.13", fileNumber: "41-0313", title: "A resolution accepting a late grant for the marina", matterType: "Resolution" },
  { id: "h7", order: 15, agendaNumber: "7", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "trees", order: 16, agendaNumber: "7.1", fileNumber: "41-0360", title: "An ordinance adopting a tree protection plan", matterType: "Ordinance" },
  { id: "ferry", order: 17, agendaNumber: "S7.2", fileNumber: "41-0361", title: "A resolution approving an emergency ferry contract", matterType: "Resolution" },
];
const calendar = [...subjects.map((_subject, at) => `41-03${String(at + 1).padStart(2, "0")}`), "41-0313"];
const without = (...files: string[]) => calendar.filter((file) => !files.includes(file));

const motionBy = "There was a motion by Councilmember Abel, seconded by Councilmember Boone,";
const passes = "Motion passes with a vote of 6 ayes.";
const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));
/**
 * The clerk reads the calendar out, and another item is taken up and voted on. By the time the
 * calendar is voted on, the meeting has named its items, though not since the last roll call.
 */
const readOut = `Going to your consent calendar. ${subjects.map((subject, at) => `Item 4.${at + 1}, a resolution on ${subject} for the coming year.`).join(" ")} Item 4.13, a resolution accepting a late grant for the marina. We will come back to the calendar after the next item. Going to item 7.1, adopt an ordinance adopting a tree protection plan. ${motionBy} to approve item 7.1. ${allAye} ${passes}`;
/** Read `text` as what follows that, and leave that first roll call out of what is looked at. */
const later = (text: string): Reading => {
  const reading = read(`${readOut} ${text}`);
  return {
    rollCalls: reading.rollCalls.slice(1).map((rollCall) => ({ ...rollCall, index: rollCall.index - 1 })),
    decisions: reading.decisions.filter((decision) => decision.rollCall !== 0).map((decision) => ({ ...decision, rollCall: decision.rollCall - 1 })),
    unlinked: reading.unlinked.filter((rollCall) => rollCall !== 0).map((rollCall) => rollCall - 1),
  };
};
/** Talk in which three of the calendar's items are named, the way members of the public name them. */
const publicComment = "Thank you. I am speaking on item 4.2, which I support. On item 4.7, the fees are too high. And item 4.9 is long overdue. Thank you for your comments.";

describe("a motion to approve the consent calendar", () => {
  it("is on the whole section of the agenda, not on the items that were mentioned before it", () => {
    const reading = later(`${publicComment} ${motionBy} to approve the consent calendar. ${allAye} ${passes}`);
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([calendar]);
    expect(reading.decisions[0]).toMatchObject({ kind: "together", motion: "passage", result: "passed", announcedAyes: 6 });
    expect(new Set(reading.decisions[0].items.map((item) => item.how))).toEqual(new Set(["section"]));
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });

  it("is still on the items the clerk read out, when the clerk read the calendar out just before it", () => {
    // Twelve of the thirteen are read; 4.5 is not, and one that is read has been dispensed with.
    const reading = `Going to your consent calendar. ${subjects.map((subject, at) => (at === 4 ? "" : at === 7 ? "Item 4.8 has already been dispensed with." : `Item 4.${at + 1}, a resolution on ${subject} for the coming year.`)).join(" ")} Item 4.13, a resolution accepting a late grant for the marina.`;
    const out = read(`${reading} ${motionBy} to approve the consent calendar. ${allAye} ${passes}`);
    expect(files(out)).toEqual([without("41-0305", "41-0308")]);
  });

  it("leaves out an item that was voted on by itself, and an item said to be continued or pulled", () => {
    const earlier = `Item 4.3, a resolution on Juniper alley for the coming year. ${motionBy} to approve item 4.3. ${allAye} ${passes}`;
    const asked = "The administration is requesting that item 4.9, the resolution on bus shelters, be continued until the next meeting. And I would like to pull item 4.11.";
    const reading = later(`${earlier} ${asked} ${publicComment} ${motionBy} to approve the consent calendar. ${allAye} ${passes}`);
    expect(files(reading)).toEqual([["41-0303"], without("41-0303", "41-0309", "41-0311")]);
    expect(reading.rollCalls[1].problems.some((problem) => problem.startsWith("4.9 was said to be continued, withdrawn, removed or pulled"))).toBe(true);
  });

  it("is known by its place on the agenda when that is what is announced", () => {
    // The speech model lost "calendar". "Item 4" is the calendar's own number on the agenda.
    const reading = later(`${publicComment} ${motionBy} to approve the councilor as amended. An urgency finding was stated on the record. ${allAye} Item 4 was approved as amended with 6 ayes.`);
    expect(files(reading)).toEqual([calendar]);
    expect(reading.decisions[0]).toMatchObject({ motion: "passage", result: "passed" });
    // An urgency finding announced for an item is not the calendar passing, and neither is another item.
    for (const announced of ["The urgency finding for item 4 was approved with 6 ayes.", "Item 4.2 was approved with 6 ayes."]) {
      const other = later(`${publicComment} ${motionBy} to approve the councilor as amended. ${allAye} ${announced}`);
      expect(files(other).some((list) => list.length > 3), announced).toBe(false);
    }
  });
});

describe("the item numbers a consent motion names", () => {
  const vote = (motion: string) => later(`${publicComment} ${motionBy} ${motion} ${allAye} ${passes}`);

  it("take an item out when it is removed, withdrawn or moved off the calendar, and state nothing about it", () => {
    const motions = [
      "to approve the consent calendar, noting that item 4.5— 4.3 was removed from the consent calendar and moved to non-consent.",
      "to approve the consent calendar, with item 4.3 withdrawn.",
      // Said of the item afterwards, these words report that it is out. They do not say this motion continues it.
      "to approve the consent calendar, noting that item 4.3 was continued to the next council meeting.",
      "to approve the consent calendar, as well as item 4.3, which will be withdrawn and rescheduled to the next agenda.",
    ];
    for (const motion of motions) {
      const reading = vote(motion);
      expect(reading.unlinked, motion).toEqual([]);
      expect(files(reading), motion).toEqual([without("41-0303")]);
      expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The motion takes 4.3 out of the consent calendar")), motion).toBe(true);
    }
  });

  it("state an item the motion itself continues as continued by this vote, and never as passed", () => {
    const motions = ["to approve the consent calendar, which also includes continuing item 4.3 to the next council meeting.", "to approve the consent calendar, which also includes continuing item 4. 3 to the next council meeting."];
    for (const motion of motions) {
      const reading = vote(motion);
      expect(reading.unlinked, motion).toEqual([]);
      expect(files(reading), motion).toEqual([without("41-0303"), ["41-0303"]]);
      const [adopted, continued] = reading.decisions;
      expect(adopted, motion).toMatchObject({ motion: "passage", result: "passed" });
      expect(adopted.putOff, motion).toBeUndefined();
      // The same roll call and the same answers, as a step on the way for that item.
      expect(continued, motion).toMatchObject({ kind: "decision", motion: "procedural", putOff: "continued", result: "passed", rollCall: adopted.rollCall });
      expect(outcomeWord(continued), motion).toBe("continued");
      expect(votersOf(continued, "aye"), motion).toEqual(everyone);
      expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The motion puts 4.3 off to another day (“continuing”)")), motion).toBe(true);
    }
  });

  it("read the list after the verb: “continuing item 4.3, 4.4, and 4.5, and the amendment to item 4.9”", () => {
    const reading = vote("to approve the consent calendar, which includes continuing item 4.3, 4.4, and 4.5, and the amendment to item 4.9.");
    expect(files(reading)).toEqual([without("41-0303", "41-0304", "41-0305"), ["41-0303", "41-0304", "41-0305"]]);
    expect(reading.decisions[1]).toMatchObject({ kind: "together", motion: "procedural", putOff: "continued", result: "passed" });
    // Item 4.9 is adopted as amended, with the calendar.
    expect(files(reading)[0]).toContain("41-0309");
    // A number of that list that is said to be amended is not read as continued: the words do not say which.
    const amended = vote("to approve the consent calendar, which includes continuing item 4.3 and 4.4 as amended.");
    expect(amended.decisions.filter((decision) => decision.putOff).flatMap((decision) => decision.items.map((item) => item.fileNumber))).toEqual(["41-0303"]);
  });

  it("give a member who is blank on the calendar no vote on the continuance either", () => {
    // A vote is noted for Castro on something that was not read: nothing is stated for Castro from this roll call.
    const reading = vote("to approve the consent calendar, which also includes continuing item 4.3 to the next council meeting, noting Councilmember Castro's abstention.");
    const continued = reading.decisions.find((decision) => decision.putOff === "continued");
    expect(continued?.items.map((item) => item.fileNumber)).toEqual(["41-0303"]);
    expect(votersOf(continued!, null)).toEqual(["castro"]);
    expect(votersOf(continued!, "aye")).toEqual(everyone.filter((id) => id !== "castro"));
  });

  it("leave an item in when it is adopted as amended", () => {
    for (const motion of ["to approve the consent calendar, with item 4.6 as amended and as an emergency ordinance.", "to approve the consent calendar. Item 4.6 was being approved as amended, as well as items 4.10 through 4.12."]) {
      const reading = vote(motion);
      expect(files(reading), motion).toEqual([calendar]);
    }
  });

  it("read both in one motion", () => {
    const reading = vote("to approve the consent calendar, which also includes continuing item 4.3 to the next council meeting of June 2nd, and with item 4.6 as amended.");
    expect(files(reading)).toEqual([without("41-0303"), ["41-0303"]]);
    expect(reading.decisions[1]).toMatchObject({ motion: "procedural", putOff: "continued" });
  });

  it("leave out the one item when the words about it were not read, and decide the rest", () => {
    const reading = vote("to approve the consent calendar, and I will just say item 4.8 for the record.");
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([without("41-0308")]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The motion names 4.8 in words that were not read"))).toBe(true);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });

  it("say nothing of an item of another part of the agenda when the motion's own words adopt the calendar", () => {
    // "To approve the consent calendar" is the calendar's vote whatever else it names.
    const reading = vote("to approve the consent calendar and item 7.1.");
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([calendar]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The motion names 7.1, which is in another part of the agenda; nothing is stated about it"))).toBe(true);
  });

  it("still stop the whole roll call over an item of another part when nothing in its words adopts the calendar", () => {
    // It names the calendar and an item that is not on it: it may be a vote on that item.
    const reading = later(`${publicComment} ${motionBy} on item 7.1, which came off the consent calendar last month. ${allAye} ${passes}`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("which is not on the consent calendar: this may be a vote on that item and not on the calendar"))).toBe(true);
  });

  it("read a run of items said the wrong way round as the items between its two ends", () => {
    const amended = vote("to approve the consent calendar, with items 4.12 through 4.2 as amended.");
    expect(files(amended)).toEqual([calendar]);
    // Taken out, the same run leaves the items outside it.
    const continued = vote("to approve the consent calendar, which also includes continuing items 4.12 through 4.2 to the next council meeting.");
    expect(files(continued)).toEqual([without(...calendar.slice(1, 12)), calendar.slice(1, 12)]);
    expect(continued.decisions[1]).toMatchObject({ kind: "together", motion: "procedural", putOff: "continued" });
  });
});

describe("three formulas around a roll call", () => {
  const takenUp = "Going to item 7.1, adopt an ordinance adopting a tree protection plan. I have no speakers on this item.";

  it("an announcement ends with its count and result, and does not run on into the next item", () => {
    const next = "Going to your next item, which is item S7.2, adopt a resolution approving an emergency ferry contract as approved by the harbor commission.";
    const reading = read(`${takenUp} ${motionBy} to approve the staff recommendation. ${allAye} ${passes} ${next} We have two speakers.`);
    expect(reading.rollCalls[0].announcement?.text).toBe(passes);
    expect(files(reading)).toEqual([["41-0360"]]);
    // The clerk's count and then the chair's result are still one announcement.
    const two = read(`${takenUp} ${motionBy} to approve the staff recommendation. ${allAye} 6 ayes. The ordinance has been adopted.`);
    expect(two.decisions[0]).toMatchObject({ result: "passed", announcedAyes: 6 });
  });

  it("\"dispensed with item 7.1\" is said of 7.1, not of the item named before those words", () => {
    const moving = "Going to item S7.2, as we've already dispensed with item 7.1. Adopt a resolution approving an emergency ferry contract. I have no speakers.";
    const reading = read(`${moving} ${motionBy} to approve this item. ${allAye} ${passes}`);
    expect(files(reading)).toEqual([["41-0361"]]);
    // Said after a number, it is still said of that number.
    const calendarRead = `Going to your consent calendar. ${subjects.map((subject, at) => (at === 7 ? "Item 4.8 has already been dispensed with." : `Item 4.${at + 1}, a resolution on ${subject} for the coming year.`)).join(" ")}`;
    expect(files(read(`${calendarRead} ${motionBy} to approve the consent calendar. ${allAye} ${passes}`))).toEqual([without("41-0308", "41-0313")]);
  });

  it("an item added late is named with its letter", () => {
    const reading = read(`Thank you for that presentation. ${motionBy} to approve staff recommendations for item S7.2. ${allAye} ${passes}`);
    expect(files(reading)).toEqual([["41-0361"]]);
    // A lettered number that is not on the agenda names nothing.
    const nothing = read(`Thank you for that presentation. ${motionBy} to approve staff recommendations for item S9.9. ${allAye} ${passes}`);
    expect(nothing.decisions).toEqual([]);
  });

  it("an urgency finding is tied to an item added late that its own words name, and to nothing else", () => {
    // The chair says in what order items will be taken, and one of the three was added late.
    const listed = "Item 7.1 is first today. Item 4.2 is second. Item S7.2 is third.";
    const named = read(`${listed} ${motionBy} to approve the urgency finding. ${allAye} The urgency finding for item S7.2 was approved with 6 ayes.`);
    expect(files(named)).toEqual([["41-0361"]]);
    expect(named.decisions[0].motion).toBe("procedural");
    // Its own words name no item, and one item added late was listed before it with two others.
    const unnamed = read(`${listed} ${motionBy} to approve the urgency finding as stated. ${allAye} The urgency finding is approved with 6 ayes.`);
    expect(files(unnamed)).toEqual([["41-0361"]]);
    // Two items added late were read out before it, and its own words name neither: tied to nothing.
    const two = read(`Item 7.1 is first today. Item S4.13 is second. Item S7.2 is third. ${motionBy} to approve the urgency finding as stated. ${allAye} The urgency finding is approved with 6 ayes.`);
    expect(two.decisions).toEqual([]);
    expect(two.unlinked).toEqual([0]);
    // The item taken up before it, alone: the finding is on that item.
    const one = read(`Going to item S7.2, adopt a resolution approving an emergency ferry contract. This item needs an urgency finding. ${motionBy} to approve the urgency finding as stated on the record. ${allAye} The urgency finding is approved with 6 ayes.`);
    expect(files(one)).toEqual([["41-0361"]]);
    // Its own words name an item that was on the agenda from the start, and nothing added late was taken up before it.
    const early = read(`Item 7.1 is first today. Item 4.2 is second. ${motionBy} to approve the urgency finding. ${allAye} The urgency finding for item 7.1 was approved with 6 ayes.`);
    expect(early.decisions).toEqual([]);
  });
});

describe("a seated member the clerk never calls", () => {
  const takenUp = "Going to item 7.1, adopt an ordinance adopting a tree protection plan. I have no speakers on this item.";
  const fiveCalled = "Councilmember Abel? Aye. Councilmember Boone? Aye. Councilmember Castro is excused. Councilmember Dunn? Aye. Councilmember Ellis? Aye.";
  const frost = (reading: Reading) => reading.decisions[0].votes.find((vote) => vote.memberId === "frost");

  it("is excused when the clerk's count of excused members is one more than was heard", () => {
    // Castro is heard to be excused. The clerk counts two, and Frost is the only seated member not called.
    const reading = read(`${takenUp} ${motionBy} to approve the staff recommendation. ${fiveCalled} Motion passes with 4 ayes and 2 excused.`);
    expect(frost(reading)).toMatchObject({ vote: "excused", settledBy: "count" });
    expect(votersOf(reading.decisions[0], "excused")).toEqual(["castro", "frost"]);
  });

  it("is left blank when the count does not account for them", () => {
    for (const announced of ["Motion passes with a vote of 4 ayes.", "Motion passes with 4 ayes and 1 excused.", "Motion passes with 4 ayes and 3 excused."]) {
      const reading = read(`${takenUp} ${motionBy} to approve the staff recommendation. ${fiveCalled} ${announced}`);
      expect(frost(reading)?.vote, announced).toBeNull();
      expect(frost(reading)?.blankReason, announced).toContain("was not heard in any roll call of this meeting");
    }
  });
});
