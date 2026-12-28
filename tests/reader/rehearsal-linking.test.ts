// What the rehearsal of 2026-12-27 taught the reader about tying a roll call to its item, tested on
// made-up words. The council, its members and its agendas here are invented; the wording follows how
// the chairs and clerks of the rehearsal meetings speak. Each rule has a case it must still refuse.

import { describe, expect, it } from "vitest";
import { findRollCalls, readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Word } from "../../convex/reader/index";
import { filesOf } from "./helpers";

const roster: Member[] = ["Abbott", "Brennan", "Castillo", "Dunmore", "Ellison", "Fairbanks", "Greer"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

const calls = (answers: string[] = []) => ["Abbott", "Brennan", "Castillo", "Dunmore", "Ellison", "Fairbanks", "Greer"].map((name, index) => `${index === 0 ? "Council members " : ""}${name}? ${answers[index] ?? "Aye."}`).join(" ");

// A council that votes bills in a block and budget amendments one at a time.
const budgetAgenda: AgendaLine[] = [
  { id: "h1", order: 1, agendaNumber: null, fileNumber: null, title: "MAYOR'S PROPOSED 2032 BUDGET AND AMENDMENTS", matterType: null },
  { id: "budget", order: 2, agendaNumber: null, fileNumber: "31-0400", title: "Mayor’s Proposed 2032 Budget", matterType: "Resolution" },
  { id: "c1", order: 3, agendaNumber: null, fileNumber: "31-0931", title: "Castillo Amendment #1 to the Mayor’s Proposed 2032 Budget", matterType: "Amendment" },
  { id: "c2", order: 4, agendaNumber: null, fileNumber: "31-0932", title: "Castillo Amendment #2 to the Mayor’s Proposed 2032 Budget", matterType: "Amendment" },
  { id: "de1", order: 5, agendaNumber: null, fileNumber: "31-0933", title: "Dunmore and Ellison Amendment #1 to the Mayor’s Proposed 2032 Budget", matterType: "Amendment" },
  { id: "g5", order: 6, agendaNumber: null, fileNumber: "31-0940", title: "Greer Amendment #5 to the Mayor’s Proposed 2032 Budget", matterType: "Amendment" },
  { id: "h2", order: 7, agendaNumber: null, fileNumber: null, title: "RESOLUTIONS", matterType: null },
  { id: "r1", order: 8, agendaNumber: null, fileNumber: "31-0412", title: "A resolution approving a proposed agreement with Harbor Paving for street repairs", matterType: "Resolution" },
  { id: "r2", order: 9, agendaNumber: null, fileNumber: "31-0415", title: "A resolution approving the appointment of Dana Whitlock to the Library Board", matterType: "Resolution" },
  { id: "r3", order: 10, agendaNumber: null, fileNumber: "31-0418", title: "A resolution approving a proposed lease of the old depot to the Rail Museum", matterType: "Resolution" },
  { id: "r4", order: 11, agendaNumber: null, fileNumber: "31-0420", title: "A resolution approving a proposed contract with Tidewater Electric for signal upgrades", matterType: "Resolution" },
  { id: "b1", order: 12, agendaNumber: null, fileNumber: "31-0431", title: "A bill for an ordinance vacating the alley behind Mill Street", matterType: "Bill" },
  { id: "b2", order: 13, agendaNumber: null, fileNumber: "31-0433", title: "A bill for an ordinance amending the zoning map for the Foundry District", matterType: "Bill" },
];

const opening = "Good evening and welcome to this meeting of the council. We have a full agenda tonight and I thank everyone for their patience.";
// Long enough that what was said before it is not part of the words that introduce the roll call.
const debate =
  "Thank you, Madam President. I have heard from many neighbors about this over the past several weeks, at the farmers market and at the library and on the phone, and what they tell me is that the streets and the parks come first. I think this is a fair way to pay for what they asked of us, I thank my colleagues for the work they put into it, and I will be supporting it tonight. Thank you. Seeing no other members in the queue,";
const read = (text: string) => readMeeting(say(text), roster, budgetAgenda);

describe("a list of bill numbers read into a block motion", () => {
  // The list is read some way before the roll call, as it is when there are forty numbers in it.
  const reminder = "Thank you. Council members, remember that this is a block vote and you will need to vote aye. Otherwise this is your last chance to call something out for a separate vote, and I see nobody in the queue, so we will go ahead. Thank you, Council Member Greer, for reading all of that into the record for us tonight.";
  const motion = (list: string) => `${opening} I move that the resolutions be adopted and the bills on final consideration do pass in a block for the following items, ${list} ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes. The resolutions have been adopted and the bills do pass.`;

  it("runs on through a hesitation", () => {
    const reading = read(motion("um, all series 31: 0412, 0415, uh, 0418, 0420, 0431 and 0433."));
    expect(reading.decisions).toHaveLength(1);
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0415", "31-0418", "31-0420", "31-0431", "31-0433"]);
    expect(reading.decisions[0].items.every((item) => item.how === "block-list")).toBe(true);
  });

  it("still ends at words that are not a hesitation", () => {
    const reading = read(motion("all series 31: 0412, 0415, 0418, 0420, and then we will take 0431 separately."));
    expect(reading.decisions).toHaveLength(1);
    expect(filesOf(reading.decisions[0])).toEqual(["31-0412", "31-0415", "31-0418", "31-0420"]);
  });
});

describe("an item taken up by its number and voted on by its name", () => {
  const vote = (sponsor: string, number: string, tail = "has passed.") =>
    `${debate} Madam Secretary, roll call on Council Member ${sponsor} Amendment Number ${number} to the mayor's proposed 2032 budget. ${calls(["Aye.", "Aye.", "Aye.", "Nay.", "Aye.", "Nay.", "Aye."])} 5 ayes. 5 ayes. Council Member ${sponsor}, Amendment Number ${number} to the mayor's proposed 2032 budget ${tail}`;

  it("is tied through “Our next one is 31-0931”", () => {
    for (const takenUp of ["Our next one is 31-0931, Castillo Amendment Number 1.", "Okay, our first one, 31-0931, Castillo Amendment Number 1.", "Next one up is 31-0931, Castillo Amendment Number 1."]) {
      const reading = read(`${opening} ${takenUp} Council Member Castillo, your amendment. ${vote("Castillo", "1")}`);
      expect(reading.unlinked, takenUp).toEqual([]);
      expect(reading.decisions.map((decision) => filesOf(decision)), takenUp).toEqual([["31-0931"]]);
      expect(reading.decisions[0], takenUp).toMatchObject({ motion: "amendment", result: "passed", announcedAyes: 5 });
    }
  });

  it("is tied when the number opens a sentence and words of the line's own title follow", () => {
    const reading = read(`${opening} Uh, 31-0940, Greer Amendment Number 5. Council Member Greer, your amendment. ${vote("Greer", "5")}`);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["31-0940"]]);
  });

  it("is tied by a number said between the count and the result", () => {
    const text = `${opening} ${debate} Madam Secretary, roll call on Council Member Greer Amendment Number 5 to the mayor's proposed 2032 budget. ${calls()}`;
    for (const announced of ["7 ayes, 31-09-40. Council Member Greer, Amendment Number 5 to the mayor's proposed 2032 budget has passed.", "7 ayes. 7 ayes. 31-09-40. Council Member Greer, Amendment Number 5 to the mayor's proposed 2032 budget has passed."]) {
      const reading = read(`${text} ${announced}`);
      expect(reading.decisions.map((decision) => filesOf(decision)), announced).toEqual([["31-0940"]]);
      expect(reading.decisions[0], announced).toMatchObject({ result: "passed", announcedAyes: 7 });
    }
  });

  it("is not tied by a number that only follows the count, with no result after it", () => {
    const reading = read(`${opening} ${debate} Madam Secretary, roll call on Council Member Greer Amendment Number 5 to the mayor's proposed 2032 budget. ${calls()} 7 ayes, 31-09-40. Thank you all for staying late tonight.`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
  });

  it("is left untied when the roll call names another amendment number than the item taken up", () => {
    const reading = read(`${opening} Our next one is 31-0931, Castillo Amendment Number 1. Council Member Castillo, your amendment. ${vote("Castillo", "2")}`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("names amendment 2"))).toBe(true);
  });

  it("is left untied when the roll call names other sponsors than the item taken up", () => {
    const reading = read(`${opening} Our next one is 31-0931, Castillo Amendment Number 1. Council Member Castillo, your amendment. ${vote("Dunmore and Ellison's", "1")}`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
  });

  it("takes a sponsor's name as the speech model spells it", () => {
    const reading = read(`${opening} Our next one is 31-0933, Dunmore and Ellison Amendment Number 1. ${vote("Dunmoor and Elison", "1")}`);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["31-0933"]]);
  });
});

describe("an item that was taken up and then taken back or replaced", () => {
  const bareVote = `Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes.`;
  const takenBackIn = ["I'd like to withdraw this amendment.", "The sponsors are okay with pulling this, correct? Correct.", "She can just pull it.", "Okay, we have that one pulled.", "I withdraw the motion, for right now."];

  it("is not what the next roll call is on", () => {
    for (const takenBack of takenBackIn) {
      const reading = read(`${opening} Our next one is 31-0932, Castillo Amendment Number 2. ${takenBack} ${debate} ${bareVote}`);
      expect(reading.decisions, takenBack).toEqual([]);
      expect(reading.unlinked, takenBack).toEqual([0]);
      expect(reading.rollCalls[0].problems.some((problem) => problem.includes("taken back")), takenBack).toBe(true);
    }
  });

  it("is not what the next roll call is on when all of it is said just before the roll call", () => {
    for (const takenBack of takenBackIn) {
      const reading = read(`${opening} ${debate} our next one is 31-0932, Castillo Amendment Number 2. ${takenBack} Thank you. ${bareVote}`);
      expect(reading.decisions, takenBack).toEqual([]);
      expect(reading.unlinked, takenBack).toEqual([0]);
    }
  });

  it("is still what the roll call is on when what is withdrawn is money", () => {
    const reading = read(`${opening} Our next one is 31-0932, Castillo Amendment Number 2. This amendment would withdraw 40,000 dollars from the reserve, and we could not pull it from the parks fund. ${debate} ${bareVote}`);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["31-0932"]]);
  });

  it("is not used when another number opens a sentence after it", () => {
    const reading = read(`${opening} Our next one is 31-0931, Castillo Amendment Number 1. Let us come back to that one later. 31-0932. Council Member Castillo, go ahead. ${debate} ${bareVote}`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("Another item was named after"))).toBe(true);
  });
});

describe("a roll call that names no item", () => {
  const amended = `${opening} Madam Secretary, roll call on Amendment 1 to Council Bill 31-0431. ${calls()} 7 ayes. 7 ayes. Council Bill 31-0431 has been amended.`;

  it("is on the item of the roll call before it when nothing else has been named since", () => {
    const reading = read(`${amended} Thank you. Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes.`);
    expect(reading.decisions.map((decision) => [decision.motion, ...filesOf(decision)])).toEqual([
      ["amendment", "31-0431"],
      ["passage", "31-0431"],
    ]);
  });

  it("is left untied when another item has been named since, in any form", () => {
    const reading = read(`${amended} We now come to what Council Member Greer has brought, which I believe is 31-0940 on your lists. ${debate} Madam Secretary, roll call. ${calls()} 7 ayes. 7 ayes.`);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["31-0431"]]);
    expect(reading.unlinked).toEqual([1]);
    expect(reading.rollCalls[1].problems.some((problem) => problem.includes("Another item was named since"))).toBe(true);
  });

  it("is left untied when its own words say what it is on, and that is not a number", () => {
    const reading = read(`${amended} Thank you. Madam Secretary, roll call on the Dunmore substitute. ${calls()} 7 ayes. 7 ayes.`);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["31-0431"]]);
    expect(reading.unlinked).toEqual([1]);
    expect(reading.rollCalls[1].problems.some((problem) => problem.includes("says what it is on in words"))).toBe(true);
  });
});

describe("an item voted on by its whole title", () => {
  it("is tied when the title is what the roll call is on and the subject of the result", () => {
    const reading = read(`${opening} ${debate} Madam Secretary, roll call on the motion to adopt the mayor's proposed 2032 budget. ${calls(["Aye.", "Aye.", "Nay.", "Aye.", "Aye.", "Nay.", "Aye."])} 5 ayes. 5 ayes. The mayor's proposed 2032 budget has been adopted.`);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["31-0400"]]);
    expect(reading.decisions[0]).toMatchObject({ motion: "passage", result: "passed" });
    expect(reading.decisions[0].items[0].how).toBe("title");
  });

  it("is not tied when the title only ends the name of something else", () => {
    const reading = read(`${opening} ${debate} Madam Secretary, roll call on Council Member Greer Amendment Number 5 to the mayor's proposed 2032 budget. ${calls()} 7 ayes. 7 ayes. Council Member Greer, Amendment Number 5 to the mayor's proposed 2032 budget has passed.`);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
  });
});

describe("the announcement after a roll call", () => {
  const lead = `${opening} Our next one is 31-0940, Greer Amendment Number 5. ${debate} Madam Secretary, roll call on Council Member Greer Amendment Number 5 to the mayor's proposed 2032 budget. ${calls()}`;
  const announced = (text: string) => findRollCalls(say(`${lead} ${text}`), roster)[0].announcement;

  it("reads “Seven eyes.” as seven ayes", () => {
    expect(announced("Seven eyes. Seven eyes. Council Member Greer, Amendment Number 5 has passed.")).toMatchObject({ ayes: 7, result: "passed" });
  });

  it("finds the result past the item's number", () => {
    expect(announced("7 ayes. 7 ayes. 31-09-40. Council Member Greer, Amendment Number 5 to the mayor's proposed 2032 budget has passed.")).toMatchObject({ ayes: 7, result: "passed", resultWords: "has passed" });
  });

  it("finds the result past the item's name, where the sentence was ended early", () => {
    expect(announced("Seven eyes. Seven eyes. Council Member Greer amendment number five to the mayor's proposed. 2032 budget has passed.")).toMatchObject({ ayes: 7, result: "passed" });
  });

  it("does not take a result from past a sentence that moves the meeting on", () => {
    expect(announced("7 ayes. 7 ayes. Okay, moving on to our next one. The motion to adjourn has passed.")).toMatchObject({ ayes: 7, result: null });
    expect(announced("7 ayes. 7 ayes. Our next one is 31-0932. Castillo Amendment Number 2 has passed out of committee.")).toMatchObject({ ayes: 7, result: null });
  });
});

// A council whose members present new bills, and then committee reports for final action.
const reportAgenda: AgendaLine[] = [
  { id: "p0", order: 1, agendaNumber: null, fileNumber: null, title: "PRESENTATION OF PAPERS", matterType: null },
  { id: "n1", order: 2, agendaNumber: null, fileNumber: "2032-0092", title: "Resolution authorizing a warrant in favor of Keystone Printing for ballot paper", matterType: "Resolution" },
  { id: "n2", order: 3, agendaNumber: null, fileNumber: "2032-0093", title: "Resolution amending the capital budget to add a footbridge at Ferry Street", matterType: "Resolution" },
  { id: "n3", order: 4, agendaNumber: null, fileNumber: "2032-0094", title: "Ordinance supplementing the parking code for the Wharf District", matterType: "Ordinance" },
  { id: "p1", order: 5, agendaNumber: null, fileNumber: null, title: "REPORTS OF COMMITTEE FOR FINAL ACTION", matterType: null },
  { id: "rep1", order: 6, agendaNumber: null, fileNumber: "2032-0088", title: "Report of the Committee on Finance and Law for March 3, 2032, with an Affirmative Recommendation", matterType: "Report" },
  { id: "f1", order: 7, agendaNumber: null, fileNumber: "2032-0037", title: "Resolution providing for the purchase of road salt from Lakeshore Minerals", matterType: "Resolution" },
  { id: "f2", order: 8, agendaNumber: null, fileNumber: "2032-0044", title: "Resolution authorizing a grant agreement for the Hilltop playground", matterType: "Resolution" },
  { id: "f3", order: 9, agendaNumber: null, fileNumber: "2032-0045", title: "Resolution authorizing a settlement with Granite Assurance over a burst main", matterType: "Resolution" },
  { id: "rep2", order: 10, agendaNumber: null, fileNumber: "2032-0089", title: "Report of the Committee on Public Works for March 3, 2032, with an Affirmative Recommendation", matterType: "Report" },
  { id: "w1", order: 11, agendaNumber: null, fileNumber: "2032-0055", title: "Ordinance adding a yearly report on vacant lots to the planning code", matterType: "Ordinance" },
  { id: "w2", order: 12, agendaNumber: null, fileNumber: "2032-0047", title: "Resolution approving the sale of a lot on Quarry Road to the Housing Trust", matterType: "Resolution" },
];

const papers =
  "Seeing no further speakers, we move on to the presentation of papers. Councilman Pat Abbott presents Bill 0092, resolution authorizing a warrant in favor of Keystone Printing for ballot paper. Bill 0093, resolution amending the capital budget to add a footbridge at Ferry Street. And Bill 0094, ordinance supplementing the parking code for the Wharf District. Our next order of business is reports of committee for final action.";
const finance =
  "Councilman Pat Brennan presents Bill 0088, Report of the Committee on Finance and Law for March 3, 2032, with an affirmative recommendation. Bill 0037, resolution providing for the purchase of road salt from Lakeshore Minerals. Bill 0044, resolution authorizing a grant agreement for the Hilltop playground. And Bill 0045, resolution authorizing a settlement with Granite Assurance over a burst main.";
const toTheRoll = "You have heard the reading and title of the bill. Is there any discussion? Seeing none, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when the name is called. Those opposed will vote no. Would the clerk please take the roll?";
const theRoll = ["Abbott", "Brennan", "Castillo", "Dunmore", "Ellison", "Fairbanks", "Greer"].map((name) => `Mr. ${name}? Aye.`).join(" ");
const passed = "7 ayes. The bill, having received the legally required number of votes, is passed finally.";

describe("bills read out before a committee's report", () => {
  it("are not stated as voted on: the vote is on the bills the report presents", () => {
    const reading = readMeeting(say(`${papers} ${finance} ${toTheRoll} ${theRoll} ${passed}`), roster, reportAgenda);
    expect(reading.decisions).toHaveLength(1);
    expect(filesOf(reading.decisions[0])).toEqual(["2032-0037", "2032-0044", "2032-0045"]);
  });
});

describe("a count announced between an item and the roll call", () => {
  const works = "Councilman Pat Castillo presents Bill 0089, Report of the Committee on Public Works for March 3, 2032, with an affirmative recommendation. Bill 0055, ordinance adding a yearly report on vacant lots to the planning code.";
  const next = "Bill 0047, resolution approving the sale of a lot on Quarry Road to the Housing Trust.";

  it("closes the item: its vote was a roll call the transcript has no names for", () => {
    const reading = readMeeting(say(`${finance} ${toTheRoll} ${theRoll} ${passed} ${works} ${toTheRoll} Aye. Aye. Aye. Aye. Aye. 7 ayes. Thank you. The bill, having received the legally required number of votes, is passed finally. ${next} ${toTheRoll} ${theRoll} ${passed}`), roster, reportAgenda);
    // Since 2026-12-28 the roll call with no names is found as one (pittsburgh-round-two.test.ts): the
    // bill it decided is no longer lost, and it is still not tied to the roll call after it.
    expect(reading.rollCalls).toHaveLength(3);
    expect(reading.rollCalls[1].calls).toEqual([]);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["2032-0037", "2032-0044", "2032-0045"], ["2032-0055"], ["2032-0047"]]);
    // Seven ayes announced and seven members seated: the count needs every one of them.
    expect(reading.decisions[1].votes.map((vote) => [vote.vote, vote.settledBy])).toEqual(roster.map(() => ["aye", "count"]));
  });

  it("closes the item when no result is announced with the count, and then nothing is stated about it", () => {
    const reading = readMeeting(say(`${finance} ${toTheRoll} ${theRoll} ${passed} ${works} ${toTheRoll} Aye. Aye. Aye. Aye. Aye. 7 ayes. Thank you. ${next} ${toTheRoll} ${theRoll} ${passed}`), roster, reportAgenda);
    expect(reading.rollCalls).toHaveLength(2);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["2032-0037", "2032-0044", "2032-0045"], ["2032-0047"]]);
  });

  it("does not close it when the count is part of somebody's remarks", () => {
    const reading = readMeeting(say(`${finance} ${toTheRoll} ${theRoll} ${passed} ${works} I will note that this left committee with 3 ayes and no objection. ${next} ${toTheRoll} ${theRoll} ${passed}`), roster, reportAgenda);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([
      ["2032-0037", "2032-0044", "2032-0045"],
      ["2032-0055", "2032-0047"],
    ]);
  });
});
