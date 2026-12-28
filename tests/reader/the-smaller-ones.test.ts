// Five smaller rules, each found in one meeting where a statement was false or a decision was missing:
//
//   an item named as the calendar is read out and said to be removed is not on the calendar;
//   a sentence that only says who made the motion is not the motion: the sentences before it are;
//   a roll call whose own words take an item up ("Going to 7.2, also moved by …") is on that item;
//   a number written without its dot names its item when the item's own title follows it;
//   a motion "to continue items 7.1 and 7.2 to the next meeting" continues them.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { outcomeWord, readMeeting, saysPassed } from "../../convex/reader/index";
import { putOffBy } from "../../convex/reader/link";
import type { AgendaLine, Decision, Reading } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";
import { allAye, everyone, passes, roster, say } from "./made-up";

const agenda: AgendaLine[] = [
  { id: "h4", order: 1, agendaNumber: "4", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  { id: "guards", order: 2, agendaNumber: "4.16", fileNumber: "41-0216", title: "A resolution awarding a contract for school crossing guards", matterType: "Resolution" },
  { id: "launch", order: 3, agendaNumber: "4.17", fileNumber: "41-0217", title: "A resolution setting fees for the municipal boat launch", matterType: "Resolution" },
  { id: "alley", order: 4, agendaNumber: "4.18", fileNumber: "41-0218", title: "An ordinance vacating the alley behind Juniper Street", matterType: "Ordinance" },
  { id: "benches", order: 5, agendaNumber: "4.19", fileNumber: "41-0219", title: "A resolution accepting a donation of park benches", matterType: "Resolution" },
  { id: "towing", order: 6, agendaNumber: "4.20", fileNumber: "41-0220", title: "A resolution renewing the contract for vehicle towing", matterType: "Resolution" },
  { id: "h7", order: 7, agendaNumber: "7", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "trees", order: 8, agendaNumber: "7.1", fileNumber: "41-0260", title: "An ordinance adopting a tree protection plan", matterType: "Ordinance" },
  { id: "shelters", order: 9, agendaNumber: "7.2", fileNumber: "41-0261", title: "Receive an informational report on the winter shelter program", matterType: "Informational Report" },
];

const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
const on = (reading: Reading, file: string): Decision | undefined => reading.decisions.find((decision) => filesOf(decision).includes(file));
const noted = (reading: Reading, start: string) => reading.rollCalls.some((rollCall) => rollCall.problems.some((problem) => problem.startsWith(start)));
const movedBy = "There was a motion by Councilmember Abel, seconded by Councilmember Boone,";
const takeUp = (number: string, what: string) => `We are now on item ${number}, ${what}. Are there any speakers on this item? Seeing none.`;

const titles = {
  "4.16": "a resolution awarding a contract for school crossing guards",
  "4.17": "a resolution setting fees for the municipal boat launch",
  "4.18": "an ordinance vacating the alley behind Juniper Street",
  "4.19": "a resolution accepting a donation of park benches",
  "4.20": "a resolution renewing the contract for vehicle towing",
};
const readOut = (numbers: (keyof typeof titles)[]) => numbers.map((number) => `Item ${number}, ${titles[number]}.`).join(" ");
const consentMotion = `${movedBy} to approve the consent calendar as read.`;

describe("an item read out with its title and then said to be removed", () => {
  const start = "We are now moving to item 4, the consent calendar.";
  const rest = (said: string, motion = consentMotion) => read(`${start} ${readOut(["4.16", "4.17", "4.18"])} ${said} ${readOut(["4.20"])} ${motion} ${allAye} ${passes}`);
  const without = [["41-0216", "41-0217", "41-0218", "41-0220"]];

  it("is not on the calendar, however much of its title stands between the number and the word", () => {
    // The word stands eleven words after the number. The item was read as on the calendar.
    const reading = rest("Item 4.19, a resolution accepting a donation of park benches, has been removed from this agenda.");
    expect(reading.decisions.map(filesOf)).toEqual(without);
    expect(noted(reading, "4.19 was said to be continued, withdrawn, removed or pulled as the consent calendar was read out")).toBe(true);
    expect(rest("Item 4.19, a resolution accepting a donation of park benches, will be continued to the next meeting.").decisions.map(filesOf)).toEqual(without);
  });

  it("nor when its number is written without its dot", () => {
    expect(rest("Item 419 has been removed from this agenda.").decisions.map(filesOf)).toEqual(without);
    expect(rest("So also 419, a resolution accepting a donation of park benches, has been pulled.").decisions.map(filesOf)).toEqual(without);
  });

  it("nor when the words are said of two numbers at once, and each is then named with its title", () => {
    // Only the first of two numbers joined by "and" is read as a heading, and the second, named again
    // with its title, was read as an item of the calendar.
    const both = "We are now moving to item 4, the consent calendar, noting that items 4.16 and 4.17 have been removed from this agenda.";
    const again =
      "If you signed up for these items, you will still be allowed to speak. So just noting that item 4.16, which is the resolution awarding a contract for school crossing guards, " +
      "and item 4.17, the resolution setting fees for the municipal boat launch for the coming two summer seasons, have been removed from this agenda and are going to the next meeting.";
    const reading = read(`${both} ${again} ${readOut(["4.18", "4.19", "4.20"])} ${consentMotion} ${allAye} ${passes}`);
    expect(reading.decisions.map(filesOf)).toEqual([["41-0218", "41-0219", "41-0220"]]);
    expect(noted(reading, "4.17 was said to be continued, withdrawn, removed or pulled as the consent calendar was read out")).toBe(true);
    // The same of three.
    const three = read(`${both.replace("items 4.16 and 4.17", "items 4.16, 4.17 and 4.18")} ${readOut(["4.19", "4.20"])} Item 4.18, an ordinance vacating the alley behind Juniper Street, and I say it again because people have asked. ${consentMotion} ${allAye} ${passes}`);
    expect(three.decisions.map(filesOf)).toEqual([["41-0219", "41-0220"]]);
  });

  it("is on the calendar when the words are said of the item before it and not of it", () => {
    // "Item 4.16 has been removed." Then 4.17 is read as any item is.
    const alone = read(`${start} Item 4.16 has been removed from this agenda. ${readOut(["4.17", "4.18", "4.19", "4.20"])} ${consentMotion} ${allAye} ${passes}`);
    expect(alone.decisions.map(filesOf)).toEqual([["41-0217", "41-0218", "41-0219", "41-0220"]]);
    const apart = read(`${start} Item 4.16 has been removed from this agenda, and then item 4.17, ${titles["4.17"]}. ${readOut(["4.18", "4.19", "4.20"])} ${consentMotion} ${allAye} ${passes}`);
    expect(apart.decisions.map(filesOf)).toEqual([["41-0217", "41-0218", "41-0219", "41-0220"]]);
  });

  it("is on the calendar when somebody asks for it to be taken off and nobody says it was", () => {
    const all = [["41-0216", "41-0217", "41-0218", "41-0219", "41-0220"]];
    // Read with its title, and a wish said of it.
    expect(rest("Item 4.19, a resolution accepting a donation of park benches, should be pulled for discussion, in my view.").decisions.map(filesOf)).toEqual(all);
    // A speaker, who reads no title.
    expect(rest(`${readOut(["4.19"])} We have one speaker. Good evening. We ask you to pull item 4.19 from consent, because 4.19 was continued once before and nothing has changed. Thank you for your comments.`).decisions.map(filesOf)).toEqual(all);
  });

  it("is on the calendar when it was continued from another meeting to this one", () => {
    const reading = rest("Item 4.19, a resolution accepting a donation of park benches, which was continued from the last meeting.");
    expect(reading.decisions.map(filesOf)).toEqual([["41-0216", "41-0217", "41-0218", "41-0219", "41-0220"]]);
  });

  it("is on the calendar when a named member's vote on it is noted in the roll call", () => {
    const reading = rest("Item 4.19, a resolution accepting a donation of park benches, has been removed from this agenda.", `${movedBy} to approve the consent calendar, noting a no on item 4.19 from Councilmember Dunn.`);
    const benches = on(reading, "41-0219");
    expect(benches).toBeDefined();
    expect(votersOf(benches!, "no")).toEqual(["dunn"]);
  });
});

describe("a sentence that only says who made the motion", () => {
  const whoMoved = "And I believe that was a motion by Councilmember Abel and Councilmember Boone.";

  it("is not the motion: the sentence before it is", () => {
    const reading = read(`${takeUp("7.1", "an ordinance adopting a tree protection plan")} On the motion to continue this item to the next council meeting, which I believe is June 16th. ${whoMoved} ${allAye} ${passes}`);
    const decision = on(reading, "41-0260")!;
    // With only the last sentence for its words, this was the ordinance passing 6 to 0.
    expect(decision).toMatchObject({ motion: "procedural", putOff: "continued", result: "passed" });
    expect(saysPassed(decision)).toBe(false);
    expect(reading.rollCalls[decision.rollCall].leadText).toContain("On the motion to continue this item");
  });

  it("is so however many words the names and offices take", () => {
    const long = "That was a motion by Council President Pro Tem Abel and Vice Mayor Boone.";
    const reading = read(`${takeUp("7.1", "an ordinance adopting a tree protection plan")} On the motion to continue this item to the next council meeting. ${long} ${allAye} ${passes}`);
    expect(on(reading, "41-0260")).toMatchObject({ motion: "procedural", putOff: "continued" });
  });

  it("is left as it is when it says what the motion is", () => {
    const reading = read(`${takeUp("7.1", "an ordinance adopting a tree protection plan")} Somebody asked whether we might continue this item to the next council meeting. That was a motion by Councilmember Abel to adopt the ordinance as it stands. ${allAye} ${passes}`);
    const decision = on(reading, "41-0260")!;
    expect(decision).toMatchObject({ motion: "passage", result: "passed" });
    expect(reading.rollCalls[decision.rollCall].leadText.startsWith("That was a motion by Councilmember Abel to adopt")).toBe(true);
  });
});

describe("a roll call whose own words take an item up", () => {
  const before = `${takeUp("7.1", "an ordinance adopting a tree protection plan")} On item 7.1, moved by Councilmember Abel, seconded by Councilmember Boone, to adopt the ordinance. ${allAye} ${passes}`;

  it("is on that item, though nothing marks the number as an item's", () => {
    const reading = read(`${before} Going to 7.2, also moved by Abel, seconded by Boone. ${allAye} ${passes}`);
    // It was tied to nothing.
    expect(reading.unlinked).toEqual([]);
    const decision = on(reading, "41-0261")!;
    expect(decision).toMatchObject({ kind: "decision", motion: "passage", result: "passed" });
    expect(votersOf(decision, "aye")).toEqual(everyone);
    // The item before it keeps its own vote.
    expect(on(reading, "41-0260")).toMatchObject({ motion: "passage", result: "passed" });
  });

  it("is tied to nothing when the words do not say the meeting is moving to the number", () => {
    // "On 7.2" is a number in talk: nobody says the meeting goes to it.
    const reading = read(`${before} I had a question on 7.2 earlier. Moved by Abel, seconded by Boone. ${allAye} ${passes}`);
    expect(on(reading, "41-0261")).toBeUndefined();
  });
});

describe("a number written without its dot, with its item's title after it", () => {
  const start = "We are now moving to item 4, the consent calendar.";
  const forgot = "Point of clarification, was 4.19 read into the consent calendar? Apologies to the chair, I do not believe it was.";

  it("names that item", () => {
    const reading = read(`${start} ${readOut(["4.16", "4.17", "4.18"])} ${forgot} So also 419, a resolution accepting a donation of park benches, as well as 420, resolution renewing the contract for vehicle towing. ${consentMotion} ${allAye} ${passes}`);
    // Neither was stated: no "item" stands before either number.
    expect(reading.decisions.map(filesOf)).toEqual([["41-0216", "41-0217", "41-0218", "41-0219", "41-0220"]]);
  });

  it("does not when something else follows the number", () => {
    const reading = read(`${start} ${readOut(["4.16", "4.17", "4.18"])} We received 419 letters about the alley, and 420 of the signatures were from one street. ${consentMotion} ${allAye} ${passes}`);
    expect(reading.decisions.map(filesOf)).toEqual([["41-0216", "41-0217", "41-0218"]]);
  });

  it("does not when the title that follows is another item's", () => {
    const reading = read(`${start} ${readOut(["4.16", "4.17", "4.18"])} So also 419, a resolution renewing the contract for vehicle towing. ${consentMotion} ${allAye} ${passes}`);
    expect(reading.decisions.map(filesOf)).toEqual([["41-0216", "41-0217", "41-0218"]]);
  });
});

describe("a motion that puts off the items it names by number", () => {
  it("continues them, and says so", () => {
    const reading = read(`So I will entertain a motion to continue 7.1 and 7.2. Second. On the motion to continue items 7.1 and 7.2 to your next meeting, moved by Councilmember Abel, seconded by Councilmember Boone. ${allAye} ${passes}`);
    expect(reading.unlinked).toEqual([]);
    expect(reading.decisions).toHaveLength(1);
    const decision = reading.decisions[0];
    // Both items, whichever was heard first: the chair names them before the clerk does.
    expect([...filesOf(decision)].sort()).toEqual(["41-0260", "41-0261"]);
    expect(decision).toMatchObject({ kind: "together", motion: "procedural", putOff: "continued", result: "passed" });
    expect(outcomeWord(decision)).toBe("continued");
    expect(saysPassed(decision)).toBe(false);
  });

  it("is read past a number said twice: “to continue item 7 7.1 and 7.2”", () => {
    expect(putOffBy("On the motion to continue item 7 7.1 and 7.2 to your next meeting, which I believe is July 7th.", "")).toBe("continued");
    expect(putOffBy("There was a motion to postpone item S7.41 to the first meeting in March.", "")).toBe("postponed");
    // With no "item" before them, numbers written as an agenda's are: "a motion to continue 7.1 and 7.2".
    expect(putOffBy("So I'll entertain a motion to continue 7.1 and 7.2, the harbor items.", "")).toBe("continued");
    expect(putOffBy("There was a motion to continue 30 days from now.", "")).toBeNull();
  });

  it("is a passage no longer when the motion is stated with who moved it first", () => {
    const reading = read(`${takeUp("7.1", "an ordinance adopting a tree protection plan")} ${movedBy} to continue item 7.1 to the next council meeting. ${allAye} ${passes}`);
    // "Moved by …, seconded by …, to continue item 7.1": it was stated as the ordinance passing.
    expect(on(reading, "41-0260")).toMatchObject({ motion: "procedural", putOff: "continued", result: "passed" });
  });

  it("says nothing of the kind when the motion names an item outside the verb's list", () => {
    // One item is continued and another approved: the roll call's items are not all put off.
    expect(putOffBy("On the motion to continue item 7.1 to the next meeting and to approve item 7.2 as amended.", "")).toBeNull();
    // A number that is not an item's at all, with a dot in it.
    expect(putOffBy("On the motion to continue item 7.1 to the next meeting, with the 1.5 million dollars held until then.", "")).toBeNull();
    // No number: "a motion to continue", with nothing it acts on.
    expect(putOffBy("There was a motion to continue.", "")).toBeNull();
  });
});
