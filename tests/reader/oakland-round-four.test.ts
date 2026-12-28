// The rules of the fourth round on Oakland's meetings, on made-up words.
//
// Three more meetings of late 2025 were opened (eval/README.md, 2026-12-28). What they showed about a
// roll call that is tied to its lines and then refused whole is in never-refused-whole.test.ts, and
// what they showed about a vote that puts an item off is in put-off.test.ts. Everything else is here:
// how a clerk who writes her roll call with commas is read, what a member says of her own vote, where
// a noted vote puts an item, and what a motion is when it is not the item's passage.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Reading } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";
import { allAye, everyone, roster, say } from "./made-up";

const subjects = ["street sweepers", "library roof", "Juniper alley", "park benches", "vehicle towing", "school crossing guards", "boat launch fees", "harbor dredging", "bus shelters", "storm drains", "tree planting", "animal shelter"];
/** A calendar of twelve items and one added late, then an item taken alone and two added late. */
const agenda: AgendaLine[] = [
  { id: "h4", order: 1, agendaNumber: "4", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  ...subjects.map((subject, at) => ({ id: `c${at + 1}`, order: at + 2, agendaNumber: `4.${at + 1}`, fileNumber: `41-03${String(at + 1).padStart(2, "0")}`, title: `A resolution on ${subject} for the coming year`, matterType: "Resolution" })),
  { id: "c13", order: 14, agendaNumber: "S4.13", fileNumber: "41-0313", title: "A resolution accepting a late grant for the marina", matterType: "Resolution" },
  { id: "h7", order: 15, agendaNumber: "7", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "trees", order: 16, agendaNumber: "7.1", fileNumber: "41-0360", title: "An ordinance adopting a tree protection plan", matterType: "Ordinance" },
  { id: "ferry", order: 17, agendaNumber: "S7.2", fileNumber: "41-0361", title: "A resolution approving an emergency ferry contract", matterType: "Resolution" },
  { id: "pumps", order: 18, agendaNumber: "S7.3", fileNumber: "41-0362", title: "A resolution approving an emergency contract for flood pumps", matterType: "Resolution" },
];
const calendar = [...subjects.map((_subject, at) => `41-03${String(at + 1).padStart(2, "0")}`), "41-0313"];
const without = (...files: string[]) => calendar.filter((file) => !files.includes(file));
const others = (...ids: string[]) => everyone.filter((id) => !ids.includes(id));

const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));
const on = (reading: Reading, file: string) => reading.decisions.find((decision) => filesOf(decision).includes(file));
const passes = "Motion passes with a vote of 6 ayes.";
/** The clerk reads the calendar out, as she does before its vote. */
const readOut = `Going to your consent calendar. ${subjects.map((subject, at) => `Item 4.${at + 1}, a resolution on ${subject} for the coming year.`).join(" ")} Item S4.13, a resolution accepting a late grant for the marina. Are there any speakers on the consent calendar? Seeing none.`;
const moved = "On the consent calendar, moved by Councilmember Abel, seconded by Councilmember Boone, to approve the consent calendar.";
/** The roll call as a clerk writes it who says the name and the answer herself: "Abel, aye. Boone, aye." */
const commas = "Abel, aye. Boone, aye. Castro, aye. Dunn, aye. Ellis, aye. Frost, aye.";
const takenUp = "Going to item 7.1, an ordinance adopting a tree protection plan. Are there any speakers on this item? Seeing none.";

describe("a roll call written with commas", () => {
  it("is read from its first name, and a name the spelling does not settle is a call like the one before it", () => {
    // "Abel, aye. Pfoon, aye. Castro, aye.": the second name is nobody's by its spelling. Written the
    // same way straight after a member's call, it is a call, and the calling order says whose. Before,
    // the roll call was taken to begin at Castro, and the first two members were blank.
    for (const start of [`${moved} On roll, council members:`, `${moved.replace(/\.$/, "")}, on roll, council members:`]) {
      const reading = read(`${readOut} ${start} ${commas.replace("Boone, aye.", "Pfoon, aye.")} The consent calendar passes with a vote of 6 ayes.`);
      expect(reading.unlinked, start).toEqual([]);
      expect(reading.rollCalls[0].calls.map((call) => call.memberId), start).toEqual(everyone);
      expect(reading.rollCalls[0].calls[1], start).toMatchObject({ memberId: "boone", calledAs: "Pfoon", answer: "aye" });
      expect(files(reading), start).toEqual([calendar]);
      expect(votersOf(reading.decisions[0], "aye"), start).toEqual(everyone);
      expect(reading.decisions[0].checks.matchesAnnouncement, start).toBe(true);
    }
  });

  it("reads a member's answer followed by her own vote on one item: “Dunn, aye, but no on 4.12.”", () => {
    const reading = read(`${readOut} ${moved} On roll, council members: ${commas.replace("Dunn, aye.", "Dunn, aye, but no on 4.12.")} The consent calendar passes with a vote of 6 ayes.`);
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([["41-0312"], without("41-0312")]);
    expect(votersOf(on(reading, "41-0312")!, "no")).toEqual(["dunn"]);
    expect(votersOf(on(reading, "41-0312")!, "aye")).toEqual(others("dunn"));
    expect(votersOf(on(reading, "41-0301")!, "aye")).toEqual(everyone);
    // Her words about "the rest" are not a vote on one item, and nothing is stated from them.
    const rest = read(`${readOut} ${moved} On roll, council members: ${commas.replace("Dunn, aye.", "Dunn, aye, but no on the rest of them.")} The consent calendar passes with a vote of 6 ayes.`);
    for (const decision of rest.decisions) expect(votersOf(decision, "no")).toEqual([]);
  });
});

describe("a vote noted on an item of the calendar", () => {
  const afterwards = (note: string) => read(`${readOut} ${moved} ${allAye} ${note} ${passes}`);

  it("is read when the name comes before the item: “the no vote for Dunn for item 4.12”", () => {
    for (const note of ["Noting the no vote for Dunn for item 4.12.", "Noting the no vote for Councilmember Dunn for item 4.12."]) {
      const reading = afterwards(note);
      expect(reading.unlinked, note).toEqual([]);
      expect(files(reading), note).toEqual([["41-0312"], without("41-0312")]);
      expect(votersOf(on(reading, "41-0312")!, "no"), note).toEqual(["dunn"]);
      expect(votersOf(on(reading, "41-0301")!, "aye"), note).toEqual(everyone);
    }
  });

  it("is read when the item is said with its letter, or with its dot left out", () => {
    for (const note of ["Noting the no vote for Dunn for item S4.13.", "Noting the no vote for Dunn for item S413.", "Noting Councilmember Dunn's no on item 413."]) {
      const reading = afterwards(note);
      expect(reading.unlinked, note).toEqual([]);
      expect(files(reading), note).toEqual([["41-0313"], without("41-0313")]);
      expect(votersOf(on(reading, "41-0313")!, "no"), note).toEqual(["dunn"]);
    }
    // A number that is no item of the roll call, with or without its dot, is given to nobody's item:
    // the member it names is blank on the roll call, and nobody else is.
    const reading = afterwards("Noting the no vote for Dunn for item 931.");
    expect(files(reading)).toEqual([calendar]);
    expect(votersOf(reading.decisions[0], null)).toEqual(["dunn"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(others("dunn"));
  });

  it("puts that item on the calendar, whatever somebody asked for earlier", () => {
    // A member asked for 4.12 to be heard separately and nothing came of it. The calendar's own roll
    // call notes a named member's vote on it: it was voted on with the calendar.
    const asked = "I would like to pull item 4.12 and move it to non-consent. Is there a second? Seeing none, the motion dies.";
    const said = `Going to your consent calendar. ${asked} Are there any speakers? Thank you. I am speaking on item 4.2, which I support. On item 4.7, the fees are too high. Thank you for your comments.`;
    const pulled = read(`${readOut.replace("Going to your consent calendar.", "The clerk will read the calendar.")} Going to item 7.1, an ordinance adopting a tree protection plan. There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 7.1. ${allAye} ${passes} ${said} ${moved} ${allAye} ${passes}`);
    expect(on(pulled, "41-0312")).toBeUndefined();
    const noted = read(`${readOut.replace("Going to your consent calendar.", "The clerk will read the calendar.")} Going to item 7.1, an ordinance adopting a tree protection plan. There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 7.1. ${allAye} ${passes} ${said} ${moved} ${allAye} Noting the no vote for Dunn for item 4.12. ${passes}`);
    expect(on(noted, "41-0312")).toMatchObject({ kind: "decision", motion: "passage", result: "passed" });
    expect(votersOf(on(noted, "41-0312")!, "no")).toEqual(["dunn"]);
  });
});

describe("what a consent motion says of an item", () => {
  it("does not take an item out because its title has the word “continued” in it", () => {
    // The calendar is read out, another item is voted on, the public speaks, and then the calendar is
    // voted on: the motion is on the section as the agenda prints it, less what the meeting said was
    // continued or pulled.
    const meeting = (calendarRead: string) => read(`${calendarRead} We will come back to the calendar after the next item. ${takenUp} There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 7.1. ${allAye} ${passes} Thank you. I am speaking on item 4.2, which I support. On item 4.7, the fees are too high. And item 4.9 is long overdue. Thank you for your comments. ${moved} ${allAye} ${passes}`);
    const justRead = readOut.replace(" Are there any speakers on the consent calendar? Seeing none.", "");
    // "Item 4.4, declaring a continued local emergency": the word is part of what the item is.
    const titled = meeting(justRead.replace("Item 4.4, a resolution on park benches for the coming year.", "Item 4.4, declaring a continued local emergency."));
    expect(filesOf(titled.decisions[1])).toEqual(calendar);
    // Said of the item with "be" or "was", it does take the item out.
    const asked = meeting(`${justRead} The administration asks that item 4.4 be continued to the next meeting.`);
    expect(filesOf(asked.decisions[1])).toEqual(without("41-0304"));
    expect(asked.rollCalls[1].problems.some((problem) => problem.startsWith("4.4 was said to be continued, withdrawn, removed or pulled"))).toBe(true);
  });

  it("reads an item of the calendar named without its dot, where it can only take that item out", () => {
    const reading = read(`${readOut} There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve the consent calendar, as well as item 412, which will be withdrawn and rescheduled to the next agenda. ${allAye} ${passes}`);
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([without("41-0312")]);
  });

  it("adopts as amended an item it names twice, once in words that were not read and once as amended", () => {
    const reading = read(`${readOut} On the consent calendar, moved by Councilmember Abel, seconded by Councilmember Boone, noting the amendment read in for item 4.7. 4.5. Oh yes, the removal of 4.5 and the amendments made to item 4.7. ${allAye} ${passes}`);
    expect(reading.unlinked).toEqual([]);
    expect(on(reading, "41-0307")?.items.length).toBeGreaterThan(5);
  });
});

describe("a roll call whose own words name an item without its dot", () => {
  it("is tied to that item when nothing else ties it, and is not the calendar's vote", () => {
    // Before the calendar has been read out: a vote about one item of it. Then the clerk reads the
    // calendar without that item, and the motion on it says the item was withdrawn.
    const withdrawn = "We have one change to the agenda. For item 412 to be withdrawn from the consent calendar, moved by Councilmember Abel, seconded by Councilmember Boone. On roll,";
    const rest = readOut.replace(" Item 4.12, a resolution on animal shelter for the coming year.", "");
    const reading = read(`${withdrawn} ${allAye} The motion passes with 6 ayes. ${rest} ${moved.replace(/\.$/, "")}, noting that item 412 was withdrawn from this agenda. ${allAye} ${passes}`);
    expect(reading.unlinked).toEqual([]);
    // The first roll call is a step on that one item, and its ayes are on nothing else.
    expect(reading.decisions.filter((decision) => decision.rollCall === 0).map((decision) => [decision.motion, decision.result, filesOf(decision)])).toEqual([["procedural", "passed", ["41-0312"]]]);
    // The calendar is decided by its own roll call, and the item taken from it is not on it.
    expect(reading.decisions.filter((decision) => decision.rollCall === 1).map((decision) => [decision.motion, filesOf(decision)])).toEqual([["passage", without("41-0312")]]);
    expect(reading.rollCalls[1].problems.some((problem) => problem.startsWith("The motion takes 4.12 out of the consent calendar"))).toBe(true);
  });
});

describe("what is said of a member in the roll call", () => {
  it("leaves a member called excused and then present to the count", () => {
    const calls = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro is excused.").replace("Councilmember Frost? Aye.", "Councilmember Castro is now present. Councilmember Frost? Aye.");
    const counted = read(`${takenUp} There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 7.1. ${calls} ${passes}`);
    expect(on(counted, "41-0360")?.votes.find((vote) => vote.memberId === "castro")).toMatchObject({ vote: "aye", settledBy: "count" });
    // With no count the two statements leave her blank: neither is taken.
    const uncounted = read(`${takenUp} There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 7.1. ${calls} Motion passes.`);
    expect(votersOf(on(uncounted, "41-0360")!, null)).toEqual(["castro"]);
    expect(votersOf(on(uncounted, "41-0360")!, "excused")).toEqual([]);
  });

  it("takes the reply when the clerk asks a member what the answer was", () => {
    const calls = allAye.replace("Councilmember Dunn? Aye.", "Councilmember Dunn? Present. Through the chair, is that an aye to approve the item? Aye.");
    const reading = read(`${takenUp} There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 7.1. ${calls} ${passes}`);
    expect(on(reading, "41-0360")?.votes.find((vote) => vote.memberId === "dunn")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(votersOf(on(reading, "41-0360")!, "aye")).toEqual(everyone);
  });

  it("leaves blank a member called excused whom the final count of the excused does not name", () => {
    const calls = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro is excused.").replace("Councilmember Ellis? Aye.", "Councilmember Ellis is also excused.");
    const reading = read(`${takenUp} There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 7.1. ${calls} Motion passes with a vote of 4 ayes, 1 excused, Castro.`);
    const decision = on(reading, "41-0360")!;
    expect(votersOf(decision, "excused")).toEqual(["castro"]);
    expect(votersOf(decision, null)).toEqual(["ellis"]);
    expect(decision.votes.find((vote) => vote.memberId === "ellis")?.blankReason).toMatch(/^Two things were said of this member in this roll call/);
    // When the count names both, both are excused.
    const both = read(`${takenUp} There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve item 7.1. ${calls} Motion passes with a vote of 4 ayes, 2 excused, Castro and Ellis.`);
    expect(votersOf(on(both, "41-0360")!, "excused")).toEqual(["castro", "ellis"]);
  });

  it("does not take a question for a member stating a vote", () => {
    const calls = allAye.replace("Councilmember Boone? Aye.", "Councilmember Boone? How are we saying aye on item 4.2 when we did not even see it? Aye.");
    const reading = read(`${readOut} ${moved} ${calls} ${passes}`);
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([calendar]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });
});

describe("a motion that is not the item's passage", () => {
  it("knows an urgency finding said without the word “finding”, and the one that follows it on the next late item", () => {
    const first = `Going to item S7.2, a resolution approving an emergency ferry contract. Moved by Councilmember Abel, seconded by Councilmember Boone, with the urgency stated. ${allAye}`;
    const second = `Urgency passes with a vote of six ayes going to item S7.3. Moved by Councilmember Abel, second by Councilmember Boone. ${allAye} Urgency passes with a vote of 6 ayes.`;
    const reading = read(`${first} ${second}`);
    expect(reading.decisions.map((decision) => [decision.rollCall, decision.motion, decision.result, filesOf(decision)])).toEqual([
      [0, "procedural", "passed", ["41-0361"]],
      [1, "procedural", "passed", ["41-0362"]],
    ]);
    // The first announcement ends at its count: "going to item S7.3" moves the meeting on.
    expect(reading.rollCalls[0].announcement?.text).toMatch(/six ayes\W*$/);
  });

  it("ties a motion to suspend a rule to no item, so that its failing is not the item failing", () => {
    const noes = allAye.replace(/Aye\./g, "No.");
    const debate = "Thank you. I want to thank staff for the work on this. We have heard from many neighbors, and I think the plan is a good one, though the fees may need another look next year. I agree with my colleague. It is late and we have been at this a long while.";
    const reading = read(`${takenUp} ${debate} On roll to suspend a portion of Rule 29 so we can further discuss this item. ${noes} That motion fails.`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("This is a motion about the meeting itself"))).toBe(true);
    // Said in the same breath as the item is named, it is tied to the item its words name, as a step
    // on the way: still not the item failing.
    const named = read(`${takenUp} On roll to suspend a portion of Rule 29 so we can further discuss this item. ${noes} That motion fails.`);
    expect(named.decisions.map((decision) => [decision.motion, decision.result])).toEqual([["procedural", "failed"]]);
  });

  it("reads “a roll call vote to remove this item” as a step on the item taken up before it", () => {
    const reading = read(`${takenUp} So we will do a roll call vote to remove this item. ${allAye} ${passes}`);
    expect(reading.decisions.map((decision) => [decision.motion, decision.result, filesOf(decision)])).toEqual([["procedural", "passed", ["41-0360"]]]);
    expect(reading.decisions[0].putOff).toBeUndefined();
  });
});
