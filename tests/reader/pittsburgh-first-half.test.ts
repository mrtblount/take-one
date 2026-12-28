// What eight Pittsburgh meetings of February to June 2026 taught the reader, tested on made-up words.
// The council and its agenda are invented. Each rule has the cases it must refuse. Each rule was
// behind a switch while it was measured on meetings nobody may open (eval/README.md, 2026-12-28).

import { describe, expect, it } from "vitest";
import { readAnnouncement } from "../../convex/reader/announcement";
import { tryCall } from "../../convex/reader/calls";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Decision, Member, Reading, Word } from "../../convex/reader/index";
import { nameIndex } from "../../convex/reader/names";
import { tokenize } from "../../convex/reader/text";
import { answers, filesOf, votersOf } from "./helpers";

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
const allAye = "Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans, President. Aye.";
const passed = "The bill, having received the legally required number of votes, is passed finally.";
const next = "That moves us to Councilman Pat Baker presenting the Committee on Streets. Thank you.";
const parks = `${opening} ${parksReport} ${parksBills} ${ready}`;
const streets = `${streetsReport} ${streetsBills} ${ready}`;

const read = (text: string, lines: AgendaLine[] = agenda): Reading => readMeeting(say(text), roster, lines);
const votes = (reading: Reading) => reading.rollCalls.filter((rollCall) => rollCall.kind === "vote");
const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));
const voteOf = (decision: Decision, memberId: string) => decision.votes.find((vote) => vote.memberId === memberId);
const on = (reading: Reading, fileNumber: string) => reading.decisions.find((decision) => filesOf(decision).includes(fileNumber));
const PARKS = ["2031-0975", "2031-1180", "2031-1181"];
const STREETS = ["2031-0847", "2031-1190", "2031-1191"];

describe("the office in the clerk's call, written as “present”", () => {
  const heardAsPresent = "Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans, present. Aye.";

  it("is the office, and the answer is what follows, when another roll call of the meeting calls him “President”", () => {
    const reading = read(`${parks} ${allAye} 5 ayes. ${passed} ${next} ${streets} ${heardAsPresent} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS, STREETS]);
    expect(answers(votes(reading)[1])).toEqual(["adams=aye", "baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
    expect(votes(reading)[1].problems.some((problem) => problem.includes("is taken as the office in the clerk's call"))).toBe(true);
  });

  it("leaves the call unanswered when nothing follows it: he is not stated as “present”", () => {
    const reading = read(`${parks} ${allAye} 5 ayes. ${passed} ${next} ${streets} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans, present. 4 ayes, 0 nos. ${passed}`);
    expect(voteOf(reading.decisions[1], "evans")?.vote).not.toBe("present");
    // Both sides were counted and the count is complete without him.
    expect(voteOf(reading.decisions[1], "evans")).toMatchObject({ vote: "absent", settledBy: "count" });
  });

  it("refuses: no other roll call of the meeting calls him by that office", () => {
    const plain = allAye.replace("Mr. Evans, President. Aye.", "Mr. Evans? Aye.");
    const reading = read(`${parks.replace("Mr. Evans, President? Here.", "Mr. Evans? Here.")} ${plain} 5 ayes. ${passed} ${next} ${streets} ${heardAsPresent} 4 ayes. ${passed}`);
    // This rule has nothing to go on and says nothing.
    expect(votes(reading)[1].problems.some((problem) => problem.includes("is taken as the office in the clerk's call"))).toBe(false);
    // Until 2026-12-28 he was then stated as “present”. “Present” in a vote is no vote
    // (pittsburgh-after-the-ten.test.ts): four ayes were counted and four heard from the others, so
    // the “Aye” after it is not taken as a fifth, and his vote is blank.
    expect(voteOf(reading.decisions[1], "evans")?.vote).toBeNull();
    expect(votersOf(reading.decisions[1], "aye")).toEqual(["adams", "baker", "clark", "davis"]);
  });

  it("refuses: in the opening roll call “present” is an answer", () => {
    const reading = read(`Good morning. Would the clerk please take the roll? Mr. Adams? Here. Mr. Baker? Here. Ms. Clark? Here. Mr. Davis? Here. Mr. Evans, present. 5 members present. ${parksReport} ${parksBills} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(reading.rollCalls[0].kind).toBe("attendance");
    expect(reading.rollCalls[0].calls.find((call) => call.memberId === "evans")).toMatchObject({ answer: "present" });
  });
});

describe("“no” and a number after ayes said label first", () => {
  const davisSilent = "Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Mr. Evans, President. Aye.";
  const announced = (text: string) => readAnnouncement(tokenize(say(text)), nameIndex(roster), 0, 200)?.announcement;

  it("is the count of noes: “Ayes, 4. No, 0.” and “Aye four no zero.”", () => {
    expect(announced("Ayes, 4. No, 0. The bill is passed finally.")).toMatchObject({ ayes: 4, noes: 0, result: "passed" });
    expect(announced("Aye four no zero. The bill is passed finally.")).toMatchObject({ ayes: 4, noes: 0, result: "passed" });
    expect(announced("Ayes 4, noes 0. The bill is passed finally.")).toMatchObject({ ayes: 4, noes: 0, result: "passed" });
    const reading = read(`${parks} ${davisSilent} Ayes, 4. No, 0. ${passed}`);
    expect(reading.decisions[0]).toMatchObject({ announcedAyes: 4, announcedNoes: 0, result: "passed" });
    // Both sides counted and complete: the member called and not heard is absent.
    expect(voteOf(reading.decisions[0], "davis")).toMatchObject({ vote: "absent", settledBy: "count" });
  });

  it("refuses: “No” that is talk, with no number after it", () => {
    expect(announced("Ayes, 4. No, I think that is everything. The bill is passed finally.")).toMatchObject({ ayes: 4, noes: null });
  });

  it("refuses: ayes said number first do not make “No, 0” a count", () => {
    expect(announced("4 ayes. No, 0. The bill is passed finally.")).toMatchObject({ ayes: 4, noes: null });
  });
});

describe("two calls the speech model joined with “and”", () => {
  it("are two calls: “Mr. Davis and Mr. Evans, President. Aye.”", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis and Mr. Evans, President. Aye. 4 ayes, 0 nos. ${passed}`);
    expect(answers(votes(reading)[0])).toEqual(["adams=aye", "baker=aye", "clark=aye", "davis=-", "evans=aye"]);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(voteOf(reading.decisions[0], "davis")).toMatchObject({ vote: "absent", settledBy: "count" });
  });

  it("refuses: a name and “and” with no call after it", () => {
    const names = nameIndex(roster);
    const shape = (text: string) => {
      const words = say(text);
      return tryCall(tokenize(words), names, 0, words.length);
    };
    expect(shape("Mr. Davis and Mr. Evans, President.")).toMatchObject({ joined: true, calledAs: "Davis" });
    expect(shape("Mr. Davis and I spoke about this.")).toBeNull();
    expect(shape("Mr. Davis and Evans went home.")).toBeNull();
  });
});

describe("a count of both sides with no noes, where nobody says the result", () => {
  const moving = "Thank you. And finally, Councilman Pat Baker presenting the Committee on Streets.";

  it("is the result: five ayes of five seated and no noes carried", () => {
    const reading = read(`${parks} ${allAye} Ayes 5, noes 0. ${moving}`);
    expect(files(reading)).toEqual([PARKS]);
    expect(reading.decisions[0]).toMatchObject({ result: "passed", resultWords: "5 ayes, 0 noes", announcedAyes: 5, announcedNoes: 0 });
  });

  it("holds with one seated member not voting", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Mr. Evans, President. Aye. Ayes 4, noes 0. ${moving}`);
    expect(reading.decisions[0]).toMatchObject({ result: "passed", resultWords: "4 ayes, 0 noes" });
  });

  // Until the Oakland round of 2026-12-28 this was refused: only the ayes were counted. An Oakland clerk
  // counts the noes only when there are some ("With a vote of 8 ayes."), so the count of ayes carries
  // the motion when no member is a no and three quarters of the seated members are ayes.
  it("holds when only the ayes were counted, and no member said no", () => {
    const reading = read(`${parks} ${allAye} 5 ayes. ${moving}`);
    expect(reading.decisions[0]).toMatchObject({ result: "passed", resultWords: "5 ayes", announcedAyes: 5, announcedNoes: null });
  });

  it("refuses: only the ayes were counted, and a member said no", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker? No. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans, President. Aye. 4 ayes. ${moving}`);
    expect(reading.decisions[0]).toMatchObject({ result: null, announcedAyes: 4, announcedNoes: null });
  });

  it("refuses: a no was counted", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker? No. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans, President. Aye. Ayes 4, noes 1. ${moving}`);
    expect(reading.decisions[0]).toMatchObject({ result: null, announcedAyes: 4, announcedNoes: 1 });
  });

  it("refuses: fewer than three quarters of the seated members voted aye", () => {
    const reading = read(`${parks} Mr. Adams? Aye. Mr. Baker? Ms. Clark? Aye. Mr. Davis? Mr. Evans, President. Aye. Ayes 3, noes 0. ${moving}`);
    expect(reading.decisions[0]).toMatchObject({ result: null, announcedAyes: 3, announcedNoes: 0 });
  });

  it("changes nothing when a result is said", () => {
    const reading = read(`${parks} ${allAye} Ayes 5, noes 0. ${passed}`);
    expect(reading.decisions[0]).toMatchObject({ result: "passed", resultWords: "is passed" });
  });
});

describe("a bill that is the subject of a result said before the roll is asked for", () => {
  const amended = "Councilwoman Clark. I would like to make a motion to amend Bill 1181 with the copy in front of members. Second. Any discussion? Seeing none, all those in favor say aye. Aye. Any opposed? Bill 1181 has been amended. Any further discussion on the bills? If not, the bills are now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Would the clerk please take the roll?";
  const heard = `${opening} ${parksReport} ${parksBills} You have heard the reading and title of the bills. Is there any discussion?`;

  it("closes a vote by voice; the roll call is on the bills read out", () => {
    const reading = read(`${heard} ${amended} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
  });

  // The words that introduce a roll call reach back some sixty words. These two put a bill inside them.
  const shortReady = "Seeing none, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Will the clerk please take the roll";

  it("refuses: a bill the words before the roll call name as what it is on", () => {
    const reading = read(`${opening} ${parksReport} ${parksBills} ${shortReady} on Bill 1181? ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-1181"]]);
  });

  it("refuses: a motion is not a result (“I move that Bill 1181 be adopted”)", () => {
    const reading = read(`${opening} ${parksReport} ${parksBills} I move that Bill 1181 be adopted. Second. ${shortReady}? ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-1181"]]);
  });
});

describe("the clerk's count bill by bill, and a member's answer in the first person", () => {
  // The recording is poor where the second bill is read: its number is not in the transcript.
  const lost = `${opening} ${streetsReport} Bill 847, resolution renewing the contract for vehicle towing. Resolution setting fees for the launch. And Bill 1191, resolution accepting a donation of park benches. ${ready}`;
  const evansAbstains = "Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans, President. I have to abstain on Bill 847. Aye on all other bills.";

  it("the last member called answers “I have to abstain on Bill 847. Aye on all other bills.”", () => {
    const reading = read(`${opening} ${streets} ${evansAbstains} 5 ayes on Bills 1190, 1191. 4 ayes, 1 abstention on Bill 847. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847"], ["2031-1190", "2031-1191"]]);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "abstain", settledBy: "exception" });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "baker", "clark", "davis"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
    // "1 abstention on Bill 847" counts the abstention he stated himself: nothing is in doubt.
    expect(votes(reading)[0].partialNotes ?? []).toEqual([]);
    expect(reading.decisions[0]).toMatchObject({ announcedAyes: 4, result: "passed" });
    expect(reading.decisions[1]).toMatchObject({ announcedAyes: 5, checks: { matchesAnnouncement: true } });
  });

  it("a member in the middle of the roll answers the same way", () => {
    const reading = read(`${opening} ${streets} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? I will be voting no on 847. Aye on all other bills. Mr. Davis? Aye. Mr. Evans, President. Aye. So on Bill 847, 4 ayes, 1 no. All other bills, 5 ayes. ${passed}`);
    expect(votersOf(on(reading, "2031-0847") as Decision, "no")).toEqual(["clark"]);
    expect(votersOf(on(reading, "2031-1190") as Decision, "aye")).toEqual(everyone);
  });

  it("the bills the clerk counts are the bills of the vote: one whose number was not heard is added", () => {
    const reading = read(`${lost} ${evansAbstains} 5 ayes on Bills 1190, 1191. 4 ayes, 1 abstention on Bill 847. ${passed}`);
    expect(files(reading).flat().sort()).toEqual(STREETS);
    expect(votersOf(on(reading, "2031-1190") as Decision, "aye")).toEqual(everyone);
    expect(votes(reading)[0].problems.some((problem) => problem.includes("named in the clerk's count bill by bill"))).toBe(true);
  });

  it("refuses: with a count for “all other bills” the clerk has not named them all", () => {
    const reading = read(`${lost} ${evansAbstains} 4 ayes, 1 abstention on Bill 847. All other bills, 5 ayes. ${passed}`);
    expect(files(reading).flat()).not.toContain("2031-1190");
    expect(files(reading).flat().sort()).toEqual(["2031-0847", "2031-1191"]);
  });

  it("refuses: a bill counted that stands in another committee's group", () => {
    const reading = read(`${lost} ${evansAbstains} 5 ayes on Bills 975, 1191. 4 ayes, 1 abstention on Bill 847. ${passed}`);
    expect(files(reading).flat()).not.toContain("2031-0975");
    expect(files(reading).flat()).not.toContain("2031-1190");
  });

  it("refuses: first-person talk that is not an answer on a bill", () => {
    const reading = read(`${opening} ${streets} Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Aye. Mr. Evans, President. I have a question about Bill 847 for the clerk. 4 ayes. ${passed}`);
    expect(reading.decisions.every((decision) => voteOf(decision, "evans")?.vote !== "abstain")).toBe(true);
    expect(files(reading)).toEqual([STREETS]);
  });
});

describe("a bill sent back between its reading and the roll call", () => {
  const heard = `${opening} ${parksReport} ${parksBills} You have heard the reading and title of the bills. Is there any discussion on the bill?`;
  const toTheRoll =
    "Thank you, Councilwoman. Is there any further discussion on the bills before us this morning? Seeing no further discussion, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Would the clerk please take the roll?";

  it("is not voted on: “motioning to recommit Bill 2031-1180 … Bill 1180 will be on tomorrow's standing committee agenda”", () => {
    const reading = read(`${heard} Councilwoman Clark. Thank you. I am motioning to recommit Bill 2031-1180 so it reappears on standing committee. Second. All those in favor say aye. Aye. Any opposed? Bill 1180 will be on tomorrow's standing committee agenda. ${toTheRoll} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0975", "2031-1181"]]);
    expect(votes(reading)[0].problems.some((problem) => problem.includes("2031-1180 was sent back or put off before the roll call"))).toBe(true);
  });

  it("is not voted on when it is held: “a motion to hold Bill 1180 for one week … Bill 1180 is held”", () => {
    const reading = read(`${heard} I would like to make a motion to hold Bill 1180 for one week. Second. All those in favor say aye. Aye. Bill 1180 is held. Thank you, Councilman. ${toTheRoll} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0975", "2031-1181"]]);
  });

  it("known, not fixed: said in the sentence just before the roll is asked for, the bill sent back is taken as what the roll call is on", () => {
    // The words that introduce a roll call reach back some sixty words, and a bill named in them is
    // what the roll call is on. "Bill 1180 is held." standing there makes the held bill the one bill
    // stated, and the two that passed are lost. No studied meeting has it. A candidate for a switch.
    const reading = read(`${heard} I would like to make a motion to hold Bill 1180 for one week. Second. All those in favor say aye. Aye. Bill 1180 is held. ${toTheRoll} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-1180"]]);
  });

  it("refuses: the motion to hold it failed", () => {
    const reading = read(`${heard} I would like to make a motion to hold Bill 1180 for one week. Second. All those in favor say aye. Aye. Opposed? No. The motion fails. ${toTheRoll} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
  });

  it("refuses: a bill that is only spoken of", () => {
    const reading = read(`${heard} I want to thank the sponsor of Bill 1180 for the work that went into it. ${toTheRoll} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
  });
});

describe("papers presented are not a batch, and a stray bill is not the committee's", () => {
  const finalVoteToday =
    "This one requires a final vote today, because the term on the board begins before our next regular meeting, and so with the consent of the members we will take it up now and not send it to committee. Is there any discussion? Seeing none, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Would the clerk please take the roll?";

  it("a roll call taken among the papers is on the bill read last, not on the list", () => {
    const reading = read(`${opening} ${papers} ${finalVoteToday} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-1303"]]);
  });

  it("papers, then one bill of a committee heard without its title: the batch is that committee's", () => {
    const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
    const reading = read(`${opening} ${papers} ${toReports} ${unheard} Bill 975. ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0975"]]);
  });

  it("a bill of the papers read in the middle of a committee's bills is a misreading, and is left out", () => {
    const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
    const misread = parksBills.replace("Bill 1180, resolution accepting a grant for library roof repairs.", "Bill 1302, ordinance supplementing the parking code for the Wharf District.");
    const reading = read(`${opening} ${papers} ${toReports} ${unheard} ${misread} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0975", "2031-1181"]]);
  });

  it("known, not fixed: a bill of the papers read last among a committee's bills leaves the roll call tied to nothing", () => {
    // The stray is left out of the batch, and then stands as "another item named after" it, which by
    // an older rule means the words do not say what the roll call is on. Nothing wrong is stated; the
    // committee's two bills are lost. A candidate for a switch, to be measured where nobody has looked.
    const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
    const misread = parksBills.replace("And Bill 1181, ordinance vacating the alley behind Juniper Street.", "And Bill 1302, ordinance supplementing the parking code for the Wharf District.");
    const reading = read(`${opening} ${papers} ${toReports} ${unheard} ${misread} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([]);
    expect(votes(reading)[0].problems).toContain("Another item was named after the one taken up before this roll call, and the words do not say which the roll call is on.");
  });

  it("refuses: an agenda with no committee's report says nothing about which bills are papers", () => {
    const plain = agenda.filter((line) => line.matterType !== "Report");
    const reading = read(`${opening} ${papers} ${finalVoteToday} ${allAye} 5 ayes. ${passed}`, plain);
    expect(files(reading)).toEqual([["2031-1301", "2031-1302", "2031-1303"]]);
  });
});
