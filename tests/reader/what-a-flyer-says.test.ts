// What a decision says became of an item, when the motion that carried did not adopt it.
//
// Nine rows of the clerks' records in the studied meetings were stated as passed where the record says
// the item was continued, withdrawn or not adopted at that vote. The row was found, the motion did
// carry and every vote agreed, so no figure showed it; the scorer now counts them (score.test.ts).
// These are the rules that take the nine away:
//
//   a roll call that is started over takes the motion stated before the one it starts over;
//   a motion to reject or deny turns the item down when the item is what it rejects;
//   a motion that names the option it adopts says nothing of the item's other options;
//   a motion to withdraw the item, and "Item 5.1 was withdrawn", are a step and its result;
//   "Council Resolution 0562 has been postponed" says what the roll call before it was on.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { outcomeWord, readMeeting, saysPassed, toExport } from "../../convex/reader/index";
import type { AgendaLine, Decision, Reading } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";
import { allAye, everyone, roster, say } from "./made-up";

const panel = "The Nominating Panel’s Slate Of Two Commissioners, Pat Quill And Sam Rowe, To Serve On The Harbor Commission";
const agenda: AgendaLine[] = [
  { id: "h5", order: 1, agendaNumber: "5", fileNumber: null, title: "ACTION ON OTHER ITEMS", matterType: null },
  // One resolution, which would accept a slate.
  { id: "harbor", order: 2, agendaNumber: "5.1", fileNumber: "41-0501", title: `Subject: Harbor Commission Nominations From: Office Of The City Administrator Recommendation: Adopt A Resolution Accepting ${panel}`, matterType: "Resolution" },
  // Two alternatives: accept the slate, or reject it.
  { id: "accept", order: 3, agendaNumber: "5.2", fileNumber: "41-0502", title: `Subject: Harbor Commission Nominations From: Office Of The City Administrator Recommendation: Adopt One Of The Following Pieces Of Legislation: 1) A Resolution Accepting ${panel}; Or`, matterType: "Resolution" },
  { id: "reject", order: 4, agendaNumber: null, fileNumber: "41-0503", title: `2) A Resolution Rejecting ${panel}`, matterType: "Resolution" },
  // One piece that goes with whichever of three alternatives is chosen; the first alternative carries no letter.
  { id: "certify", order: 5, agendaNumber: "5.3", fileNumber: "41-0504", title: "Subject: Ferry Fare Ballot Measure From: Office Of The City Clerk Recommendation: Adopt The Following Pieces Of Legislation: 1) A Resolution Accepting The Certification Of The Petition For A Ferry Fare Measure; And", matterType: "Resolution" },
  { id: "enact", order: 6, agendaNumber: null, fileNumber: "41-0505", title: "Subject: Ferry Fare Ballot Measure From: Office Of The City Clerk Recommendation: Adopt An Ordinance Adopting The Ferry Fare Measure Without Alteration", matterType: "Ordinance" },
  { id: "voters", order: 7, agendaNumber: null, fileNumber: "41-0506", title: "B) A Resolution Submitting The Ferry Fare Measure To The Voters At The Next General Election; Or", matterType: "Resolution" },
  { id: "report", order: 8, agendaNumber: null, fileNumber: "41-0507", title: "C) A Resolution Ordering A Report On The Effects Of The Ferry Fare Measure", matterType: "Resolution" },
  // Two appeals: one resolution denies its appeal, the other grants its appeal.
  { id: "pier9", order: 9, agendaNumber: "5.4", fileNumber: "41-0508", title: "Subject: Appeal Of The Pier 9 Permit From: Planning Department Recommendation: Adopt A Resolution Denying The Appeal And Upholding The Planning Commission’s Approval Of The Pier 9 Permit", matterType: "Resolution" },
  { id: "pier12", order: 10, agendaNumber: "5.5", fileNumber: "41-0509", title: "Subject: Appeal Of The Pier 12 Permit From: Planning Department Recommendation: Adopt A Resolution Granting The Appeal Of The Pier 12 Permit", matterType: "Resolution" },
  // A title that says nothing of a slate or an appeal.
  { id: "trees", order: 11, agendaNumber: "5.6", fileNumber: "41-0510", title: "An ordinance adopting a tree protection plan", matterType: "Ordinance" },
  // Two pieces that go together, with no alternative between them.
  { id: "pay", order: 12, agendaNumber: "5.7", fileNumber: "41-0511", title: "Subject: Agreement With The Firefighters From: Human Resources Recommendation: Adopt The Following Pieces Of Legislation: 1) A Resolution Approving The Agreement With The Firefighters; And", matterType: "Resolution" },
  { id: "scale", order: 13, agendaNumber: null, fileNumber: "41-0512", title: "2) An Ordinance Amending The Salary Schedule For Firefighters", matterType: "Ordinance" },
];

const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
const takeUp = (number: string, what: string) => `We are now on item ${number}, ${what}. Are there any speakers on this item? Seeing none.`;
const movedBy = "There was a motion by Councilmember Abel, seconded by Councilmember Boone,";
const passes = "Motion passes with a vote of 6 ayes.";
const oneNo = allAye.replace("Councilmember Frost? Aye.", "Councilmember Frost? No.");
const on = (reading: Reading, file: string): Decision | undefined => reading.decisions.find((decision) => filesOf(decision).includes(file));
const stated = (reading: Reading) => reading.decisions.map((decision) => [filesOf(decision), decision.motion, outcomeWord(decision)]);
const noted = (reading: Reading, start: string) => reading.rollCalls.some((rollCall) => rollCall.problems.some((problem) => problem.startsWith(start)));

describe("a roll call that is started over", () => {
  const motion = "So, Madam Clerk, there is a motion by Councilmember Abel, seconded by Councilmember Boone, to continue this item to the next council meeting, which will be June 16th.";
  // The roll call begins, a member breaks in, and it is some time before the vote is taken again.
  const brokenOff =
    "Councilmember Abel? Aye. Councilmember Boone? Aye. Councilmember Castro? I had a question. We are in the vote, so the time for questions has passed. " +
    "You have to get your questions in beforehand. I know, but let me tell you why I am asking. It is only moving it to the next meeting, and then we can make some small revisions, correct? " +
    "That is correct. Any member can work with our office if they want to bring their own revisions, and we have some time frames for that. There is a limit to how many of us can work on it together, " +
    "because of the open meetings law. Anything you want to change is due to my office on Thursday the eleventh by four in the afternoon. Thank you for explaining that. Are you complete? I am. " +
    "All right, and before we go on, because I know you are waiting to hear it, the same goes for every other office on this floor.";
  const again = "Going to the vote.";

  it("takes the motion stated before the one it starts over, when its own words state none", () => {
    const reading = read(`${takeUp("5.6", "an ordinance adopting a tree protection plan")} ${motion} ${brokenOff} So we will start the vote over. ${again} ${oneNo} Motion passes with a vote of 5 ayes, 1 no.`);
    expect(reading.unlinked).toEqual([]);
    const decision = on(reading, "41-0510")!;
    // It was stated as the ordinance passing 5 to 1. It was continued 5 to 1.
    expect(decision).toMatchObject({ motion: "procedural", putOff: "continued", result: "passed", announcedAyes: 5, announcedNoes: 1 });
    expect(outcomeWord(decision)).toBe("continued");
    expect(saysPassed(decision)).toBe(false);
    expect(votersOf(decision, "no")).toEqual(["frost"]);
    // The roll call keeps the words that led into the one it starts over, and the decision gives them as its motion.
    const rollCall = reading.rollCalls[decision.rollCall];
    expect(rollCall.leadText.endsWith(again)).toBe(true);
    expect(rollCall.leadText).not.toContain("continue");
    expect(rollCall.startedOver?.leadText).toBe(motion);
    expect(decision.motionText).toBe(`${motion} … ${rollCall.leadText}`);
  });

  it("reads the word broken off inside that motion: “to continue this meet— this item”", () => {
    const stumbled = motion.replace("to continue this item", "to continue this meet— this item");
    const reading = read(`${takeUp("5.6", "an ordinance adopting a tree protection plan")} ${stumbled} ${brokenOff} Let's start the vote over. ${again} ${allAye} ${passes}`);
    expect(on(reading, "41-0510")).toMatchObject({ motion: "procedural", putOff: "continued", result: "passed" });
    // The same stumble in a motion stated straight before its roll call.
    const plain = read(`${takeUp("5.6", "an ordinance adopting a tree protection plan")} ${stumbled} ${allAye} ${passes}`);
    expect(on(plain, "41-0510")).toMatchObject({ motion: "procedural", putOff: "continued" });
  });

  it("is left as it is when nothing says the vote is taken again, or when its own words state a motion", () => {
    // A member answers out of turn before the roll is called; nobody says it is started over.
    const unsaid = read(`${takeUp("5.6", "an ordinance adopting a tree protection plan")} ${motion} ${brokenOff} Thank you for that. ${again} ${allAye} ${passes}`);
    expect(unsaid.rollCalls.every((rollCall) => rollCall.startedOver === undefined)).toBe(true);
    // The roll call that counts states its own motion: those words are the motion.
    const restated = read(`${takeUp("5.6", "an ordinance adopting a tree protection plan")} ${motion} ${brokenOff} So we will start the vote over. ${movedBy} to adopt the ordinance. ${allAye} ${passes}`);
    expect(on(restated, "41-0510")).toMatchObject({ motion: "passage", result: "passed" });
    expect(on(restated, "41-0510")?.putOff).toBeUndefined();
  });
});

describe("a motion to reject or deny", () => {
  it("turns the item down when the item would accept what it rejects, and the ayes are ayes for that", () => {
    const reading = read(`${takeUp("5.1", "the harbor commission nominations")} Again, on item 5.1, moved by Councilmember Abel, seconded by Councilmember Boone, to reject the slate. ${oneNo} Motion passes with a vote of 5 ayes, 1 no.`);
    expect(reading.unlinked).toEqual([]);
    const decision = on(reading, "41-0501")!;
    // It was stated as the resolution passing 5 to 1.
    expect(decision).toMatchObject({ kind: "decision", motion: "passage", turnedDown: "rejected", result: "passed", announcedAyes: 5 });
    expect(outcomeWord(decision)).toBe("rejected");
    expect(saysPassed(decision)).toBe(false);
    expect(votersOf(decision, "aye")).toEqual(everyone.filter((id) => id !== "frost"));
    expect(votersOf(decision, "no")).toEqual(["frost"]);
    // The word goes out with the decision, for the pairing with the clerk's record.
    expect(toExport("made-up", reading).decisions[0]).toMatchObject({ motion: "passage", turnedDown: "rejected", result: "passed", fileNumbers: ["41-0501"] });
  });

  it("is the item's passage when the item itself rejects or denies that thing", () => {
    // The resolution denies the appeal, and the motion is to deny the appeal: the resolution is adopted.
    const reading = read(`${takeUp("5.4", "the appeal of the Pier 9 permit")} ${movedBy} to deny the appeal. ${allAye} ${passes}`);
    expect(stated(reading)).toEqual([[["41-0508"], "passage", "passed"]]);
    expect(on(reading, "41-0508")?.turnedDown).toBeUndefined();
    // The other resolution would grant its appeal: a motion to deny the appeal turns it down.
    const granted = read(`${takeUp("5.5", "the appeal of the Pier 12 permit")} ${movedBy} to deny the appeal. ${allAye} ${passes}`);
    expect(on(granted, "41-0509")).toMatchObject({ motion: "passage", turnedDown: "denied", result: "passed" });
    expect(outcomeWord(on(granted, "41-0509")!)).toBe("denied");
  });

  it("decides each piece by its own title when the item has one that accepts and one that rejects", () => {
    const reading = read(`${takeUp("5.2", "the harbor commission nominations")} So with that, I'll make a motion to reject the slate. Second. ${oneNo} Motion passes with a vote of 5 ayes, 1 no.`);
    expect(stated(reading)).toEqual([
      [["41-0503"], "passage", "passed"],
      [["41-0502"], "passage", "rejected"],
    ]);
    // Both from the one roll call, with the same votes: ayes for rejecting the slate.
    for (const decision of reading.decisions) expect(votersOf(decision, "no")).toEqual(["frost"]);
  });

  it("turns the item down when the motion names the item itself", () => {
    for (const motion of ["to reject this item.", "to deny the resolution.", "to reject item 5.6."]) {
      const reading = read(`${takeUp("5.6", "an ordinance adopting a tree protection plan")} ${movedBy} ${motion} ${allAye} ${passes}`);
      expect(on(reading, "41-0510"), motion).toMatchObject({ motion: "passage", turnedDown: motion.includes("deny") ? "denied" : "rejected" });
    }
  });

  it("states the vote and nothing about what became of the item when the agenda does not say", () => {
    // The ordinance's title says nothing of a slate.
    const reading = read(`${takeUp("5.6", "an ordinance adopting a tree protection plan")} ${movedBy} to reject the slate. ${allAye} ${passes}`);
    const decision = on(reading, "41-0510")!;
    expect(decision).toMatchObject({ motion: "procedural", result: "passed" });
    expect(decision.turnedDown).toBeUndefined();
    expect(saysPassed(decision)).toBe(false);
    expect(votersOf(decision, "aye")).toEqual(everyone);
    expect(noted(reading, "The motion is to reject “the slate”, and the agenda does not say what that does to 41-0510")).toBe(true);
  });

  it("is not read from talk that states no motion, or when a later motion is the one voted on", () => {
    const talk = read(`${takeUp("5.1", "the harbor commission nominations")} I would hate to reject the slate after all this work. ${movedBy} to adopt the resolution. ${allAye} ${passes}`);
    expect(stated(talk)).toEqual([[["41-0501"], "passage", "passed"]]);
    const later = read(`${takeUp("5.1", "the harbor commission nominations")} I'll make a motion to reject the slate. Is there a second? Seeing none. ${movedBy} to adopt the resolution. ${allAye} ${passes}`);
    expect(stated(later)).toEqual([[["41-0501"], "passage", "passed"]]);
  });

  it("says “not rejected” when the motion lost, and takes “the slate is rejected” to say it carried", () => {
    const noes = allAye.replace(/Aye\./g, "No.").replace("Councilmember Abel? No.", "Councilmember Abel? Aye.");
    const lost = read(`${takeUp("5.1", "the harbor commission nominations")} ${movedBy} to reject the slate. ${noes} Motion fails with a vote of 1 aye, 5 noes.`);
    expect(on(lost, "41-0501")).toMatchObject({ turnedDown: "rejected", result: "failed" });
    expect(outcomeWord(on(lost, "41-0501")!)).toBe("not rejected");
    const said = read(`${takeUp("5.1", "the harbor commission nominations")} ${movedBy} to reject the slate. ${allAye} The slate is rejected with 6 ayes.`);
    expect(on(said, "41-0501")).toMatchObject({ turnedDown: "rejected", result: "passed" });
    expect(outcomeWord(on(said, "41-0501")!)).toBe("rejected");
  });
});

describe("a motion that names the option it adopts", () => {
  it("adopts that piece, and states nothing about the item's other options", () => {
    const reading = read(`${takeUp("5.2", "the harbor commission nominations")} ${movedBy} to approve item 5.2, Option Number 1. ${oneNo} Item 5.2, Option 1, was approved with 5 ayes, 1 no.`);
    // Both pieces were stated as passed together.
    expect(stated(reading)).toEqual([[["41-0502"], "passage", "passed"]]);
    expect(on(reading, "41-0503")).toBeUndefined();
    expect(noted(reading, "The motion adopts option 1 of this item (41-0502). Its other options (41-0503) are not adopted by this roll call")).toBe(true);
    // Said as the clerk may put it: "On the motion to adopt item two".
    const two = read(`${takeUp("5.2", "the harbor commission nominations")} On the motion to adopt item two, moved by Councilmember Abel, seconded by Councilmember Boone. ${allAye} ${passes}`);
    expect(stated(two)).toEqual([[["41-0503"], "passage", "passed"]]);
  });

  it("keeps the piece that goes with every option, and takes an unlettered piece before “B)” for the A", () => {
    const motion = "to adopt the resolution accepting the certification of the petition, and to adopt Option B, a resolution submitting the measure to the voters at the next general election.";
    const reading = read(`${takeUp("5.3", "the ferry fare ballot measure")} ${movedBy} ${motion} ${allAye} ${passes}`);
    // All four pieces were stated as passed together: the ordinance enacting the measure among them.
    expect(stated(reading)).toEqual([[["41-0504", "41-0506"], "passage", "passed"]]);
    expect(noted(reading, "The motion adopts option B of this item (41-0506). Its other options (41-0505, 41-0507) are not adopted by this roll call")).toBe(true);
    const first = read(`${takeUp("5.3", "the ferry fare ballot measure")} ${movedBy} ${motion.replace("Option B, a resolution submitting the measure to the voters at the next general election", "Option A, the ordinance")} ${allAye} ${passes}`);
    expect(stated(first)).toEqual([[["41-0504", "41-0505"], "passage", "passed"]]);
  });

  it("with a motion to reject, states the option it adopts and the one it turns down", () => {
    // "A motion to reject the slate … On the motion to adopt item two", and item two rejects the slate:
    // the two say the same thing, and the piece that would accept the slate is rejected.
    const reading = read(`${takeUp("5.2", "the harbor commission nominations")} So with that, I'll make a motion to reject the slate. Second. On the motion to adopt item two, moved by Councilmember Abel, seconded by Councilmember Boone. ${allAye} ${passes}`);
    expect(stated(reading)).toEqual([
      [["41-0503"], "passage", "passed"],
      [["41-0502"], "passage", "rejected"],
    ]);
    // When the two do not say the same thing, the motion as it was put names the option, and that is all that is stated.
    const other = read(`${takeUp("5.2", "the harbor commission nominations")} So with that, I'll make a motion to reject the slate. Second. On the motion to adopt item one, moved by Councilmember Abel, seconded by Councilmember Boone. ${allAye} ${passes}`);
    expect(stated(other)).toEqual([[["41-0502"], "passage", "passed"]]);
  });

  it("states none of the alternatives when the option it names is not on the agenda", () => {
    const reading = read(`${takeUp("5.2", "the harbor commission nominations")} ${movedBy} to approve item 5.2, Option Number 3. ${allAye} ${passes}`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
  });

  it("changes nothing where the pieces are not alternatives", () => {
    // "1) …; And 2) …": both are adopted, whatever number the motion says.
    const reading = read(`${takeUp("5.7", "the agreement with the firefighters")} ${movedBy} to approve item 5.7, option 2 of the staff report. ${allAye} ${passes}`);
    expect(stated(reading)).toEqual([[["41-0511", "41-0512"], "passage", "passed"]]);
  });
});

describe("a motion to withdraw the item", () => {
  it("is a step that takes the item off, and “was withdrawn” says that it carried", () => {
    const reading = read(`${takeUp("5.2", "the harbor commission nominations")} Okay, there was a motion by Councilmember Abel, seconded by Councilmember Boone, to remove, withdraw item 5.2. ${allAye} Item number 5.2 was withdrawn with 6 ayes.`);
    // It was stated as both pieces passing, by the count of the ayes: no result had been read.
    expect(reading.decisions.map((decision) => [filesOf(decision), decision.motion, decision.result, decision.resultWords])).toEqual([[["41-0502", "41-0503"], "procedural", "passed", "was withdrawn"]]);
    expect(saysPassed(reading.decisions[0])).toBe(false);
  });
});

describe("a result that says the item was postponed", () => {
  const depot: AgendaLine[] = [{ id: "depot", order: 1, agendaNumber: null, fileNumber: "31-0562", title: "A resolution approving a proposed lease of the old depot", matterType: "Resolution" }, { id: "yard", order: 2, agendaNumber: null, fileNumber: "31-0504", title: "A resolution approving a proposed agreement for the rail yard", matterType: "Resolution" }];
  const readDepot = (text: string) => readMeeting(say(text), roster, depot);
  const put = "Council Resolution 0562, a resolution approving a proposed lease of the old depot. I move to postpone Council Resolution 310562 to Monday, May 18th. It has been moved and seconded.";

  it("says what the roll call was on, whatever the words before it were heard as", () => {
    // "Roll call on a postponement of" was heard as "roll call on approval only of".
    const reading = readDepot(`${put} Madam Secretary, roll call on approval only of Council Resolution 0562. ${allAye} 6 ayes. 6 ayes. Council Resolution 0562 has been postponed to May 18th.`);
    expect(reading.decisions.map((decision) => [filesOf(decision), decision.motion, decision.putOff, decision.result, decision.resultWords])).toEqual([[["31-0562"], "procedural", "postponed", "passed", "has been postponed"]]);
    expect(outcomeWord(reading.decisions[0])).toBe("postponed");
  });

  it("is left alone when it is said of another item, which was postponed with no vote", () => {
    const reading = readDepot(`${put} Madam Secretary, roll call on approval only of Council Resolution 0562. ${allAye} 6 ayes. 6 ayes. Council Resolution 0504 has been postponed to May 18th.`);
    expect(reading.decisions.every((decision) => decision.putOff === undefined)).toBe(true);
  });
});
