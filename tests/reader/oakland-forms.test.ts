// Ten rules about how a vote is announced and what a roll call is tied to, each found in one studied
// meeting or reasoned out for meetings nobody has opened:
//
//   a result the clerk takes back and announces again differently is the later one;
//   "Boone, absolutely not." is a no;
//   a result stated just before the sentence that holds the count is the result;
//   a count of ayes that is three quarters of the seated members, with no noes, is a motion carried;
//   so are the answers themselves, when all are heard and nothing at all is announced;
//   an item read between its neighbours on the calendar, with its title and a number that went wrong;
//   a request to the council to pull an item is not the item pulled;
//   "I will read in the item 7.2, which is …" takes the item up;
//   so does "That now takes us to item 7.2";
//   a calendar announced as passed is the calendar's vote though nobody was heard to read it out.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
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
const trees = `${takeUp("7.1", "an ordinance adopting a tree protection plan")} ${movedBy} to adopt the ordinance.`;
const vote = (answers: Record<string, string>) => roster.map((member) => `Councilmember ${member.lastName}? ${answers[member.id] ?? "Aye"}.`).join(" ");
// Three and three.
const tied = vote({ castro: "No", dunn: "No", frost: "No" });
const next = "Moving on to council announcements. Are there any announcements? Seeing none, we will go to open forum.";

const titles = {
  "4.16": "a resolution awarding a contract for school crossing guards",
  "4.17": "a resolution setting fees for the municipal boat launch",
  "4.18": "an ordinance vacating the alley behind Juniper Street",
  "4.19": "a resolution accepting a donation of park benches",
  "4.20": "a resolution renewing the contract for vehicle towing",
};
const readOut = (numbers: (keyof typeof titles)[]) => numbers.map((number) => `Item ${number}, ${titles[number]}.`).join(" ");
const consentMotion = `${movedBy} to approve the consent calendar as read.`;
const calendar = "We are now moving to item 4, the consent calendar.";

describe("a result the clerk takes back and announces again", () => {
  const brokenTie = "Motion fails with a vote of 1, 2, 3 ayes. 1, 2, 3. I'm sorry, it's a tie. 3 and 3. Is the mayor available to break a tie? Yes, Mr. President. I would like to break the tie on this. How do you vote? I vote yes. Thank you. Motion passes with the tie-breaking vote by Mayor Lane.";

  it("is the later one, with the tie as she counted it", () => {
    const reading = read(`${trees} ${tied} ${brokenTie} ${next}`);
    const decision = on(reading, "41-0260")!;
    // It was stated as failed, on the first words.
    expect(decision).toMatchObject({ result: "passed", resultWords: "Motion passes", announcedAyes: 3, announcedNoes: 3 });
    expect(votersOf(decision, "aye")).toEqual(["abel", "boone", "ellis"]);
    expect(votersOf(decision, "no")).toEqual(["castro", "dunn", "frost"]);
    expect(noted(reading, "The clerk announced “Motion fails”, took it back (“I'm sorry, it's a tie”) and then announced “Motion passes”.")).toBe(true);
  });

  it("is the later one when it is a failure that corrects a passing", () => {
    const corrected = "Motion passes with a vote of 4 ayes. I'm sorry, that is 3 ayes and 3 noes. It is a tie, so the motion fails.";
    const reading = read(`${trees} ${tied} ${corrected} ${next}`);
    const decision = on(reading, "41-0260")!;
    expect(decision).toMatchObject({ result: "failed", announcedAyes: 3, announcedNoes: 3 });
    expect(decision.resultWords).toContain("fails");
  });

  it("uses a count she gives after taking it back, and not the one before", () => {
    const recount = "Motion passes with a vote of 4 ayes, 2 noes. Correction, I miscounted. The motion fails with 3 ayes and 3 noes.";
    const decision = on(read(`${trees} ${tied} ${recount} ${next}`), "41-0260")!;
    expect(decision).toMatchObject({ result: "failed", announcedAyes: 3, announcedNoes: 3 });
  });

  it("stands as first announced when nothing takes it back, when the same result is said again, or when the meeting has moved on", () => {
    // No word takes it back: the second result is some other vote's.
    const voice = `${trees} ${allAye} ${passes} Thank you. All those in favor of a short recess say aye. The motion fails for want of a second. ${next}`;
    expect(on(read(voice), "41-0260")).toMatchObject({ result: "passed", announcedAyes: 6 });
    // Taken back and said again the same way.
    const same = `${trees} ${allAye} Motion passes with a vote of 5 ayes. I'm sorry, 6 ayes. The motion passes. ${next}`;
    expect(on(read(same), "41-0260")).toMatchObject({ result: "passed" });
    // An apology, and then the meeting goes to its next item, where something fails.
    const movedOn = `${trees} ${allAye} ${passes} I'm sorry, I skipped something. We are going to item 7.2 next, where the earlier motion fails for lack of a second. ${next}`;
    expect(on(read(movedOn), "41-0260")).toMatchObject({ result: "passed", announcedAyes: 6 });
  });
});

describe("a no said with force", () => {
  const commas = (boone: string) => `On roll, councilmembers Abel, aye. ${boone} Castro, aye. Dunn, aye. Ellis, aye. Frost, aye.`;

  it("is a no, and the calls before it are read with it", () => {
    const reading = read(`${trees} ${commas("Boone, absolutely not.")} Motion passes with 5 ayes, 1 no. ${next}`);
    const decision = on(reading, "41-0260")!;
    // The roll call was found from Castro on: Abel and Boone were blank.
    expect(votersOf(decision, "no")).toEqual(["boone"]);
    expect(votersOf(decision, "aye")).toEqual(everyone.filter((id) => id !== "boone"));
    expect(votersOf(decision, null)).toEqual([]);
  });

  it("is not read from other words in the answer's place", () => {
    const reading = read(`${trees} ${commas("Boone, absolutely.")} Motion passes with 5 ayes. ${next}`);
    const decision = on(reading, "41-0260");
    expect(decision ? votersOf(decision, "no") : []).toEqual([]);
  });
});

describe("a result stated before the sentence that holds the count", () => {
  const oneNo = vote({ frost: "No" });

  it("is the result", () => {
    const reading = read(`${trees} ${oneNo} Motion passes. Excuse me. With a vote of 5 ayes, 1 no. ${next}`);
    expect(on(reading, "41-0260")).toMatchObject({ result: "passed", resultWords: "Motion passes", announcedAyes: 5, announcedNoes: 1 });
    const failed = read(`${trees} ${vote({ abel: "No", boone: "No", castro: "No", dunn: "No" })} The motion fails. That is 2 ayes, 4 noes. ${next}`);
    expect(on(failed, "41-0260")).toMatchObject({ result: "failed", announcedAyes: 2, announcedNoes: 4 });
  });

  it("is not taken when two different results stand there, or when it stands too far back", () => {
    const two = read(`${trees} ${oneNo} Motion fails. No, the motion passes. I have 5 ayes, 1 no. ${next}`);
    expect(on(two, "41-0260")?.result).toBeNull();
    const far = read(`${trees} ${oneNo} The motion passes. Thank you all for your patience this evening, it has been a long one and we still have a number of matters to get through. I have 5 ayes, 1 no. ${next}`);
    expect(on(far, "41-0260")?.result).toBeNull();
  });
});

describe("a count of ayes and no result", () => {
  it("is a motion carried when the ayes are three quarters of the seated members and nobody said no", () => {
    const reading = read(`${trees} ${allAye} With a vote of 6 ayes. ${next}`);
    expect(on(reading, "41-0260")).toMatchObject({ result: "passed", resultWords: "6 ayes", announcedAyes: 6 });
    // Five of six, and one excused.
    const five = read(`${trees} ${allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro is excused.")} So that is 5 ayes, 1 excused. ${next}`);
    expect(on(five, "41-0260")).toMatchObject({ result: "passed", resultWords: "5 ayes" });
  });

  it("says nothing with fewer ayes than that, or when a member said no", () => {
    const four = read(`${trees} ${allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro is excused.").replace("Councilmember Dunn? Aye.", "Councilmember Dunn is excused.")} So that is 4 ayes, 2 excused. ${next}`);
    expect(on(four, "41-0260")?.result).toBeNull();
    const withNo = read(`${trees} ${vote({ frost: "No" })} So that is 5 ayes. ${next}`);
    expect(on(withNo, "41-0260")?.result).toBeNull();
  });
});

describe("answers with nothing announced after them", () => {
  it("are a motion carried when every member is heard, none says no and three quarters say aye", () => {
    const reading = read(`${trees} ${allAye} ${next}`);
    expect(on(reading, "41-0260")).toMatchObject({ result: "passed", resultWords: "6 ayes heard", announcedAyes: null });
  });

  it("say nothing when a member was not heard, or one said no", () => {
    const unheard = read(`${trees} ${allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro?")} ${next}`);
    expect(on(unheard, "41-0260")?.result).toBeNull();
    const withNo = read(`${trees} ${vote({ frost: "No" })} ${next}`);
    expect(on(withNo, "41-0260")?.result).toBeNull();
  });
});

describe("an item read between its neighbours with a number that went wrong", () => {
  it("is on the calendar when its own title is in the sentence", () => {
    // "4.1— 8" for 4.18, and "Item 5— I'm sorry, excuse me, 4.19".
    const reading = read(`${calendar} ${readOut(["4.16", "4.17"])} Item 4.1— 8, an ordinance vacating the alley behind Juniper Street. Item 5— I'm sorry, excuse me, 4.19, a resolution accepting a donation of park benches. ${readOut(["4.20"])} ${consentMotion} ${allAye} ${passes}`);
    expect(reading.decisions.map(filesOf)).toEqual([["41-0216", "41-0217", "41-0220", "41-0218", "41-0219"]]);
    expect(noted(reading, "4.18 was read out between its neighbours on the calendar")).toBe(true);
  });

  it("is not when the title in the sentence is not the missing item's, or the sentence does not begin “Item”", () => {
    const other = read(`${calendar} ${readOut(["4.16", "4.17"])} Item 4.1— 8, a resolution renewing the contract for vehicle towing. ${readOut(["4.19", "4.20"])} ${consentMotion} ${allAye} ${passes}`);
    expect(other.decisions.map(filesOf)).toEqual([["41-0216", "41-0217", "41-0219", "41-0220"]]);
    const talk = read(`${calendar} ${readOut(["4.16", "4.17"])} Somebody asked about the ordinance vacating the alley behind Juniper Street. ${readOut(["4.19", "4.20"])} ${consentMotion} ${allAye} ${passes}`);
    expect(talk.decisions.map(filesOf)).toEqual([["41-0216", "41-0217", "41-0219", "41-0220"]]);
  });
});

describe("a request to the council to take an item off the calendar", () => {
  // The calendar is read out, another vote is taken, the public speaks, and then the calendar is voted
  // on: it is the section as the agenda prints it, less what the meeting said was taken off.
  const meeting = (said: string) => read(`${calendar} ${readOut(["4.16", "4.17", "4.18", "4.19", "4.20"])} ${trees} ${allAye} ${passes} We will now hear from the public on the consent calendar. ${said} Thank you for your comments. ${consentMotion} ${allAye} ${passes}`);
  const all = ["41-0216", "41-0217", "41-0218", "41-0219", "41-0220"];
  const calendarOf = (reading: Reading) => reading.decisions.map(filesOf).find((files) => files.length > 1) ?? [];

  it("is not the item taken off", () => {
    // It was left out on a speaker's wish.
    expect(calendarOf(meeting("Good evening. We ask the council to pull and continue item 4.18 before anything is signed."))).toEqual(all);
    expect(calendarOf(meeting("I urge you to pull item 4.18 tonight."))).toEqual(all);
    expect(calendarOf(meeting("Please pull item 4.18."))).toEqual(all);
  });

  it("is, when a member says she pulls it or somebody says it was done", () => {
    const without = all.filter((file) => file !== "41-0218");
    expect(calendarOf(meeting("I would like to pull item 4.18."))).toEqual(without);
    expect(calendarOf(meeting("Item 4.18 has been pulled."))).toEqual(without);
  });
});

describe("words that take an item up", () => {
  const debate = "Thank you, we have a short presentation from staff tonight, and then we will hear from the members of the public who signed up to speak. Seeing no speakers, I will entertain a motion.";
  const receive = `${movedBy} to receive this report.`;

  it("“I will read in the item 7.2, which is …”: she reads its title, and the roll call after it is on it", () => {
    const reading = read(`${trees} ${allAye} ${passes} But again, I will read in the item 7.2, which is, receive an informational report on the winter shelter program. ${debate} ${receive} ${allAye} ${passes}`);
    expect(reading.unlinked).toEqual([]);
    expect(on(reading, "41-0261")).toMatchObject({ motion: "passage", result: "passed" });
  });

  it("“That now takes us to item 7.2.”", () => {
    const reading = read(`${trees} ${allAye} ${passes} That now takes us to item 7.2. ${debate} ${receive} ${allAye} ${passes}`);
    expect(reading.unlinked).toEqual([]);
    expect(on(reading, "41-0261")).toMatchObject({ motion: "passage", result: "passed" });
  });

  it("are not words that put it off to later", () => {
    // "We will take item 7.2 after the break": the second roll call is not on 7.2.
    const later = read(`${trees} ${allAye} ${passes} We will take item 7.2 after the break. ${debate} ${receive} ${allAye} ${passes}`);
    expect(later.decisions.filter((decision) => filesOf(decision).includes("41-0261") && decision.motion === "passage" && decision.rollCall === 1)).toEqual([]);
    const willTake = read(`${trees} ${allAye} ${passes} That will take us to item 7.2 after the hearing. ${debate} ${receive} ${allAye} ${passes}`);
    expect(willTake.decisions.filter((decision) => filesOf(decision).includes("41-0261") && decision.rollCall === 1)).toEqual([]);
  });
});

describe("a calendar nobody was heard to read out", () => {
  const unread = `${calendar} Are there any speakers on the consent calendar? Seeing none.`;
  const all = ["41-0216", "41-0217", "41-0218", "41-0219", "41-0220"];

  it("is voted on by the roll call whose result is announced as the calendar's", () => {
    const reading = read(`${unread} ${consentMotion} ${allAye} The consent calendar is approved with 6 ayes. ${next}`);
    // It was refused: fewer than half the calendar's lines had been named before the roll call.
    expect(reading.decisions.map(filesOf)).toEqual([all]);
    expect(reading.decisions[0]).toMatchObject({ kind: "together", motion: "passage", result: "passed", announcedAyes: 6 });
  });

  it("is voted on by the roll call whose own words adopt the calendar or put it to the vote", () => {
    // "To approve the consent calendar", and a result that names nothing.
    const moved = read(`${unread} ${consentMotion} ${allAye} ${passes} ${next}`);
    expect(moved.decisions.map(filesOf)).toEqual([all]);
    // "On the consent calendar, moved by …"
    const put = read(`${unread} On the consent calendar, moved by Councilmember Abel, seconded by Councilmember Boone. ${allAye} ${passes} ${next}`);
    expect(put.decisions.map(filesOf)).toEqual([all]);
  });

  it("is still refused when the words only name the calendar", () => {
    // A vote on something else, said to be so that it can be heard with the calendar.
    const reading = read(`${unread} We need a vote so that it can be heard with the entire consent calendar as is. So moved. Moved by Councilmember Abel, seconded by Councilmember Boone. ${allAye} ${passes} ${next}`);
    expect(reading.decisions.filter((decision) => decision.items.length > 1)).toEqual([]);
    expect(noted(reading, "The consent calendar has 5 lines, and 0 of them had been named in the meeting before this roll call")).toBe(true);
  });

  it("leaves out what the meeting said was taken off", () => {
    const reading = read(`${unread} Item 4.18 has been pulled. ${consentMotion} ${allAye} The consent calendar is approved with 6 ayes. ${next}`);
    expect(reading.decisions.map(filesOf)).toEqual([all.filter((file) => file !== "41-0218")]);
  });
});

describe("a member who was away, whose name is said after the last call that could be read", () => {
  // Frost is away when the roll is taken at the start. In the vote the clerk's calls go wrong after
  // Castro: one runs into the next, and the last of them cannot be read as calls at all.
  const attendance = "On roll for this meeting, Councilmember Abel? Present. Councilmember Boone? Present. Councilmember Castro? Present. Councilmember Dunn? Present. Councilmember Ellis? Present. Councilmember Frost? Showing 5 members present.";
  const garbled = "Councilmember Abel? Aye. Councilmember Boone? Aye. Councilmember Castro? Aye. Councilmember Dunn? Excuse Councilmember Frost— I'm sorry, Frost. Aye. Councilmember Ellis, he is out of his seat, he just left.";
  const frostIn = (reading: Reading) => on(reading, "41-0260")?.votes.find((entry) => entry.memberId === "frost");

  it("is left blank, and not printed absent, when the count's missing votes could not be given to anyone", () => {
    // Four ayes counted, three read: Dunn or Ellis could be the fourth, and so could Frost.
    const reading = read(`${attendance} ${trees} ${garbled} Motion passes with a vote of 4 ayes. ${next}`);
    expect(frostIn(reading)).toMatchObject({ vote: null });
    expect(frostIn(reading)?.blankReason).toContain("This member's name is said after the last call that could be read");
  });

  it("stays absent when the count comes out without her, or her name is not said", () => {
    // Three ayes counted and three read: the count is complete without any of them.
    const complete = read(`${attendance} ${trees} ${garbled} Motion passes with a vote of 3 ayes. ${next}`);
    expect(frostIn(complete)).toMatchObject({ vote: "absent", settledBy: "not-called" });
    // The same roll call with nothing said of her after the calls.
    const unsaid = read(`${attendance} ${trees} Councilmember Abel? Aye. Councilmember Boone? Aye. Councilmember Castro? Aye. Councilmember Dunn? Councilmember Ellis, he is out of his seat, he just left. Motion passes with a vote of 4 ayes. ${next}`);
    expect(frostIn(unsaid)).toMatchObject({ vote: "absent", settledBy: "not-called" });
  });
});
