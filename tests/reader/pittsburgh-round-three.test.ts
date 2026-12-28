// What Pittsburgh's four locked meetings taught the reader once they were opened (2026-12-28), tested
// on made-up words: the bills a committee presents are the agenda's own group, a reading that breaks
// off and starts again, a roll call whose ayes are written "I", a count that names its bill after it,
// and a member called and not heard when both sides are counted aloud. The council and its agenda are
// invented. Each rule has the cases it must refuse.

import { describe, expect, it } from "vitest";
import { readAnnouncement } from "../../convex/reader/announcement";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Reading, Word } from "../../convex/reader/index";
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

const opening = "Good morning. Would the clerk please take the roll? Mr. Adams? Here. Mr. Baker? Here. Ms. Clark? Here. Mr. Davis? Here. Ms. Evans? Here. 5 members present.";
const papers =
  "Our next order of business is presentation of papers. Councilman Pat Davis presents Bill 1301, resolution providing for a new fire engine for the Hilltop station. Bill 1302, ordinance supplementing the parking code for the Wharf District. And Bill 1303, resolution appointing Dana Whitlock to the Library Board. Our next order of business is reports of committee for final action.";
const parksReport = "Councilwoman Pat Adams presents Bill 1201, Report of the Committee on Parks for May 5th, 2031, with an affirmative recommendation.";
const parksBills =
  "Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, resolution accepting a grant for library roof repairs. And Bill 1181, ordinance vacating the alley behind Juniper Street.";
const streetsRead =
  "Councilman Pat Baker presents Bill 1202, Report of the Committee on Streets for May 5th, 2031, with an affirmative recommendation. Bill 847, resolution renewing the contract for vehicle towing. Bill 1190, resolution setting fees for the municipal boat launch. And Bill 1191, resolution accepting a donation of park benches.";
const ready =
  "You have heard the reading and title of the bills. Is there any discussion? Seeing none, the bill is now ready for final action. All in favor of the passage of the bill will vote aye when their name is called. Those opposed will vote no. Will the clerk please take the roll?";
const allAye = "Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? Aye. Mr. Davis? Aye. Ms. Evans? Aye.";
const passed = "The bill, having received the legally required number of votes, is passed finally.";

const read = (text: string, lines: AgendaLine[] = agenda): Reading => readMeeting(say(text), roster, lines);
const votes = (reading: Reading) => reading.rollCalls.filter((rollCall) => rollCall.kind === "vote");
const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));
const PARKS = ["2031-0975", "2031-1180", "2031-1181"];

describe("the bills a committee presents are the group the agenda lists with its report", () => {
  it("when the report's number is said with no “Bill”, the papers read before it are still not voted on", () => {
    // "presents the 1201, report of…": nothing says 1201 is a number of the agenda, so the report is
    // not heard. The three papers were read and referred; the agenda lists them in another part.
    const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
    const reading = read(`${opening} ${papers} ${unheard} ${parksBills} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
  });

  it("holds for a committee with one bill", () => {
    const unheard = parksReport.replace("presents Bill 1201,", "presents 1201,");
    const reading = read(`${opening} ${papers} ${unheard} Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0975"]]);
  });

  it("changes nothing when the report is heard", () => {
    const reading = read(`${opening} ${papers} ${parksReport} ${parksBills} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
  });

  it("does not put another committee's bills under this roll call when that committee's own roll call was not found", () => {
    // Parks is read, report and all, and no roll call on it is in the transcript. Streets follows, its
    // report said with no "Bill". The one roll call found is on the Streets bills alone.
    const streetsUnheard = streetsRead.replace("presents Bill 1202,", "presents the 1202,");
    const reading = read(`${opening} ${papers} ${parksReport} ${parksBills} That moves us to Councilman Pat Baker presenting the Committee on Streets. ${streetsUnheard} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847", "2031-1190", "2031-1191"]]);
  });

  it("leaves out one stray bill inside the committee's own reading", () => {
    // A bill of another part of the agenda named once among the committee's bills: a number or a title
    // misread, since the agenda lists every bill a committee presents under that committee. Until the
    // round of February to June 2026 it was left in, and one such bill was stated with no vote behind it.
    const stray = parksBills.replace("Bill 1180, resolution accepting a grant for library roof repairs.", "Bill 1302, ordinance supplementing the parking code for the Wharf District. Bill 1180, resolution accepting a grant for library roof repairs.");
    const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
    const reading = read(`${opening} ${papers} ${unheard} ${stray} ${ready} ${allAye} 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([PARKS]);
  });

  it("refuses: an agenda with no committee report says nothing about where a list begins", () => {
    // The same lines with the two reports taken out: every bill read in the run is listed, as before.
    const plain = agenda.filter((line) => line.matterType !== "Report");
    const unheard = parksReport.replace("presents Bill 1201,", "presents the 1201,");
    const reading = read(`${opening} ${papers} ${unheard} ${parksBills} ${ready} ${allAye} 5 ayes. ${passed}`, plain);
    expect(files(reading)).toEqual([["2031-1301", "2031-1302", "2031-1303", ...PARKS]]);
  });
});

describe("a reading that breaks off and starts again", () => {
  const through = (bills: string) => read(`${opening} ${parksReport} ${bills} ${ready} ${allAye} 5 ayes. ${passed}`);

  it("a number put right takes the place of the one misread: “Bill 1180, …— I'm sorry, Bill 1181, …”", () => {
    const reading = through("Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, ordinance vacating the— I'm sorry, Bill 1181, ordinance vacating the alley behind Juniper Street.");
    expect(files(reading)).toEqual([["2031-0975", "2031-1181"]]);
  });

  it("a bill named after a false start is read: “Ordinance vacating the— or Bill 1181, …”", () => {
    const reading = through("Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, resolution accepting a grant for library roof repairs. Ordinance vacating the— or Bill 1181, ordinance vacating the alley behind Juniper Street.");
    expect(files(reading)).toEqual([PARKS]);
  });

  it("refuses: a new start that only joins on (“or”) takes nothing back", () => {
    const reading = through("Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, resolution accepting a grant for library roof— or Bill 1181, ordinance vacating the alley behind Juniper Street.");
    expect(files(reading)).toEqual([PARKS]);
  });

  it("refuses: other words between the break and the number", () => {
    // "…— well, as for Bill 1181 we should wait": somebody's remark, not a bill read out.
    const reading = through("Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, resolution accepting a grant for library roof repairs. I think that— well, as for Bill 1181 we should wait.");
    expect(files(reading).flat()).not.toContain("2031-1181");
  });

  it("refuses: the number after the break has no “Bill” before it", () => {
    const reading = through("Bill 975, resolution authorizing the purchase of two rescue boats for the harbor patrol. Bill 1180, resolution accepting a grant for library roof repairs. Ordinance vacating the— 1181, ordinance vacating the alley behind Juniper Street.");
    expect(files(reading).flat()).not.toContain("2031-1181");
  });
});

describe("a roll call whose ayes the speech model wrote as “I”", () => {
  const streets = `${opening} ${streetsRead} ${ready}`;

  it("is known by names with “I” in the same sentence, three of them or more", () => {
    const reading = read(`${streets} Mr. Adams, I. Mr. Baker, I. Ms. Clark, I. Mr. Davis, I. Ms. Evans, I. 5 ayes. ${passed}`);
    expect(votes(reading)).toHaveLength(1);
    expect(answers(votes(reading)[0])).toEqual(["adams=aye", "baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
  });

  it("reads a member's answer on one bill after a comma: “Ms. Clark, no on 847, and aye on the others.”", () => {
    const reading = read(`${streets} Mr. Adams, I. Mr. Baker, I. Ms. Clark, no on 847, and aye on the others. Mr. Davis, I. Ms. Evans, I. So on Bill 847, 4 ayes, 1 no. All other bills, 5 ayes. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847"], ["2031-1190", "2031-1191"]]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["clark"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "baker", "davis", "evans"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("refuses: two such names are not a roll call", () => {
    const reading = read(`${streets} Mr. Adams, I. Mr. Baker, I. 5 ayes. ${passed}`);
    expect(votes(reading)).toHaveLength(0);
  });

  it("refuses: “yeah” after a name is talk, and does not make a roll call", () => {
    const reading = read(`${streets} Mr. Adams, yeah. Mr. Baker, yeah. Ms. Clark, yeah. Mr. Davis, yeah. Ms. Evans, yeah. The meeting is adjourned.`);
    expect(votes(reading)).toHaveLength(0);
  });

  it("refuses: “I.” by itself after a name does not make a roll call", () => {
    const reading = read(`${streets} Mr. Adams? I. Mr. Baker? I. Ms. Clark? I. Mr. Davis? I. Ms. Evans? I. The meeting is adjourned.`);
    expect(votes(reading)).toHaveLength(0);
  });
});

describe("a count that names its bill after it", () => {
  const streets = `${opening} ${streetsRead} ${ready}`;
  const clarkNo = "Mr. Adams? Aye. Mr. Baker? Aye. Ms. Clark? No on 847. Aye on all other bills. Mr. Davis? Aye. Ms. Evans? Aye.";

  it("is that bill's count: “4 ayes and 1 no on 847. 5 ayes on all other bills.”", () => {
    const reading = read(`${streets} ${clarkNo} 4 ayes and 1 no on 847. 5 ayes on all other bills. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847"], ["2031-1190", "2031-1191"]]);
    expect(reading.decisions[0]).toMatchObject({ announcedAyes: 4, announcedNoes: 1, result: "passed", checks: { matchesAnnouncement: true } });
    expect(reading.decisions[1]).toMatchObject({ announcedAyes: 5, announcedNoes: null, result: "passed" });
    expect(votersOf(reading.decisions[0], "no")).toEqual(["clark"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("is read through an aside that only repeats the bill: “…1 no on 847, I believe. 847, yes. 5 ayes on all other bills.”", () => {
    const reading = read(`${streets} ${clarkNo} 4 ayes and 1 no on 847, I believe. 847, yes. 5 ayes on all other bills. ${passed}`);
    expect(reading.decisions.map((decision) => decision.result)).toEqual(["passed", "passed"]);
    expect(reading.decisions[1].announcedAyes).toBe(5);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["clark"]);
  });

  it("is a tally of the no already stated, not a note of somebody else's", () => {
    // One member said her own no on 847, and one no on 847 is counted: nothing is in doubt.
    const reading = read(`${streets} ${clarkNo} 1 no on 847. 5 ayes on all other bills. ${passed}`);
    expect(votes(reading)[0].partialNotes ?? []).toEqual([]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["clark"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "baker", "davis", "evans"]);
  });

  it("refuses: a no counted on a bill that nobody stated a no on is somebody's vote, and it is not known whose", () => {
    const reading = read(`${streets} ${allAye} 5 ayes, noting 1 no on 847. ${passed}`);
    const onTowing = reading.decisions.find((decision) => filesOf(decision).includes("2031-0847"));
    expect(onTowing ? votersOf(onTowing, "aye") : []).toEqual([]);
    expect(reading.decisions.some((decision) => filesOf(decision).includes("2031-0847") && votersOf(decision, "aye").length > 0)).toBe(false);
  });

  it("gives the item only the counts joined to the last by “and”: “5 ayes, noting 1 no on 847” leaves the ayes with the whole vote", () => {
    const reading = read(`${streets} ${clarkNo} 5 ayes, noting 1 no on 847. ${passed}`);
    expect(files(reading)).toEqual([["2031-0847"], ["2031-1190", "2031-1191"]]);
    expect(reading.decisions[0]).toMatchObject({ announcedAyes: null, announcedNoes: 1 });
    expect(reading.decisions[1]).toMatchObject({ announcedAyes: 5 });
    expect(votersOf(reading.decisions[0], "no")).toEqual(["clark"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("refuses: a count on a run of items is not one item's count", () => {
    const announced = (text: string) => readAnnouncement(tokenize(say(text)), nameIndex(roster), 0, 200)?.announcement;
    // One item, and the words go no further with it.
    expect(announced("4 ayes and 1 no on 847. Motion passes.")).toMatchObject({ ayes: null, noes: null, byRef: [{ ref: "847", ayes: 4, noes: 1 }], result: "passed" });
    // A run of items: the ayes stay the count of the whole vote.
    expect(announced("5 ayes on items 6.1 through 6.9. Motion passes.")).toMatchObject({ ayes: 5, byRef: [], result: "passed" });
    expect(announced("5 ayes on bills 847 and 1190. Motion passes.")).toMatchObject({ ayes: 5, byRef: [] });
    // "On all other bills" names no item.
    expect(announced("5 ayes on all other bills. Motion passes.")).toMatchObject({ ayes: 5, byRef: [] });
  });

  it("refuses: two noes counted where one was stated", () => {
    const reading = read(`${streets} ${clarkNo} 3 ayes and 2 nos on 847. 5 ayes on all other bills. ${passed}`);
    const onTowing = reading.decisions.find((decision) => filesOf(decision).includes("2031-0847"));
    // Clark's own no stands; nobody else's vote on that bill is stated.
    expect(onTowing ? votersOf(onTowing, "aye") : []).toEqual([]);
  });

  it("refuses: an aside with another number in it ends the announcement, and no result is read from it", () => {
    const reading = read(`${streets} ${clarkNo} 4 ayes and 1 no on 847. 1190 too? 5 ayes on all other bills. ${passed}`);
    // Nothing after the aside is read, so the bill with a no on it has no result.
    const onTowing = reading.decisions.find((decision) => filesOf(decision).includes("2031-0847"));
    expect(onTowing?.result).toBeNull();
    // The other bills have theirs from the answers (since the Oakland round of 2026-12-28): all five
    // members are heard, none is a no on them, and no count was read for them.
    const others = reading.decisions.filter((decision) => !filesOf(decision).includes("2031-0847"));
    expect(others.length).toBeGreaterThan(0);
    for (const decision of others) expect(decision).toMatchObject({ result: "passed", resultWords: "5 ayes heard" });
  });
});

describe("a member called and not heard, when both sides are counted aloud", () => {
  const parks = `${opening} ${parksReport} ${parksBills} ${ready}`;
  const bakerSilent = "Mr. Adams? Aye. Mr. Baker? Ms. Clark? Aye. Mr. Davis? Aye. Ms. Evans? Aye.";
  const baker = (reading: Reading) => reading.decisions[0].votes.find((vote) => vote.memberId === "baker");

  it("is absent: “4 ayes, 0 nos” with four ayes heard leaves him neither", () => {
    const reading = read(`${parks} ${bakerSilent} 4 ayes, 0 nos. ${passed}`);
    expect(baker(reading)).toMatchObject({ vote: "absent", settledBy: "count" });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "clark", "davis", "evans"]);
  });

  it("refuses: only the ayes were counted, so a no said off the microphone is not ruled out", () => {
    const reading = read(`${parks} ${bakerSilent} 4 ayes. ${passed}`);
    expect(baker(reading)).toMatchObject({ vote: null });
    expect(baker(reading)?.blankReason).toContain("complete without this member");
  });

  it("refuses: the counts are not met by what was heard", () => {
    // One no is counted and none was heard: by the count it is his, as before this rule.
    const reading = read(`${parks} ${bakerSilent} 4 ayes, 1 no. ${passed}`);
    expect(baker(reading)).toMatchObject({ vote: "no", settledBy: "count" });
  });

  it("refuses: a count of members abstaining was announced too, and decides instead", () => {
    const reading = read(`${parks} ${bakerSilent} 4 ayes, 0 nos, 1 abstention. ${passed}`);
    expect(baker(reading)).toMatchObject({ vote: "abstain", settledBy: "count" });
  });

  it("refuses: an answer in the roll call was not clear", () => {
    const unclear = bakerSilent.replace("Ms. Clark? Aye.", "Ms. Clark? Right.");
    const reading = read(`${parks} ${unclear} 3 ayes, 0 nos. ${passed}`);
    expect(baker(reading)).toMatchObject({ vote: null });
  });
});
