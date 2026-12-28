// What came after the ten rules of Pittsburgh's first half of 2026, tested on made-up words. The
// council and its agenda are invented.
//
// Two rules about "present" in a vote are in the reader. No studied meeting has an example of either:
// each was behind a switch, and each alone turned four wrong votes right on meetings nobody may open
// (eval/README.md, 2026-12-28).
//
// Six more were built and measured with them and are not in the reader, because none moved a figure
// on any meeting, studied or unseen: one way of taking a vote after "present", and five forms of
// tying a roll call to its bills. They are at the end of this file under "known, not handled". Those
// tests assert what the reader does today, so each fails on the day its form is taken up. The code
// that was measured is at the tag `measured/pittsburgh-after-the-ten`.

import { describe, expect, it } from "vitest";
import { readAnnouncement } from "../../convex/reader/announcement";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Decision, Member, Reading, Word } from "../../convex/reader/index";
import { nameIndex } from "../../convex/reader/names";
import { tokenize } from "../../convex/reader/text";
import { filesOf, votersOf } from "./helpers";

const roster: Member[] = ["Adams", "Baker", "Clark", "Davis", "Evans"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));
const everyone = roster.map((member) => member.id);

// Papers presented and referred, then two committees, each with its report and the bills it presents.
const agenda: AgendaLine[] = [
  { id: "h0", order: 1, agendaNumber: null, fileNumber: null, title: "PRESENTATION OF PAPERS", matterType: null },
  { id: "h1", order: 2, agendaNumber: null, fileNumber: null, title: "COUNCILMAN PAT DAVIS PRESENTS:", matterType: null },
  { id: "p1", order: 3, agendaNumber: null, fileNumber: "2031-1301", title: "Resolution providing for a new fire engine for the Hilltop station", matterType: "Resolution" },
  { id: "p2", order: 4, agendaNumber: null, fileNumber: "2031-1302", title: "Ordinance supplementing the parking code for the Wharf District", matterType: "Ordinance" },
  { id: "p3", order: 5, agendaNumber: null, fileNumber: "2031-1303", title: "Resolution appointing Dana Whitlock to the Library Board", matterType: "Resolution" },
  { id: "h2", order: 6, agendaNumber: null, fileNumber: null, title: "REPORTS OF COMMITTEE - FINAL ACTION", matterType: null },
  { id: "h3", order: 7, agendaNumber: null, fileNumber: null, title: "COUNCILWOMAN PAT ADAMS PRESENTS COMMITTEE ON PARKS", matterType: null },
  { id: "parks", order: 8, agendaNumber: null, fileNumber: "2031-1201", title: "Report of the Committee on Parks for May 5, 2031 with an Affirmative Recommendation", matterType: "Report" },
  { id: "boats", order: 9, agendaNumber: null, fileNumber: "2031-0975", title: "Resolution authorizing the purchase of two rescue boats for the harbor patrol", matterType: "Resolution" },
  { id: "roof", order: 10, agendaNumber: null, fileNumber: "2031-1180", title: "Resolution accepting a grant for library roof repairs", matterType: "Resolution" },
  { id: "alley", order: 11, agendaNumber: null, fileNumber: "2031-1181", title: "Ordinance vacating the alley behind Juniper Street", matterType: "Ordinance" },
  { id: "h4", order: 12, agendaNumber: null, fileNumber: null, title: "COUNCILMAN PAT BAKER PRESENTS COMMITTEE ON STREETS", matterType: null },
  { id: "streets", order: 13, agendaNumber: null, fileNumber: "2031-1202", title: "Report of the Committee on Streets for May 5, 2031 with an Affirmative Recommendation", matterType: "Report" },
  { id: "towing", order: 14, agendaNumber: null, fileNumber: "2031-0847", title: "Resolution renewing the contract for vehicle towing", matterType: "Resolution" },
  { id: "launch", order: 15, agendaNumber: null, fileNumber: "2031-1190", title: "Resolution setting fees for the municipal boat launch", matterType: "Resolution" },
  { id: "benches", order: 16, agendaNumber: null, fileNumber: "2031-1191", title: "Resolution accepting a donation of park benches", matterType: "Resolution" },
];

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

// A meeting in which no roll call writes the office after the president's name.
const openingNoOffice = "Good morning. Would the clerk please take the roll? Mr. Adams? Here. Mr. Baker? Here. Ms. Clark? Here. Mr. Davis? Here. Mr. Evans? Here. 5 members present.";
// And one in which the opening roll call does.
const opening = "Good morning. Would the clerk please take the roll? Mr. Adams? Here. Mr. Baker? Here. Ms. Clark? Here. Mr. Davis? Here. Mr. Evans, President? Here. 5 members present.";
const papers =
  "Our next order of business is presentation of papers. Councilman Pat Davis presents Bill 1301, resolution providing for a new fire engine for the Hilltop station. Bill 1302, ordinance supplementing the parking code for the Wharf District. And Bill 1303, resolution appointing Dana Whitlock to the Library Board.";
const toReports = "Our next order of business is reports of committee for final action.";
const parksReport = "Councilwoman Pat Adams presents Bill 1201, Report of the Committee on Parks for May 5th, 2031, with an affirmative recommendation.";
const parksBills =
  "Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, resolution accepting a grant for library roof repairs. And Bill 1181, ordinance vacating the alley behind Juniper Street.";
const streetsReport = "Councilman Pat Baker presents Bill 1202, Report of the Committee on Streets for May 5th, 2031, with an affirmative recommendation.";
const streetsBills = "Bill 847, resolution renewing the contract for vehicle towing. Bill 1190, resolution setting fees for the municipal boat launch. And Bill 1191, resolution accepting a donation of park benches.";
const ready =
  "You have heard the reading and title of the bills. Is there any discussion? Seeing none, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Will the clerk please take the roll?";
const four = "Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Aye.";
const allAye = `${four} Mr. Evans, President. Aye.`;
const passed = "The bill, having received the legally required number of votes, is passed finally.";
const next = "That moves us to Councilman Pat Baker presenting the Committee on Streets. Thank you.";
// The Parks bills read and the roll asked for, in a meeting that never writes "President".
const parks = `${openingNoOffice} ${parksReport} ${parksBills} ${ready}`;
const streets = `${streetsReport} ${streetsBills} ${ready}`;

const read = (text: string, lines: AgendaLine[] = agenda): Reading => readMeeting(say(text), roster, lines);
const votes = (reading: Reading) => reading.rollCalls.filter((rollCall) => rollCall.kind === "vote");
const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));
const voteOf = (decision: Decision, memberId: string) => decision.votes.find((vote) => vote.memberId === memberId);
const noted = (reading: Reading, words: string) => votes(reading).some((rollCall) => rollCall.problems.some((problem) => problem.includes(words)));
const PARKS = ["2031-0975", "2031-1180", "2031-1181"];
const STREETS = ["2031-0847", "2031-1190", "2031-1191"];

describe("“present” in a vote is not a vote", () => {
  it("the count shows the vote when it needs him: “Mr. Evans, present.” and “5 ayes, 0 nos”", () => {
    const reading = read(`${parks} ${four} Mr. Evans, present. 5 ayes, 0 nos. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
    // Until 2026-12-28 he was stated as “present”, which no clerk of these councils records for a vote.
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(noted(reading, "“present” was heard where Evans's answer should be")).toBe(true);
  });

  it("“here” is the same: “Mr. Evans? Here.” and “5 ayes”", () => {
    const reading = read(`${parks} ${four} Mr. Evans? Here. 5 ayes. ${passed}`);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "count" });
  });

  it("is left blank, with the reason, when the count is complete without him; he is not called absent", () => {
    const reading = read(`${parks} ${four} Mr. Evans, present. 4 ayes, 0 nos. ${passed}`);
    const evans = voteOf(reading.decisions[0], "evans");
    expect(evans?.vote).toBeNull();
    expect(evans?.blankReason).toContain("“present” was heard where the answer should be, which says the member was there and not how they voted");
    expect(evans?.blankReason).toContain("is complete without this member");
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "baker", "clark", "davis"]);
  });

  it("is left blank when no count is announced, or only the ayes are counted and they are all heard", () => {
    expect(voteOf(read(`${parks} ${four} Mr. Evans, present. ${passed}`).decisions[0], "evans")?.vote).toBeNull();
    expect(voteOf(read(`${parks} ${four} Mr. Evans, present. 4 ayes. ${passed}`).decisions[0], "evans")?.vote).toBeNull();
  });

  it("does not hand the missing aye to a member who gave no answer", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Mr. Evans, present. 4 ayes, 0 nos. ${passed}`);
    // One aye is missing and two members could have given it: both are blank. While “present” counted
    // as an answer that is not an aye, the aye went to the member who said nothing: a guess, and how
    // one misheard word became six wrong votes in Pittsburgh 11970.
    expect(votersOf(reading.decisions[0], null)).toEqual(["davis", "evans"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "baker", "clark"]);
  });

  it("a count of members abstaining can be his: “4 ayes, 1 abstention”", () => {
    const reading = read(`${parks} ${four} Mr. Evans, present. 4 ayes, 1 abstention. ${passed}`);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "abstain", settledBy: "count" });
  });

  it("he was there: in the next roll call, where his name is not heard, the count can still be short of him", () => {
    const reading = read(`${parks} ${four} Mr. Evans, present. 4 ayes, 0 nos. ${passed} ${next} ${streets} ${four} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS, STREETS]);
    expect(voteOf(reading.decisions[0], "evans")?.vote).toBeNull();
    expect(voteOf(reading.decisions[1], "evans")).toMatchObject({ vote: "aye", settledBy: "count" });
  });

  it("a member in the middle of the roll is treated the same, and the answer after it stays nobody's", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker, present. Aye. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans? Aye. ${passed}`);
    expect(voteOf(reading.decisions[0], "baker")?.vote).toBeNull();
    expect(noted(reading, "An answer (“Aye”) was heard")).toBe(true);
  });

  it("refuses: in the opening roll call “present” is the answer", () => {
    const reading = read(`Good morning. Would the clerk please take the roll? Mr. Adams? Here. Mr. Baker? Here. Ms. Clark? Here. Mr. Davis? Here. Mr. Evans, present. 5 members present. ${parksReport} ${parksBills} ${ready} ${four} Mr. Evans? Aye. 5 ayes. ${passed}`);
    expect(reading.rollCalls[0].kind).toBe("attendance");
    expect(reading.rollCalls[0].calls.find((call) => call.memberId === "evans")).toMatchObject({ answer: "present" });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });
});

describe("“present” and then a vote, by the last member called", () => {
  const presentAye = `${parks} ${four} Mr. Evans, present. Aye.`;

  it("the vote is the answer: “Mr. Evans, present. Aye.” where no roll call of the meeting writes “President”", () => {
    const reading = read(`${presentAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
    expect(noted(reading, "is followed at once by a vote, and Evans is the last member called")).toBe(true);
  });

  it("also where no count is announced, which is where the count could not have shown it", () => {
    expect(voteOf(read(`${presentAye} ${passed}`).decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
  });

  it("a no is taken the same way: “Mr. Evans, present. No.” and “4 ayes, 1 no”", () => {
    const reading = read(`${parks} ${four} Mr. Evans, present. No. 4 ayes, 1 no. ${passed}`);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "no", settledBy: "heard" });
  });

  it("a name the spelling does not settle, placed by the calling order, is read the same", () => {
    const reading = read(`${parks} ${four} Mr. Evanz, present. Aye. 5 ayes. ${passed}`);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
  });

  it("refuses: the count the clerk announced has no room for it", () => {
    const reading = read(`${presentAye} 4 ayes, 0 nos. ${passed}`);
    // Four ayes were counted and four were heard from the others: the “Aye” is not a fifth.
    expect(voteOf(reading.decisions[0], "evans")?.vote).toBeNull();
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "baker", "clark", "davis"]);
  });

  it("refuses: a member in the middle of the roll, after whom others are still to be called", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker, present. Aye. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans? Aye. ${passed}`);
    expect(voteOf(reading.decisions[0], "baker")?.vote).toBeNull();
  });

  it("refuses: words between “present” and the vote", () => {
    const reading = read(`${parks} ${four} Mr. Evans, present. Thank you. Aye. ${passed}`);
    expect(voteOf(reading.decisions[0], "evans")?.vote).toBeNull();
  });

  it("refuses: a member called before him gave no answer, and the “Aye” could be theirs", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Mr. Evans, present. Aye. 4 ayes, 0 nos. ${passed}`);
    // One aye is missing for two members. Taking the “Aye” for Evans (and Davis as absent) was built
    // and measured as well; it moved nothing on any meeting and could hand him another member's late
    // answer, so it is not in the reader.
    expect(votersOf(reading.decisions[0], null)).toEqual(["davis", "evans"]);
    expect(noted(reading, "An answer (“Aye”) was heard")).toBe(true);
  });

  it("changes nothing where the office is known from another roll call (the rule of the ten)", () => {
    const reading = read(`${opening} ${parksReport} ${parksBills} ${ready} ${four} Mr. Evans, present. Aye. 5 ayes. ${passed}`);
    expect(noted(reading, "is taken as the office in the clerk's call")).toBe(true);
    expect(noted(reading, "is followed at once by a vote")).toBe(false);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
  });
});

// Five forms of tying a roll call to its bills. A rule for each was written, tested on these words and
// measured by itself on 46 meetings nobody has opened: none moved a figure there, and none changes a
// studied meeting, so there is nothing to say that any of them is right, and they are not in the
// reader. Each test states what the reader does today and, in its comment, what the measured rule did.
// The rules are at the tag `measured/pittsburgh-after-the-ten`, to be taken up when a meeting shows a form.
describe("known, not handled: five forms that were measured and left out", () => {
  it("a bill sent back by a vote by voice, named again just before the roll is asked for, is taken as what the roll call is on", () => {
    const heard = `${opening} ${parksReport} ${parksBills} You have heard the reading and title of the bills. Is there any discussion on the bill?`;
    const toTheRoll =
      "Thank you, Councilwoman. Is there any further discussion on the bills before us this morning? Seeing no further discussion, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Would the clerk please take the roll?";
    const reading = read(`${heard} I would like to make a motion to hold Bill 1180 for one week. Second. All in favor signify by saying aye. Aye. Bill 1180 is held. ${toTheRoll} ${allAye} 5 ayes. ${passed}`);
    // The measured rule: a bill sent back by a vote by voice ("say aye" or "saying aye" after the
    // motion) does not name the roll call from the words before it, and the two that passed are stated.
    expect(files(reading)).toEqual([["2031-1180"]]);
  });

  it("a stray bill read last among a committee's bills leaves the roll call tied to nothing", () => {
    const strayLast = parksBills.replace("And Bill 1181, ordinance vacating the alley behind Juniper Street.", "And Bill 1302, ordinance supplementing the parking code for the Wharf District.");
    const reading = read(`${opening} ${papers} ${toReports} ${parksReport} ${strayLast} ${ready} ${allAye} 5 ayes. ${passed}`);
    // The measured rule: the stray, once left out of the batch, is not then "another item named
    // after" it, and the committee's two bills that were read are stated.
    expect(files(reading)).toEqual([]);
    expect(noted(reading, "Another item was named after the one taken up before this roll call")).toBe(true);
  });

  it("papers named in the words that introduce a roll call are stated together", () => {
    const reading = read(`${opening} Councilman Pat Davis presents Bill 1301 and Bill 1302. Is there a motion to waive the rules? So moved. Will the clerk please take the roll? ${allAye} 5 ayes. ${passed}`);
    // The measured rule: papers are not voted on together there either, and only the one named last is stated.
    expect(files(reading)).toEqual([["2031-1301", "2031-1302"]]);
  });

  it("a committee's report presented after the papers, with none of its bills heard: the paper read last is stated", () => {
    const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
    // The recording is poor where the committee's bills are read: no number and no whole title.
    const lostBills = "Resolution for the boats of the harbor. And the ordinance on the alley.";
    const reading = read(`${opening} ${papers} ${toReports} ${unheard} ${lostBills} ${ready} ${allAye} 5 ayes. ${passed}`);
    // The measured rule: the report's formula between the last paper and the roll call ("Report of",
    // or "reported to", "Committee on" a committee that has a report line on this agenda) means the
    // roll call is on that committee's bills, which the words do not show, and nothing is stated.
    expect(files(reading)).toEqual([["2031-1303"]]);
  });

  it("a count on two bills joined by “and” is taken as the count of the whole vote", () => {
    const announced = (text: string) => readAnnouncement(tokenize(say(text)), nameIndex(roster), 0, 200)?.announcement;
    expect(announced("5 ayes on bills 847 and 1190. Motion passes.")).toMatchObject({ ayes: 5, byRef: [] });
    // So where the clerk counts bill by bill, the one bill with a count of its own is taken for the
    // whole vote and the two she counted together are lost. The measured rule read a list of two.
    const lost = `${opening} ${streetsReport} Bill 847, resolution renewing the contract for vehicle towing. Resolution setting fees for the launch. And Bill 1191, resolution accepting a donation of park benches. ${ready}`;
    const reading = read(`${lost} ${four} Mr. Evans, President. I have to abstain on Bill 847. Aye on all other bills. 5 ayes on Bills 1190 and 1191. 4 ayes, 1 abstention on Bill 847. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847"]]);
  });
});
