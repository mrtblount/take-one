// What two Pittsburgh meetings opened on 2026-12-28 (12131 and 12124) taught the reader, tested on
// made-up words: a roll call in which no name can be read, a bill number said without its leading
// zeros, a bill that follows the tail of the clerk's formula for a committee's report, calls the
// spelling does not settle taking their places in the calling order, and a count stated for a list
// of bills. The council and its agenda here are invented. Each rule has the cases it must refuse.

import { describe, expect, it } from "vitest";
import { findRollCalls, readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Reading, Word } from "../../convex/reader/index";
import { NO_NAMES } from "../../convex/reader/rollcalls";
import { answers, filesOf, votersOf } from "./helpers";

const roster: Member[] = ["Adams", "Baker", "Clark", "Davis", "Evans"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));
const everyone = roster.map((member) => member.id);

// An agenda that does not number its items: committees, each with its report and the bills it presents.
const agenda: AgendaLine[] = [
  { id: "h0", order: 1, agendaNumber: null, fileNumber: null, title: "REPORTS OF COMMITTEE - FINAL ACTION", matterType: null },
  { id: "h1", order: 2, agendaNumber: null, fileNumber: null, title: "COUNCILWOMAN PAT ADAMS PRESENTS COMMITTEE ON PARKS", matterType: null },
  { id: "parks", order: 3, agendaNumber: null, fileNumber: "2031-1201", title: "Report of the Committee on Parks for May 5, 2031 with an Affirmative Recommendation", matterType: "Report" },
  { id: "boats", order: 4, agendaNumber: null, fileNumber: "2031-0975", title: "Resolution authorizing the purchase of two rescue boats for the harbor patrol", matterType: "Resolution" },
  { id: "roof", order: 5, agendaNumber: null, fileNumber: "2031-1180", title: "Resolution accepting a grant for library roof repairs", matterType: "Resolution" },
  { id: "alley", order: 6, agendaNumber: null, fileNumber: "2031-1181", title: "Ordinance vacating the alley behind Juniper Street", matterType: "Ordinance" },
  { id: "h2", order: 7, agendaNumber: null, fileNumber: null, title: "COUNCILMAN PAT BAKER PRESENTS COMMITTEE ON STREETS", matterType: null },
  { id: "streets", order: 8, agendaNumber: null, fileNumber: "2031-1202", title: "Report of the Committee on Streets for May 5, 2031 with an Affirmative Recommendation", matterType: "Report" },
  { id: "towing", order: 9, agendaNumber: null, fileNumber: "2031-0847", title: "Resolution renewing the contract for vehicle towing", matterType: "Resolution" },
  { id: "launch", order: 10, agendaNumber: null, fileNumber: "2031-1190", title: "Resolution setting fees for the municipal boat launch", matterType: "Resolution" },
  { id: "benches", order: 11, agendaNumber: null, fileNumber: "2031-1191", title: "Resolution accepting a donation of park benches", matterType: "Resolution" },
];

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

const opening = "Good morning. Would the clerk please take the roll? Mr. Adams? Here. Mr. Baker? Here. Ms. Clark? Here. Mr. Davis? Here. Ms. Evans? Here. 5 members present.";
const parksReport = "Councilwoman Pat Adams presents Bill 1201, Report of the Committee on Parks for May 5th, 2031, with an affirmative recommendation.";
const parksBills =
  "Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, resolution accepting a grant for library roof repairs. And Bill 1181, ordinance vacating the alley behind Juniper Street.";
const streetsRead =
  "Councilman Pat Baker presents Bill 1202, Report of the Committee on Streets for May 5th, 2031, with an affirmative recommendation. Bill 847, resolution renewing the contract for vehicle towing. Bill 1190, resolution setting fees for the municipal boat launch. And Bill 1191, resolution accepting a donation of park benches.";
const ready =
  "You have heard the reading and title of the bills. Is there any discussion? Seeing none, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Will the clerk please take the roll?";
const allAye = "Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Aye. Ms. Evans? Aye.";
const passed = "The bill, having received the legally required number of votes, is passed finally.";
const next = "That moves us to Councilman Pat Baker presenting the Committee on Streets. Thank you.";

const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
const votes = (reading: Reading) => reading.rollCalls.filter((rollCall) => rollCall.kind === "vote");
const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));

describe("a roll call in which no name can be read", () => {
  const parks = `${parksReport} ${parksBills} ${ready}`;
  const streets = `${streetsRead} ${ready} ${allAye} 5 ayes. ${passed}`;

  it("is a decision with its result and no votes: the roll asked for, bare answers, the result announced", () => {
    const reading = read(`${opening} ${parks} Aye. Aye. Aye. President, aye. 4 ayes. ${passed} ${next} ${streets}`);
    expect(votes(reading)).toHaveLength(2);
    const [unnamed] = votes(reading);
    expect(unnamed.calls).toEqual([]);
    expect(unnamed.problems).toContain(NO_NAMES);
    expect(unnamed.announcement).toMatchObject({ ayes: 4, result: "passed" });
    expect(files(reading)).toEqual([
      ["2031-0975", "2031-1180", "2031-1181"],
      ["2031-0847", "2031-1190", "2031-1191"],
    ]);
    // Four ayes of five seated: one member did not vote aye, and no name says which. Everyone is blank,
    // and nobody is printed absent for not being named.
    expect(reading.decisions[0].result).toBe("passed");
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(reading.decisions[0].votes[0].blankReason).toContain("No name could be read in this roll call, so the answers heard in it cannot be given to any member. The clerk announced 4 ayes, which does not say whose they were.");
    // The roll call after it is read as if the one with no names said nothing about anyone.
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("is found with no count as well, and still states no vote", () => {
    const reading = read(`${opening} ${parks} Aye. Aye. Hi. Aye. ${passed} ${next} ${streets}`);
    expect(files(reading)[0]).toEqual(["2031-0975", "2031-1180", "2031-1181"]);
    expect(reading.decisions[0].result).toBe("passed");
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(reading.decisions[0].votes[0].blankReason).toContain("cannot be given to any member. No count was announced either.");
  });

  it("states every vote only when the count needs every seated member", () => {
    const reading = read(`${opening} ${parks} Aye. Aye. 5 ayes. ${passed}`);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
    expect(reading.decisions[0].votes.every((vote) => vote.settledBy === "count")).toBe(true);
  });

  it("does not take the next bills' roll call for its own: each roll call keeps its committee", () => {
    // With no count, nothing but the roll call itself marks where the first vote ended.
    const reading = read(`${opening} ${parks} Aye. Aye. Aye. ${passed} ${next} ${streets}`);
    expect(files(reading)).toEqual([
      ["2031-0975", "2031-1180", "2031-1181"],
      ["2031-0847", "2031-1190", "2031-1191"],
    ]);
  });

  it("is found when no answer at all is heard, as long as a count of votes is announced", () => {
    const reading = read(`${opening} ${parks} 4 ayes. ${passed}`);
    expect(votes(reading)).toHaveLength(1);
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
  });

  it("refuses: the roll asked for and a result with neither an answer nor a count between them", () => {
    expect(votes(read(`${opening} ${parks} ${passed}`))).toHaveLength(0);
  });

  it("refuses: answers and no result announced", () => {
    expect(votes(read(`${opening} ${parks} Aye. Aye. Aye. Thank you. ${next}`))).toHaveLength(0);
    // A count alone is not a result either: nothing would be stated at all.
    expect(read(`${opening} ${parks} Aye. Aye. Aye. 4 ayes. ${next}`).decisions).toEqual([]);
  });

  it("refuses: other talk between the answers and the result", () => {
    const reading = read(`${opening} ${parks} Aye. Aye. I think we have lost the clerk's microphone again. ${passed}`);
    expect(votes(reading)).toHaveLength(0);
  });

  it("refuses: answers that come with names it cannot place are not bare answers", () => {
    // Two names the roster does not have, each with its answer in the same sentence.
    const reading = read(`${opening} ${parks} Quill, aye. Tully, aye. 4 ayes. ${passed}`);
    expect(votes(reading)).toHaveLength(0);
  });

  it("refuses: a vote by voice, where nobody asks for the roll", () => {
    const reading = read(`${opening} ${parksReport} ${parksBills} There is a motion to amend. All those in favor say aye. Aye. Any opposed? The bill has been amended.`);
    expect(votes(reading)).toHaveLength(0);
  });

  it("refuses: the opening roll call with no names is attendance, not a vote", () => {
    const rollCalls = findRollCalls(say(`Good morning. Would the clerk please take the roll? Here. Here. Here. 5 members present. ${parks} ${allAye} 5 ayes. ${passed}`), roster);
    expect(rollCalls.map((rollCall) => rollCall.kind)).toEqual(["vote"]);
  });

  it("refuses: attendance with no names, even when something is approved straight after it", () => {
    const start = "Good morning. Would the clerk please take the roll? Here. Here. Here. 5 members present. The minutes are approved.";
    const rollCalls = findRollCalls(say(`${start} ${parks} ${allAye} 5 ayes. ${passed}`), roster);
    expect(rollCalls.map((rollCall) => [rollCall.kind, rollCall.calls.length])).toEqual([["vote", 5]]);
    // Nor with ayes for answers and a count of members present.
    const odd = "Good morning. Would the clerk please take the roll? Aye. Aye. Aye. 5 members present. The minutes are approved.";
    expect(findRollCalls(say(`${odd} ${parks} ${allAye} 5 ayes. ${passed}`), roster)).toHaveLength(1);
  });

  it("leaves a roll call with names exactly as it was", () => {
    const reading = read(`${opening} ${parks} ${allAye} 5 ayes. ${passed}`);
    expect(votes(reading)).toHaveLength(1);
    expect(votes(reading)[0].problems).not.toContain(NO_NAMES);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });
});

describe("a bill number said without its leading zeros", () => {
  const streets = `${opening} ${streetsRead} ${ready}`;

  it("names the one file that ends in it: “Bill 847” is 2031-0847", () => {
    const reading = read(`${streets} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847", "2031-1190", "2031-1191"]]);
  });

  it("is read in a member's own answer and in the count for that bill", () => {
    const calls = "Mr. Adams? Aye. Mr. Baker? No on 847. Aye on all other bills. Ms. Clark? Aye. Mr. Davis? No on 847. Aye on all other bills. Ms. Evans? Aye.";
    const reading = read(`${streets} ${calls} On Bill 847, 3 ayes, 2 nos. All other bills, 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847"], ["2031-1190", "2031-1191"]]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["baker", "davis"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "clark", "evans"]);
    expect(reading.decisions[0]).toMatchObject({ announcedAyes: 3, announcedNoes: 2 });
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("refuses: the number of a resolution already enacted, which is not introduced as a bill", () => {
    // "Resolution 847 of 2029" is another numbering. Only the two bills named as bills are voted on.
    const read847 = streetsRead.replace("Bill 847, resolution renewing the contract for vehicle towing.", "Resolution 847 of 2029, as amended, stays in force.");
    const reading = read(`${opening} ${read847} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-1190", "2031-1191"]]);
  });

  it("refuses: two files on the agenda end in the same number", () => {
    const twice: AgendaLine[] = [...agenda, { id: "old", order: 12, agendaNumber: null, fileNumber: "2030-0847", title: "Resolution naming a bridge", matterType: "Resolution" }];
    const reading = readMeeting(say(`${streets} ${allAye} 5 ayes. ${passed}`), roster, twice);
    expect(files(reading)).toEqual([["2031-1190", "2031-1191"]]);
  });

  it("refuses: an agenda that numbers its items, where “847” may be item 8.47 as it was written down", () => {
    const numbered = agenda.map((line, index) => (line.fileNumber ? { ...line, agendaNumber: `8.${40 + index}` } : line));
    const reading = readMeeting(say(`${streets} ${allAye} 5 ayes. ${passed}`), roster, numbered);
    expect(files(reading).flat()).not.toContain("2031-0847");
  });

  it("refuses: a short number nobody calls a bill", () => {
    // "847" opens a sentence with no word before it that says what it is.
    const bare = streetsRead.replace("Bill 847, resolution", "847, resolution");
    const reading = read(`${opening} ${bare} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-1190", "2031-1191"]]);
  });
});

describe("a bill read straight after the report formula, where the speech model ended the sentence early", () => {
  it("still opens what is read: “...for May 5th, 2031. With an affirmative recommendation, Bill 975, ...”", () => {
    const early = "Councilwoman Pat Adams presents Bill 1201, Report of the Committee on Parks for May 5th, 2031. With an affirmative recommendation, Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, resolution accepting a grant for library roof repairs. And Bill 1181, ordinance vacating the alley behind Juniper Street.";
    const reading = read(`${opening} ${early} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0975", "2031-1180", "2031-1181"]]);
  });

  it("refuses: a bill named in the middle of somebody's remarks", () => {
    const remark = "Councilwoman Pat Adams presents Bill 1201, Report of the Committee on Parks for May 5th, 2031, with an affirmative recommendation. With regard to Bill 975 we had a very productive meeting yesterday. Bill 1180, resolution accepting a grant for library roof repairs. And Bill 1181, ordinance vacating the alley behind Juniper Street.";
    const reading = read(`${opening} ${remark} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-1180", "2031-1181"]]);
  });
});

describe("calls the spelling does not settle, in a row, where the calling order has as many members due", () => {
  const streets = `${streetsRead} ${ready}`;
  const rest = "Ms. Clark? Aye. Mr. Davis? Aye. Ms. Evans? Aye.";
  const firstVote = (reading: Reading) => votes(reading)[0];

  it("two titled calls, each answered, are the two members due before the next name", () => {
    // "Mr. Chairman?" is how a speech model may write a surname; an honorific and an office word with
    // an answer straight after it is a call.
    const reading = read(`${opening} ${streets} Mr. Chairman? Aye. Mr. Ronco? Aye. ${rest} ${passed}`);
    expect(answers(firstVote(reading))).toEqual(["adams=aye", "baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
    expect(firstVote(reading).calls.slice(0, 2).map((call) => call.matchedBy)).toEqual(["position", "position"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });

  it("an answer straight after the roll is asked for is the first call, whose name was not heard", () => {
    const reading = read(`${opening} ${streets} Aye. Ronco? Aye. ${rest} ${passed}`);
    expect(answers(firstVote(reading))).toEqual(["adams=aye", "baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
    expect(firstVote(reading).problems.some((problem) => problem.includes("had no name before it; by the calling order it is Adams's"))).toBe(true);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });

  it("one such answer before a name that is read is the one member due before it", () => {
    const reading = read(`${opening} ${streets} Aye. Mr. Baker? Aye. ${rest} ${passed}`);
    expect(answers(firstVote(reading))).toEqual(["adams=aye", "baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
    expect(firstVote(reading).calls[0]).toMatchObject({ memberId: "adams", matchedBy: "position", calledAs: "" });
    // And not when that member did not answer the roll call before: he is not assumed to be there.
    const withoutAdams = opening.replace("Mr. Adams? Here.", "Mr. Adams?").replace("5 members present", "4 members present");
    const second = read(`${withoutAdams} ${streets} Aye. Mr. Baker? Aye. ${rest} ${passed}`);
    expect(votersOf(second.decisions[0], "aye")).toEqual(["baker", "clark", "davis", "evans"]);
    expect(votersOf(second.decisions[0], null)).toEqual(["adams"]);
  });

  it("refuses: an answer with no name is given no place when the member due there has not been answering", () => {
    // Adams did not answer the opening roll call, and this is the only vote: nothing shows he is there.
    const withoutAdams = opening.replace("Mr. Adams? Here.", "Mr. Adams?").replace("5 members present", "4 members present");
    const reading = read(`${withoutAdams} ${streets} Aye. Ronco? Aye. ${rest} ${passed}`);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["clark", "davis", "evans"]);
    expect(votersOf(reading.decisions[0], null)).toEqual(["adams", "baker"]);
  });

  it("refuses: one call for two places", () => {
    const reading = read(`${opening} ${streets} Mr. Ronco? Aye. ${rest} ${passed}`);
    expect(answers(firstVote(reading))[0]).toBe("?Ronco=aye");
    expect(votersOf(reading.decisions[0], null)).toEqual(["adams", "baker"]);
  });

  it("refuses: three calls for two places", () => {
    const reading = read(`${opening} ${streets} Mr. Chairman? Aye. Mr. Ronco? Aye. Mr. Tully? Aye. ${rest} ${passed}`);
    expect(answers(firstVote(reading)).slice(0, 3)).toEqual(["?Chairman=aye", "?Ronco=aye", "?Tully=aye"]);
    expect(votersOf(reading.decisions[0], null)).toEqual(["adams", "baker"]);
  });

  it("refuses: the same unreadable name twice, which is one member called again", () => {
    const reading = read(`${opening} ${streets} Mr. Ronco? Aye. Mr. Ronco? Aye. ${rest} ${passed}`);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["clark", "davis", "evans"]);
    expect(votersOf(reading.decisions[0], null)).toEqual(["adams", "baker"]);
  });

  it("refuses: an answer before the first name that does not follow the request for the roll", () => {
    const reading = read(`${opening} ${streets} Thank you. Aye. Ronco? Aye. ${rest} ${passed}`);
    expect(answers(firstVote(reading))[0]).toBe("?Ronco=aye");
    expect(votersOf(reading.decisions[0], null)).toEqual(["adams", "baker"]);
  });

  it("refuses: “Mr. Chairman?” with no answer after it is somebody speaking to the chair, not a call", () => {
    const reading = read(`${opening} ${streets} ${allAye} Mr. Chairman? I have a question about the next committee. 5 ayes. ${passed}`);
    expect(answers(firstVote(reading))).toEqual(["adams=aye", "baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
  });
});

describe("a count stated for a list of bills", () => {
  const streets = `${opening} ${streetsRead} ${ready}`;
  // Clark's name is not heard in this roll call.
  const calls = "Mr. Adams? Aye. Mr. Baker? No on 847. Aye on all other bills. Mr. Davis? No on 847. Aye on all other bills. Ms. Evans? Aye.";

  it("is the count of each bill listed: “And on bills 1190 and 1191, 5 ayes.”", () => {
    const reading = read(`${streets} ${calls} So on Bill 847, 3 ayes, 2 nos. And on bills 1190 and 1191, 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847"], ["2031-1190", "2031-1191"]]);
    expect(reading.decisions[1]).toMatchObject({ announcedAyes: 5, checks: { matchesAnnouncement: true } });
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
    expect(reading.decisions[1].votes.filter((vote) => vote.settledBy === "count").map((vote) => vote.memberId)).toEqual(["clark"]);
    // Bill 847 has its own count, as before.
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "clark", "evans"]);
  });

  it("refuses: the list leaves out one of the bills decided together", () => {
    const reading = read(`${streets} ${calls} So on Bill 847, 3 ayes, 2 nos. And on bill 1190, 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847"], ["2031-1190", "2031-1191"]]);
    expect(reading.decisions[1].announcedAyes).toBeNull();
    expect(votersOf(reading.decisions[1], null)).toEqual(["clark"]);
  });

  it("refuses: the bills decided together were given different counts", () => {
    const reading = read(`${streets} ${calls} So on Bill 847, 3 ayes, 2 nos. On Bill 1190, 5 ayes. On Bill 1191, 4 ayes. ${passed}`);
    expect(reading.decisions[1].announcedAyes).toBeNull();
    expect(votersOf(reading.decisions[1], null)).toEqual(["clark"]);
  });
});
