// What a roll call on the consent calendar is on, and three formulas a clerk uses around it.
//
// The calendar is a section of the agenda. A motion to approve it is on that whole section, less what
// the meeting took out of it, whichever of its items happened to be mentioned since the last roll
// call. The numbers a motion names are read by the clerk's formula for each: continued or removed
// (left out), as amended (stays), anything else (that one item is left out, and only that one).
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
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
/** Talk in which three of the calendar's items are named, the way members of the public name them. */
const publicComment = "Thank you. I am speaking on item 4.2, which I support. On item 4.7, the fees are too high. And item 4.9 is long overdue. Thank you for your comments.";

describe("a motion to approve the consent calendar", () => {
  it("is on the whole section of the agenda, not on the items that were mentioned before it", () => {
    const reading = read(`${publicComment} ${motionBy} to approve the consent calendar. ${allAye} ${passes}`);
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
    const reading = read(`${earlier} ${asked} ${publicComment} ${motionBy} to approve the consent calendar. ${allAye} ${passes}`);
    expect(files(reading)).toEqual([["41-0303"], without("41-0303", "41-0309", "41-0311")]);
    expect(reading.rollCalls[1].problems.some((problem) => problem.startsWith("4.9 was said to be continued, withdrawn, removed or pulled"))).toBe(true);
  });

  it("is known by its place on the agenda when that is what is announced", () => {
    // The speech model lost "calendar". "Item 4" is the calendar's own number on the agenda.
    const reading = read(`${publicComment} ${motionBy} to approve the councilor as amended. An urgency finding was stated on the record. ${allAye} Item 4 was approved as amended with 6 ayes.`);
    expect(files(reading)).toEqual([calendar]);
    expect(reading.decisions[0]).toMatchObject({ motion: "passage", result: "passed" });
    // An urgency finding announced for an item is not the calendar passing, and neither is another item.
    for (const announced of ["The urgency finding for item 4 was approved with 6 ayes.", "Item 4.2 was approved with 6 ayes."]) {
      const other = read(`${publicComment} ${motionBy} to approve the councilor as amended. ${allAye} ${announced}`);
      expect(files(other).some((list) => list.length > 3), announced).toBe(false);
    }
  });
});

describe("the item numbers a consent motion names", () => {
  const vote = (motion: string) => read(`${publicComment} ${motionBy} ${motion} ${allAye} ${passes}`);

  it("take an item out when it is continued, removed or moved off the calendar", () => {
    const motions = [
      "to approve the consent calendar, which also includes continuing item 4.3 to the next council meeting.",
      "to approve the consent calendar, which also includes continuing item 4. 3 to the next council meeting.",
      "to approve the consent calendar, noting that item 4.5— 4.3 was removed from the consent calendar and moved to non-consent.",
      "to approve the consent calendar, with item 4.3 withdrawn.",
    ];
    for (const motion of motions) {
      const reading = vote(motion);
      expect(reading.unlinked, motion).toEqual([]);
      expect(files(reading), motion).toEqual([without("41-0303")]);
      expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The motion takes 4.3 out of the consent calendar")), motion).toBe(true);
    }
  });

  it("leave an item in when it is adopted as amended", () => {
    for (const motion of ["to approve the consent calendar, with item 4.6 as amended and as an emergency ordinance.", "to approve the consent calendar. Item 4.6 was being approved as amended, as well as items 4.10 through 4.12."]) {
      const reading = vote(motion);
      expect(files(reading), motion).toEqual([calendar]);
    }
  });

  it("read both in one motion", () => {
    const reading = vote("to approve the consent calendar, which also includes continuing item 4.3 to the next council meeting of June 2nd, and with item 4.6 as amended.");
    expect(files(reading)).toEqual([without("41-0303")]);
  });

  it("leave out the one item when the words about it were not read, and decide the rest", () => {
    const reading = vote("to approve the consent calendar, and I will just say item 4.8 for the record.");
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([without("41-0308")]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("The motion names 4.8 in words that were not read"))).toBe(true);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });

  it("still stop the whole roll call when the number is not on the consent calendar", () => {
    for (const motion of ["to approve the consent calendar and item 7.1.", "to approve the consent calendar, with items 4.12 through 4.2 as amended."]) {
      const reading = vote(motion);
      expect(reading.decisions, motion).toEqual([]);
      expect(reading.unlinked, motion).toEqual([0]);
    }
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

  it("an urgency finding is tied only to items the agenda marks as added late", () => {
    // The chair says in what order items will be taken. Only one of the three was added late.
    const listed = "Item 7.1 is first today. Item 4.2 is second. Item S7.2 is third.";
    const reading = read(`${listed} ${motionBy} to approve the urgency finding as stated. ${allAye} The urgency finding is approved with 6 ayes.`);
    expect(files(reading)).toEqual([["41-0361"]]);
    expect(reading.decisions[0].motion).toBe("procedural");
    // None of the items named is one added late: the finding is tied to nothing.
    const none = read(`Item 7.1 is first today. Item 4.2 is second. Item 4.3 is third. ${motionBy} to approve the urgency finding as stated. ${allAye} The urgency finding is approved with 6 ayes.`);
    expect(none.decisions).toEqual([]);
    expect(none.unlinked).toEqual([0]);
  });
});
