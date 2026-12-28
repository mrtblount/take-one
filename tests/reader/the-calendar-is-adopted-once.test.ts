// Which roll call decides the consent calendar.
//
// In one council meeting a roll call on withdrawing one item from the consent calendar was read as
// the vote on the calendar, because its words name the calendar. One member's "nay" on the withdrawal
// was printed on forty-four items she voted for. A roll call whose words name the calendar is its
// vote unless one of three things says otherwise: the motion's own words do something else with the
// calendar (take from it, add to it, move, continue or reorder it) or are about the meeting; the
// calendar has not been read out yet; or another roll call of the meeting is read as the same vote,
// and then a member's vote is stated only where the two agree.
//
// Requiring adopting words of every calendar vote ("to approve the consent calendar") was tried and
// taken out: on meetings nobody had studied it refused a real calendar. Those words still count for
// one thing: a motion that says them is the calendar's vote even when it also takes an item from it.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Reading } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";
import { allAye, everyone, roster, say } from "./made-up";

const subjects = ["street sweepers", "library roof", "Juniper alley", "park benches", "vehicle towing", "school crossing guards", "boat launch fees", "harbor dredging"];
/** A calendar of eight items, then one item taken by itself and one added late. */
const agenda: AgendaLine[] = [
  { id: "h3", order: 1, agendaNumber: "3", fileNumber: null, title: "MODIFICATIONS TO THE AGENDA", matterType: null },
  { id: "h4", order: 2, agendaNumber: "4", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  ...subjects.map((subject, at) => ({ id: `c${at + 1}`, order: at + 3, agendaNumber: `4.${at + 1}`, fileNumber: `41-03${String(at + 1).padStart(2, "0")}`, title: `A resolution on ${subject} for the coming year`, matterType: "Resolution" })),
  { id: "h7", order: 12, agendaNumber: "7", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "trees", order: 13, agendaNumber: "7.1", fileNumber: "41-0360", title: "An ordinance adopting a tree protection plan", matterType: "Ordinance" },
  { id: "ferry", order: 14, agendaNumber: "S7.2", fileNumber: "41-0361", title: "A resolution approving an emergency ferry contract", matterType: "Resolution" },
];
const calendar = subjects.map((_subject, at) => `41-03${String(at + 1).padStart(2, "0")}`);
const without = (...files: string[]) => calendar.filter((file) => !files.includes(file));
const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));

const movedBy = "moved by Councilmember Abel, seconded by Councilmember Boone";
const motionBy = "There was a motion by Councilmember Abel, seconded by Councilmember Boone,";
const passes = "Motion passes with a vote of 6 ayes.";
/** What a member of the public says, long enough that the reading before it is not part of the words that introduce the roll call. */
const comment =
  "Good evening. I come to these meetings every month and I want to thank the staff who answer the phones. The crews have been out on our street all week and the neighbors have noticed. I would only ask that the council keep the hours at the branch library as they are, because the children use it after school. Thank you for your time tonight.";
/** The clerk reads the calendar out, and the public speaks on it. */
const readOut = `Moving to our consent calendar. ${subjects.map((subject, at) => `Item 4.${at + 1}, a resolution on ${subject} for the coming year.`).join(" ")} We have one speaker on the consent calendar. ${comment} That was our last speaker.`;
/** A roll call in which Castro votes no. */
const castroNo = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro? No.");
const fiveToOne = "The motion passes with 5 ayes, 1 no.";
/** The decisions that list more than one line of the calendar. */
const onTheCalendar = (reading: Reading) => reading.decisions.filter((decision) => filesOf(decision).filter((file) => calendar.includes(file)).length > 1);

describe("a motion that names the consent calendar and does something else", () => {
  // Each is put to a roll call with one member voting no, after the calendar was read out.
  const motions: [string, string][] = [
    ["to withdraw an item from it", `For item 4.5 to be withdrawn from the consent calendar, ${movedBy}. On roll,`],
    ["to remove an item from it", `${motionBy} to remove item 4.5 from the consent calendar.`],
    ["to move an item off it", `${motionBy} to move item 4.5 to the non-consent calendar.`],
    ["to continue one of its items", `${motionBy} to continue item 4.5 on the consent calendar to the next meeting.`],
    ["to reorder the agenda around it", `${motionBy} to reorder the agenda and hear the consent calendar after the regular agenda.`],
    ["to add an item to it", `${motionBy} to add the ferry contract to the consent calendar.`],
    ["to suspend the rules for it", `${motionBy} to suspend the rules and take the consent calendar first.`],
    ["to hear the public on it", `${motionBy} to take public comment on the consent calendar now.`],
  ];

  for (const [what, motion] of motions) {
    it(`${what}: is not the vote on the calendar`, () => {
      const reading = read(`${readOut} ${motion} ${castroNo} ${fiveToOne}`);
      // Nothing is decided for the calendar, and Castro's no is printed on no item but the one named.
      expect(onTheCalendar(reading), motion).toEqual([]);
      for (const decision of reading.decisions) {
        expect(filesOf(decision).length, motion).toBeLessThanOrEqual(1);
        if (votersOf(decision, "no").length > 0) expect(filesOf(decision), motion).toEqual(["41-0305"]);
      }
    });
  }

  it("leaves the calendar to the roll call that adopts it", () => {
    const withdrawal = `For item 4.5 to be withdrawn from the consent calendar, ${movedBy}. On roll, ${castroNo} ${fiveToOne}`;
    const adoption = `${motionBy} to approve the consent calendar, noting that item 4.5 was withdrawn from this agenda. ${allAye} ${passes}`;
    const reading = read(`${readOut} ${withdrawal} Thank you. We will hear the speakers now. ${adoption}`);
    // The withdrawal is a vote about item 4.5, and a step on the way, not the item's adoption.
    expect(files(reading)).toEqual([["41-0305"], without("41-0305")]);
    expect(reading.decisions[0]).toMatchObject({ motion: "procedural", result: "passed" });
    expect(votersOf(reading.decisions[0], "no")).toEqual(["castro"]);
    expect(reading.decisions[1]).toMatchObject({ motion: "passage", result: "passed", announcedAyes: 6 });
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });
});

describe("a motion about the meeting itself", () => {
  it("is not a vote on the consent item that was named before it", () => {
    const waiting = "It's on the consent calendar. Item 4.3 is the resolution on Juniper alley for the coming year. We will come back to it.";
    const extend = "That was a motion by Councilmember Abel, seconded by Councilmember Boone, to, um, extend the meeting for an hour after 9:30. On roll.";
    const adoption = `${motionBy} to approve the consent calendar. ${allAye} ${passes}`;
    const reading = read(`${readOut} ${waiting} ${comment} ${extend} ${allAye} The approval to extend the meeting was approved by 6 ayes. ${comment} ${adoption}`);
    // The item stays in the calendar and is decided with it.
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("This is a motion about the meeting itself"))).toBe(true);
    expect(files(reading)).toEqual([calendar]);
  });

  it("is still tied to an item its own words name", () => {
    const reading = read(`${readOut} ${motionBy} to extend the meeting until item 7.1 is finished. ${allAye} ${passes}`);
    expect(files(reading)).toEqual([["41-0360"]]);
    expect(reading.decisions[0].motion).toBe("procedural");
  });
});

describe("a motion on the calendar that says nothing against it", () => {
  const adopted = (reading: Reading, how: string) => {
    expect(reading.unlinked, how).toEqual([]);
    expect(files(reading), how).toEqual([calendar]);
    expect(reading.decisions[0], how).toMatchObject({ motion: "passage", result: "passed" });
  };

  it("is the calendar's vote when its verb is to approve or adopt the calendar", () => {
    for (const motion of [`${motionBy} to approve the consent calendar.`, `${motionBy} to adopt the consent agenda as amended.`, `${motionBy} for approval of the consent calendar.`]) {
      adopted(read(`${readOut} ${motion} ${allAye} ${passes}`), motion);
    }
  });

  it("is the calendar's vote when the clerk only names the calendar as what the motion is on", () => {
    for (const motion of [`On the consent calendar, ${movedBy}.`, `On the consent calendar, we have a motion by Councilmember Abel, seconded by Councilmember Boone.`, `I had a motion by Councilmember Abel, seconded by Councilmember Boone on the consent calendar. With that on roll,`]) {
      adopted(read(`${readOut} ${motion} ${allAye} ${passes}`), motion);
    }
  });

  it("is the calendar's vote when the calendar is announced as passed by its place on the agenda", () => {
    adopted(read(`${readOut} ${motionBy} as it was read into the record. ${allAye} Item 4 was approved with 6 ayes.`), "Item 4 was approved");
  });

  it("is still the calendar's vote when it says it adopts the calendar and also takes an item from it", () => {
    // Its own verb adopts the calendar; the item it removes is left out, and the rest is decided.
    const moved = read(`${readOut} ${motionBy} to approve the consent calendar and to remove item 4.5 from the consent calendar. ${allAye} ${passes}`);
    expect(onTheCalendar(moved)).toHaveLength(1);
    expect(files(moved)[0]).toEqual(expect.arrayContaining(without("41-0305")));
    // The same when the calendar is announced as passed, whatever the motion said of one item.
    const announced = read(`${readOut} On the consent calendar, ${movedBy}, to pull item 4.5 from the consent calendar. ${allAye} Item 4 was approved with 6 ayes.`);
    expect(onTheCalendar(announced)).toHaveLength(1);
  });

  it("is not the calendar's vote when the clerk's words take something from it and nothing says the calendar is adopted", () => {
    const put = read(`${readOut} On the consent calendar, ${movedBy}, to pull item 4.5 from the consent calendar. ${castroNo} ${fiveToOne}`);
    expect(onTheCalendar(put)).toEqual([]);
    // A result announced of something taken from the calendar does not make it the calendar's vote either.
    const announced = read(`${readOut} ${motionBy} as stated. ${castroNo} The motion to pull item 4.5 from the consent calendar passes with 5 ayes, 1 no.`);
    expect(onTheCalendar(announced)).toEqual([]);
  });
});

describe("a second fence that does not lean on the motion's words", () => {
  it("a roll call before the calendar has been read out is not its vote, when its words only name the calendar", () => {
    // The agenda is being modified; one item of the calendar has been named, and that is all. The
    // roll call's words name the calendar in passing and adopt nothing.
    const early = `Moving to item 3, modifications to the agenda. I want to speak to item 4.5. We need a vote so that it can be heard with the entire consent calendar as is. So moved. Moved by Councilmember Abel, seconded by Councilmember Boone. ${castroNo} ${fiveToOne}`;
    const reading = read(early);
    expect(reading.decisions.filter((decision) => decision.items.length > 1)).toEqual([]);
    expect(reading.rollCalls[0].problems.some((problem) => /^The consent calendar has 8 lines, and [01] of them had been named in the meeting before this roll call/.test(problem))).toBe(true);
    // Words that adopt the calendar, after it was read out, are its vote.
    expect(files(read(`${readOut} ${motionBy} to approve the consent calendar. ${allAye} ${passes}`))).toEqual([calendar]);
  });

  // Until the Oakland round of 2026-12-28 the fence held against any words: "to approve the consent
  // calendar" before the reading was heard was refused too. One unseen meeting loses its calendar
  // nearly whole, and a calendar whose reading the speech model lost is one way that happens. This is
  // a guess, measured by itself: when the roll call's own words adopt the calendar, it is its vote.
  it("a roll call whose own words adopt the calendar is its vote, though its reading was not heard", () => {
    const unread = `Moving to item 3, modifications to the agenda. I want to speak to item 4.5. ${motionBy} to approve the consent calendar. ${castroNo} ${fiveToOne}`;
    const reading = read(unread);
    expect(files(reading)).toEqual([calendar]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["castro"]);
  });

  it("two roll calls that each read as the calendar's vote: a member's vote is stated only where they agree", () => {
    const first = `${motionBy} to approve the consent calendar. ${castroNo} ${fiveToOne}`;
    const second = `${motionBy} to approve the consent calendar. ${allAye} ${passes}`;
    const reading = read(`${readOut} ${first} Thank you. We will now hear from the public. ${second}`);
    // Nothing is refused whole. The calendar is stated from the first; the second finds it decided.
    expect(files(reading)).toEqual([calendar]);
    expect(reading.unlinked).toEqual([1]);
    const decision = reading.decisions[0];
    // Five members answered aye both times. Castro answered no, then aye: blank, with both roll calls named.
    expect(votersOf(decision, "aye")).toEqual(everyone.filter((id) => id !== "castro"));
    expect(votersOf(decision, "no")).toEqual([]);
    expect(votersOf(decision, null)).toEqual(["castro"]);
    expect(decision.votes.find((vote) => vote.memberId === "castro")?.blankReason).toMatch(/^Two roll calls of this meeting, at \d+:\d\d:\d\d and at \d+:\d\d:\d\d, were each read as the vote on the consent calendar, and they do not give this member the same vote \(“no” in this one, “aye” in the other\)/);
    expect(decision.tally).toMatchObject({ ayes: 5, noes: 0, blank: 1 });
    for (const rollCall of reading.rollCalls) expect(rollCall.problems.some((problem) => problem.includes("were each read as the vote on the consent calendar"))).toBe(true);
  });

  it("two roll calls that agree on every member state the calendar as it was voted", () => {
    const vote = `${motionBy} to approve the consent calendar. ${allAye} ${passes}`;
    const reading = read(`${readOut} ${vote} Thank you. We will now hear from the public. ${vote}`);
    expect(files(reading)).toEqual([calendar]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });
});
