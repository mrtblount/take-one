// Eight candidate rules found after the ten of Pittsburgh's first half of 2026 were measured, tested on
// made-up words. The council and its agenda are invented. None of the eight changes a studied meeting,
// so each is behind a switch (convex/reader/switches.ts) until it has been measured on meetings nobody
// may open. Each test reads the same words with the switch on, and with it off, which is main.

import { describe, expect, it } from "vitest";
import { readAnnouncement } from "../../convex/reader/announcement";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Decision, Member, Reading, Word } from "../../convex/reader/index";
import { nameIndex } from "../../convex/reader/names";
import { SWITCHES } from "../../convex/reader/switches";
import { tokenize } from "../../convex/reader/text";
import { filesOf, votersOf, withSwitchesOff } from "./helpers";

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

const NOT_A_VOTE = "TAKE_ONE_PRESENT_IS_NOT_A_VOTE";
const THEN_A_VOTE = "TAKE_ONE_PRESENT_THEN_A_VOTE";
const PAST_SILENCE = "TAKE_ONE_PRESENT_THEN_A_VOTE_PAST_SILENCE";
const SENT_BACK = "TAKE_ONE_SENT_BACK_IN_THE_LEAD";
const STRAY_LAST = "TAKE_ONE_STRAY_READ_LAST";
const PAPERS_IN_LEAD = "TAKE_ONE_PAPERS_IN_THE_LEAD";
const REPORT_AFTER = "TAKE_ONE_REPORT_AFTER_THE_PAPERS";
const JOINED_BY_AND = "TAKE_ONE_LIST_JOINED_BY_AND";

describe("the switches themselves", () => {
  it("are the eight named here, and each is on unless the environment turns it off", () => {
    expect(Object.keys(SWITCHES).sort()).toEqual([NOT_A_VOTE, THEN_A_VOTE, PAST_SILENCE, SENT_BACK, STRAY_LAST, PAPERS_IN_LEAD, REPORT_AFTER, JOINED_BY_AND].sort());
  });
});

describe("“present” in a vote is not a vote", () => {
  it("the count shows the vote when it needs him: “Mr. Evans, present.” and “5 ayes, 0 nos”", () => {
    const text = `${parks} ${four} Mr. Evans, present. 5 ayes, 0 nos. ${passed}`;
    const reading = read(text);
    expect(files(reading)).toEqual([PARKS]);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(noted(reading, "“present” was heard where Evans's answer should be")).toBe(true);
    // On main he is stated as “present”, which no clerk of these councils records for a vote.
    expect(voteOf(withSwitchesOff([NOT_A_VOTE], () => read(text)).decisions[0], "evans")?.vote).toBe("present");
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
    const text = `${parks} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Mr. Evans, present. 4 ayes, 0 nos. ${passed}`;
    const reading = read(text);
    // One aye is missing and two members could have given it: both are blank.
    expect(votersOf(reading.decisions[0], null)).toEqual(["davis", "evans"]);
    // On main “present” counts as an answer that is not an aye, so the aye goes to the member who
    // said nothing: a guess (it is how one misheard word became six wrong votes in Pittsburgh 11970).
    const asOnMain = withSwitchesOff([NOT_A_VOTE], () => read(text));
    expect(voteOf(asOnMain.decisions[0], "davis")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(voteOf(asOnMain.decisions[0], "evans")?.vote).toBe("present");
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
    const text = `${presentAye} 5 ayes. ${passed}`;
    const reading = read(text);
    expect(files(reading)).toEqual([PARKS]);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
    expect(noted(reading, "is followed at once by a vote, and Evans is the last member called")).toBe(true);
    // With this switch off the count still shows it (the rule above); with both off he is “present”.
    expect(voteOf(withSwitchesOff([THEN_A_VOTE], () => read(text)).decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(voteOf(withSwitchesOff([THEN_A_VOTE, NOT_A_VOTE], () => read(text)).decisions[0], "evans")?.vote).toBe("present");
  });

  it("also where no count is announced, which is where the count cannot do it", () => {
    const text = `${presentAye} ${passed}`;
    expect(voteOf(read(text).decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(voteOf(withSwitchesOff([THEN_A_VOTE], () => read(text)).decisions[0], "evans")?.vote).toBeNull();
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

  it("past a member who gave no answer: taken with its own switch on, refused with it off", () => {
    const text = `${parks} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Mr. Evans, present. Aye. 4 ayes, 0 nos. ${passed}`;
    const reading = read(text);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
    // Both sides were counted and the count is then complete without Davis.
    expect(voteOf(reading.decisions[0], "davis")).toMatchObject({ vote: "absent", settledBy: "count" });
    // Refused: the “Aye” could be Davis answering late, and one aye is missing for two members.
    const careful = withSwitchesOff([PAST_SILENCE], () => read(text));
    expect(votersOf(careful.decisions[0], null)).toEqual(["davis", "evans"]);
  });

  it("changes nothing where the office is known from another roll call (the rule already in the reader)", () => {
    const text = `${opening} ${parksReport} ${parksBills} ${ready} ${four} Mr. Evans, present. Aye. 5 ayes. ${passed}`;
    const reading = read(text);
    expect(noted(reading, "is taken as the office in the clerk's call")).toBe(true);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(withSwitchesOff([THEN_A_VOTE, NOT_A_VOTE, PAST_SILENCE], () => read(text)).decisions[0].votes).toEqual(reading.decisions[0].votes);
  });
});

describe("a bill sent back by a vote by voice, named again just before the roll is asked for", () => {
  const heard = `${opening} ${parksReport} ${parksBills} You have heard the reading and title of the bills. Is there any discussion on the bill?`;
  const toTheRoll =
    "Thank you, Councilwoman. Is there any further discussion on the bills before us this morning? Seeing no further discussion, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Would the clerk please take the roll?";

  it("does not name what the roll call is on: “…All those in favor say aye. Aye. Bill 1180 is held.”", () => {
    const text = `${heard} I would like to make a motion to hold Bill 1180 for one week. Second. All those in favor say aye. Aye. Bill 1180 is held. ${toTheRoll} ${allAye} 5 ayes. ${passed}`;
    const reading = read(text);
    expect(files(reading)).toEqual([["2031-0975", "2031-1181"]]);
    expect(noted(reading, "2031-1180 was sent back or put off before the roll call")).toBe(true);
    // On main the held bill is the one bill stated, and the two that passed are lost.
    expect(files(withSwitchesOff([SENT_BACK], () => read(text)))).toEqual([["2031-1180"]]);
  });

  it("the vote by voice may be asked for with “signify by saying aye”", () => {
    const reading = read(`${heard} I would like to make a motion to hold Bill 1180 for one week. Second. All in favor signify by saying aye. Aye. Bill 1180 is held. ${toTheRoll} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0975", "2031-1181"]]);
  });

  it("refuses: no vote by voice was taken, so this roll call may be the vote on holding it", () => {
    const text = `${heard} I would like to make a motion to hold Bill 1180 for one week. Second. The clerk will take the roll on the motion to hold Bill 1180. ${allAye} 5 ayes. The motion carries.`;
    expect(files(read(text))).toEqual([["2031-1180"]]);
    expect(files(read(text))).toEqual(files(withSwitchesOff([SENT_BACK], () => read(text))));
  });

  it("refuses: the motion to hold it failed", () => {
    const reading = read(`${heard} I would like to make a motion to hold Bill 1180 for one week. Second. All those in favor say aye. Aye. Opposed? No. The motion fails. ${toTheRoll} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
  });
});

describe("a stray bill read last among a committee's bills", () => {
  const strayLast = parksBills.replace("And Bill 1181, ordinance vacating the alley behind Juniper Street.", "And Bill 1302, ordinance supplementing the parking code for the Wharf District.");

  it("is left out, and the committee's bills are still the vote", () => {
    const text = `${opening} ${papers} ${toReports} ${parksReport} ${strayLast} ${ready} ${allAye} 5 ayes. ${passed}`;
    expect(files(read(text))).toEqual([["2031-0975", "2031-1180"]]);
    // On main the stray, once left out, counts as another item named after the batch, and nothing is stated.
    expect(files(withSwitchesOff([STRAY_LAST], () => read(text)))).toEqual([]);
  });

  it("also when the committee's own report was not caught", () => {
    const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
    expect(files(read(`${opening} ${papers} ${toReports} ${unheard} ${strayLast} ${ready} ${allAye} 5 ayes. ${passed}`))).toEqual([["2031-0975", "2031-1180"]]);
  });

  it("refuses: another item is named after the stray by its whole number", () => {
    const reading = read(`${opening} ${papers} ${toReports} ${parksReport} ${strayLast} Thank you. I would like to speak to Bill 2031-1303 as well. ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([]);
    expect(noted(reading, "Another item was named after the one taken up before this roll call")).toBe(true);
  });
});

describe("papers named in the words that introduce a roll call", () => {
  const short = "Is there a motion to waive the rules? So moved. Will the clerk please take the roll?";

  it("are not voted on together: the roll call is on the one named last", () => {
    const text = `${opening} Councilman Pat Davis presents Bill 1301 and Bill 1302. ${short} ${allAye} 5 ayes. ${passed}`;
    expect(files(read(text))).toEqual([["2031-1302"]]);
    expect(files(withSwitchesOff([PAPERS_IN_LEAD], () => read(text)))).toEqual([["2031-1301", "2031-1302"]]);
  });

  it("refuses: one paper named is what the roll call is on, as before", () => {
    expect(files(read(`${opening} Councilman Pat Davis presents Bill 1302. ${short} ${allAye} 5 ayes. ${passed}`))).toEqual([["2031-1302"]]);
  });

  it("refuses: a committee's bill is named with the paper", () => {
    const text = `${opening} We will take Bill 1301 and Bill 975 together. Will the clerk please take the roll? ${allAye} 5 ayes. ${passed}`;
    expect(files(read(text))).toEqual([["2031-1301", "2031-0975"]]);
  });

  it("refuses: an agenda with no committee's report says nothing about which bills are papers", () => {
    const plain = agenda.filter((line) => line.matterType !== "Report");
    const text = `${opening} Councilman Pat Davis presents Bill 1301 and Bill 1302. ${short} ${allAye} 5 ayes. ${passed}`;
    expect(files(read(text, plain))).toEqual([["2031-1301", "2031-1302"]]);
  });
});

describe("a committee's report presented after the papers, with none of its bills heard", () => {
  const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
  // The recording is poor where the committee's bills are read: no number and no whole title.
  const lostBills = "Resolution for the boats of the harbor. And the ordinance on the alley.";
  const finalVoteToday =
    "This one requires a final vote today, because the term on the board begins before our next regular meeting, and so with the consent of the members we will take it up now and not send it to committee. Is there any discussion? Seeing none, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Would the clerk please take the roll?";

  it("the roll call is on that committee's bills, which the words do not show: the paper read last is not stated", () => {
    const text = `${opening} ${papers} ${toReports} ${unheard} ${lostBills} ${ready} ${allAye} 5 ayes. ${passed}`;
    const reading = read(text);
    expect(files(reading)).toEqual([]);
    expect(noted(reading, "A committee's report is presented after the bill read last before this roll call (“Report of the Committee on Parks")).toBe(true);
    // On main the paper read last is stated as passed: a bill with no vote in the record.
    expect(files(withSwitchesOff([REPORT_AFTER], () => read(text)))).toEqual([["2031-1303"]]);
  });

  it("the report is known by either end of its formula: “reported to Committee on Parks … with an affirmative recommendation”", () => {
    const written = "Councilwoman Pat Adams presents the 1201, reported to Committee on Parks for May 5th, 2031, with an affirmative recommendation.";
    expect(files(read(`${opening} ${papers} ${toReports} ${written} ${lostBills} ${ready} ${allAye} 5 ayes. ${passed}`))).toEqual([]);
    const noReportWord = "Councilwoman Pat Adams presents the 1201, the Committee on Parks for May 5th, 2031, with an affirmative recommendation.";
    expect(files(read(`${opening} ${papers} ${toReports} ${noReportWord} ${lostBills} ${ready} ${allAye} 5 ayes. ${passed}`))).toEqual([]);
  });

  it("one paper read alone before the report is not stated either", () => {
    const text = `${opening} Councilman Pat Davis presents Bill 1303, resolution appointing Dana Whitlock to the Library Board. ${toReports} ${unheard} ${lostBills} ${ready} ${allAye} 5 ayes. ${passed}`;
    expect(files(read(text))).toEqual([]);
    expect(files(withSwitchesOff([REPORT_AFTER], () => read(text)))).toEqual([["2031-1303"]]);
  });

  it("a paper named in the words that introduce the roll call, before the report is presented in them, is not stated", () => {
    const text = `${opening} ${papers} Thank you. ${unheard} ${lostBills} Will the clerk please take the roll? ${allAye} 5 ayes. ${passed}`;
    expect(files(read(text))).toEqual([]);
    expect(files(withSwitchesOff([REPORT_AFTER], () => read(text)))).toEqual([["2031-1303"]]);
  });

  it("refuses: a roll call taken among the papers, with no report presented, is on the bill read last", () => {
    expect(files(read(`${opening} ${papers} ${finalVoteToday} ${allAye} 5 ayes. ${passed}`))).toEqual([["2031-1303"]]);
  });

  it("refuses: “referred to the Committee on Parks” presents no report", () => {
    expect(files(read(`${opening} ${papers} The first two will be referred to the Committee on Parks. ${finalVoteToday} ${allAye} 5 ayes. ${passed}`))).toEqual([["2031-1303"]]);
  });

  it("refuses: talk of a recommendation with no committee named", () => {
    expect(files(read(`${opening} ${papers} This one received an affirmative recommendation from everybody I spoke to. ${finalVoteToday} ${allAye} 5 ayes. ${passed}`))).toEqual([["2031-1303"]]);
  });

  it("refuses: one of the committee's bills was heard, and the batch is that committee's", () => {
    expect(files(read(`${opening} ${papers} ${toReports} ${unheard} Bill 975. ${ready} ${allAye} 5 ayes. ${passed}`))).toEqual([["2031-0975"]]);
  });
});

describe("a count on two bills joined by “and”", () => {
  const announced = (text: string) => readAnnouncement(tokenize(say(text)), nameIndex(roster), 0, 200)?.announcement;
  // The recording is poor where the second bill is read: its number is not in the transcript.
  const lost = `${opening} ${streetsReport} Bill 847, resolution renewing the contract for vehicle towing. Resolution setting fees for the launch. And Bill 1191, resolution accepting a donation of park benches. ${ready}`;
  const evansAbstains = `${four} Mr. Evans, President. I have to abstain on Bill 847. Aye on all other bills.`;

  it("is the count of each of the two", () => {
    expect(announced("5 ayes on bills 847 and 1190. Motion passes.")).toMatchObject({
      ayes: null,
      byRef: [
        { ref: "847", ayes: 5 },
        { ref: "1190", ayes: 5 },
      ],
      result: "passed",
    });
    expect(withSwitchesOff([JOINED_BY_AND], () => announced("5 ayes on bills 847 and 1190. Motion passes."))).toMatchObject({ ayes: 5, byRef: [] });
  });

  it("so the clerk's count bill by bill names all the bills of the vote: “5 ayes on Bills 1190 and 1191. 4 ayes, 1 abstention on Bill 847.”", () => {
    const text = `${lost} ${evansAbstains} 5 ayes on Bills 1190 and 1191. 4 ayes, 1 abstention on Bill 847. ${passed}`;
    const reading = read(text);
    expect(files(reading).flat().sort()).toEqual(STREETS);
    expect(voteOf(reading.decisions.find((decision) => filesOf(decision).includes("2031-0847")) as Decision, "evans")).toMatchObject({ vote: "abstain", settledBy: "exception" });
    expect(votersOf(reading.decisions.find((decision) => filesOf(decision).includes("2031-1190")) as Decision, "aye")).toEqual(everyone);
    // On main the one bill with a count of its own is taken for the whole vote, and the two the
    // clerk counted together are lost.
    expect(files(withSwitchesOff([JOINED_BY_AND], () => read(text)))).toEqual([["2031-0847"]]);
  });

  it("refuses: a run of items, and “all other bills”, name no bill", () => {
    expect(announced("5 ayes on items 6.1 through 6.9. Motion passes.")).toMatchObject({ ayes: 5, byRef: [] });
    expect(announced("5 ayes on all other bills. Motion passes.")).toMatchObject({ ayes: 5, byRef: [] });
  });

  it("refuses: “and” before something that is not a bill number is no list, with the switch on or off", () => {
    const text = "5 ayes on bill 847 and the motion passes.";
    expect(announced(text)).toMatchObject({ ayes: 5, byRef: [] });
    expect(announced(text)).toEqual(withSwitchesOff([JOINED_BY_AND], () => announced(text)));
  });
});
