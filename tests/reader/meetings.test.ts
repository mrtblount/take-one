// Whole meetings, scored against the clerks' records. These numbers are the reader's result on the
// development meetings; a change that moves one shows up here.
//
// The whole-meeting transcripts may be kept out of the repository, so these tests skip when the data
// they need is not on disk. The excerpt tests beside this file always run.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findTurns, outcomeWord, readMeeting, rosterOn, toExport } from "../../convex/reader/index";
import { NAMED_IN_NO_ROLL_CALL } from "../../convex/reader/rollcalls";
import type { AgendaLine, Member, Reading, Word } from "../../convex/reader/index";
import { addScores, scoreMeeting, type City, type MeetingScore, type OfficialSnapshot } from "../../eval/score";
import { repoRoot } from "./helpers";

const keys = ["denver-13100", "denver-13112", "pittsburgh-12187", "oakland-9622"];
const pathsFor = (key: string) => [resolve(repoRoot, "data/transcripts", `${key}.words.json`), resolve(repoRoot, "data/agenda", `${key}.json`), resolve(repoRoot, "data/official", `${key}.json`)];
const citiesPath = resolve(repoRoot, "data/cities.json");
const haveData = existsSync(citiesPath) && keys.every((key) => pathsFor(key).every((path) => existsSync(path)));

function load(key: string): { reading: Reading; score: MeetingScore; roster: Member[] } {
  const [wordsPath, agendaPath, officialPath] = pathsFor(key);
  const cities = JSON.parse(readFileSync(citiesPath, "utf8")) as City[];
  const { words } = JSON.parse(readFileSync(wordsPath, "utf8")) as { words: Word[] };
  const { lines, date } = JSON.parse(readFileSync(agendaPath, "utf8")) as { lines: AgendaLine[]; date?: string };
  const official = JSON.parse(readFileSync(officialPath, "utf8")) as OfficialSnapshot;
  const city = cities.find((candidate) => key.startsWith(`${candidate.slug}-`));
  if (!city) throw new Error(`no city for ${key}`);
  // The members seated on the meeting's own day, as the pipeline hands them to the reader.
  const roster = rosterOn(city, date);
  const reading = readMeeting(words, roster, lines);
  return { reading, score: scoreMeeting(toExport(key, reading), official, cities), roster };
}

function counts(score: MeetingScore) {
  return {
    rows: score.rows,
    found: score.found,
    resultCorrect: score.resultCorrect,
    resultWrong: score.resultWrong,
    resultNone: score.resultNone,
    votes: score.votes,
    correct: score.correct,
    wrong: score.wrong,
    blank: score.blank,
    votesNotFound: score.votesNotFound,
  };
}

// First read on 2026-12-27, in a rehearsal, after the reader was finished. Its consent calendar is
// what showed that a note the reader could only half read cost the whole roll call.
const haveRehearsal = existsSync(citiesPath) && pathsFor("oakland-9632").every((path) => existsSync(path));

describe.skipIf(!haveRehearsal)("a meeting first read in the rehearsal, against the clerk's record", () => {
  it("oakland-9632: the consent calendar is decided, and the one item its motion leaves in doubt is blank for everyone", () => {
    const { reading, score } = load("oakland-9632");
    expect(reading.rollCalls).toHaveLength(6);
    // The opening of a hearing, with no item named.
    expect(reading.unlinked).toEqual([2]);
    // The eight blanks are the eight members on 27-0201 (item 6.33).
    expect(counts(score)).toEqual({ rows: 40, found: 40, resultCorrect: 40, resultWrong: 0, resultNone: 0, votes: 320, correct: 312, wrong: 0, blank: 8, votesNotFound: 0 });
    // Item 6.33 is noted twice, and neither note settles whose the noes are. In the motion: "noting nos
    // on item 6.33 from Council Member Ramachandran", more than one no and one name. After the roll call:
    // "Noting Council Member 5's no on item 6.33 as well", where "5" is what the speech model made of a name.
    expect(reading.rollCalls[5].partialNotes).toMatchObject([
      { answer: "no", refs: ["6.33"], why: "one-name-for-several", named: ["ramachandran"] },
      { answer: "no", refs: ["6.33"], why: "no-name", named: [] },
    ]);
    expect(reading.rollCalls[5].partialNotes?.[1].evidence.from).toBeGreaterThanOrEqual(reading.rollCalls[5].span.to);
    const on = (fileNumber: string) => reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === fileNumber));
    const towing = on("27-0201");
    expect(towing).toMatchObject({ kind: "decision", result: "passed", resultWords: "passing", tally: { ayes: 0, noes: 0, abstain: 0, excused: 0, absent: 0, blank: 8 } });
    for (const vote of towing?.votes ?? []) {
      expect(vote.vote).toBeNull();
      expect(vote.blankReason).toBe(
        "More than one vote of “no” was noted on this item and one name could be read, so it is not known whose they are: “nos on item 6.33 from Council Member Ramachandran”. A vote of “no” was noted on this item with no name that could be read: “Council Member 5's no on item 6.33 as well”. Listen at 2:41:28.",
      );
    }
    // Item 6.34: the note that could be read, "no on item 6.34 from Council Members Fife and Wong".
    const axon = on("27-0235");
    expect(axon?.result).toBe("passed");
    expect(axon?.votes.filter((vote) => vote.vote === "no").map((vote) => vote.memberId)).toEqual(["fife", "wang"]);
    // The other 35 items, together, as answered.
    expect(on("27-0289")).toMatchObject({ kind: "together", result: "passed", announcedAyes: 7, tally: { ayes: 7, noes: 0, excused: 1, blank: 0 } });
    expect(on("27-0289")?.items).toHaveLength(35);
  });
});

// The other seven meetings of that rehearsal. What they showed is set out in eval/README.md under
// 2026-12-28; the rules are tested on made-up words in rehearsal-linking.test.ts and rehearsal-calls.test.ts.
const rehearsal = ["pittsburgh-12200", "pittsburgh-12150", "pittsburgh-12138", "oakland-9636", "oakland-9634", "denver-13041", "denver-13025"];
const haveAllRehearsal = existsSync(citiesPath) && rehearsal.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveAllRehearsal)("the other meetings first read in the rehearsal, against the clerks' records", () => {
  const filesAt = (reading: Reading, clockTime: string) => {
    const [h, m, sec] = clockTime.split(":").map(Number);
    const rollCall = reading.rollCalls.find((candidate) => Math.floor(candidate.span.startMs / 1000) === h * 3600 + m * 60 + sec);
    return reading.decisions.filter((decision) => decision.rollCall === rollCall?.index).flatMap((decision) => decision.items.map((item) => item.fileNumber));
  };

  it("denver-13041: the block list runs on through “uh”, and the budget is tied by its title", () => {
    const { reading, score } = load("denver-13041");
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 53, found: 53, resultCorrect: 53, resultWrong: 0, resultNone: 0, votes: 636, correct: 634, wrong: 0, blank: 2, votesNotFound: 0 });
    // "...1606, 1575, uh, 1583, 1334...": 45 numbers, one block.
    expect(filesAt(reading, "2:19:07")).toHaveLength(45);
    // "roll call on the motion to adopt the mayor's proposed 2027 budget"
    expect(filesAt(reading, "0:32:14")).toEqual(["26-1547"]);
    // Mejía was seated on 30 November 2026, three weeks after this meeting: she is not on its roster,
    // and no decision has a vote for her, blank or otherwise.
    expect(reading.decisions.every((decision) => decision.votes.length === 12 && !decision.votes.some((vote) => vote.memberId === "mejia"))).toBe(true);
  });

  it("denver-13025: every amendment's roll call is tied to its own amendment", () => {
    const { reading, score } = load("denver-13025");
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 34, found: 34, resultCorrect: 34, resultWrong: 0, resultNone: 0, votes: 408, correct: 366, wrong: 0, blank: 42, votesNotFound: 0 });
    expect(score.extraDecisions).toEqual([]);
    // "Our next one is 26-1663, Watson Amendment Number 1." ... "roll call on Council Member Watson
    // Amendment Number 1": once read as the same item as the roll call before it, 26-1671.
    expect(filesAt(reading, "4:23:01")).toEqual(["26-1663"]);
    expect(filesAt(reading, "3:46:24")).toEqual(["26-1671"]);
    // "Our first one is 26-1657", "26-1659, Lewis Amendment Number 4.", "11 ayes, 26-16-62."
    expect(filesAt(reading, "0:07:54")).toEqual(["26-1657"]);
    expect(filesAt(reading, "1:06:40")).toEqual(["26-1659"]);
    expect(filesAt(reading, "2:10:15")).toEqual(["26-1662"]);
    // "10 ayes. 10 ayes. 26-16-73. Councilmember ... has passed."
    expect(reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-1673"))?.result).toBe("passed");
  });

  it("pittsburgh-12138: nobody is absent because a name was not heard, and no bill only read and referred is voted on", () => {
    const { reading, score } = load("pittsburgh-12138");
    expect(reading.decisions.map((decision) => decision.items.length)).toEqual([5, 2, 1, 2]);
    // 2026-1055 was passed by a roll call the transcript has six ayes and no names for. Since
    // 2026-12-28 that is read as a roll call: the bill is found, passed, with every vote blank
    // ("8 ayes" of nine seated, and no name says who the ninth is).
    expect(score.rowScores.filter((row) => row.decision === null)).toEqual([]);
    const unnamed = reading.decisions[2];
    expect(unnamed.items.map((item) => item.fileNumber)).toEqual(["2026-1055"]);
    expect(reading.rollCalls[unnamed.rollCall].calls).toEqual([]);
    expect(unnamed).toMatchObject({ result: "passed", announcedAyes: 8 });
    expect(unnamed.votes.every((vote) => vote.vote === null)).toBe(true);
    expect(reading.decisions.flatMap((decision) => decision.votes).some((vote) => vote.vote === "absent")).toBe(false);
    expect(counts(score)).toEqual({ rows: 10, found: 10, resultCorrect: 10, resultWrong: 0, resultNone: 0, votes: 90, correct: 59, wrong: 5, blank: 26, votesNotFound: 0 });
    // The five that differ: the transcript has "Mr. Coghill? Aye." at 2:45:43 and the clerk has him out
    // of the room. The reader follows the words it is given.
    const wrong = score.rowScores.flatMap((row) => row.votes.filter((vote) => vote.outcome === "wrong").map((vote) => [vote.memberId, vote.clerk, vote.ours]));
    expect(wrong).toEqual(Array.from({ length: 5 }, () => ["coghill", "absent", "aye"]));
  });

  it("pittsburgh-12200 and pittsburgh-12150: the first vote is on the bills its committee report presents", () => {
    const first = load("pittsburgh-12200");
    expect(first.reading.decisions.map((decision) => decision.items.length)).toEqual([4, 1, 3, 8, 2, 5]);
    expect(counts(first.score)).toEqual({ rows: 23, found: 23, resultCorrect: 23, resultWrong: 0, resultNone: 0, votes: 207, correct: 207, wrong: 0, blank: 0, votesNotFound: 0 });
    const second = load("pittsburgh-12150");
    expect(second.reading.decisions.map((decision) => decision.items.length)).toEqual([4, 8, 1, 4, 3, 1]);
    expect(counts(second.score)).toEqual({ rows: 21, found: 21, resultCorrect: 21, resultWrong: 0, resultNone: 0, votes: 189, correct: 189, wrong: 0, blank: 0, votesNotFound: 0 });
  });

  it("oakland-9636 and oakland-9634: a first call in the motion's sentence, “Is excused.” and “my answer is no” are read", () => {
    const { reading, score } = load("oakland-9636");
    expect(counts(score)).toEqual({ rows: 6, found: 6, resultCorrect: 6, resultWrong: 0, resultNone: 0, votes: 48, correct: 48, wrong: 0, blank: 0, votesNotFound: 0 });
    const continued = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "27-0315"));
    // "…to continue this item to The January 5th council meeting on non-consent." It used to be stated
    // as item 6 passing 6 to 1. The vote is on the item, and what it did is continue it; the clerk's
    // row for it says "Continued".
    expect(continued).toMatchObject({ motion: "procedural", putOff: "continued", result: "passed" });
    expect(outcomeWord(continued!)).toBe("continued");
    expect(continued?.votes.find((vote) => vote.memberId === "fife")).toMatchObject({ vote: "excused", settledBy: "heard" });
    expect(continued?.votes.find((vote) => vote.memberId === "gallo")).toMatchObject({ vote: "no", settledBy: "heard" });
    expect(counts(load("oakland-9634").score)).toEqual({ rows: 1, found: 1, resultCorrect: 1, resultWrong: 0, resultNone: 0, votes: 8, correct: 8, wrong: 0, blank: 0, votesNotFound: 0 });
  });
});

// Denver's three of the nine meetings that were set aside, opened on 2026-12-28 when the fixes made on
// the rehearsal turned out not to carry to them (eval/README.md). The rules they prompted are tested on
// made-up words in denver-round-two.test.ts.
const denverOpened = ["denver-12987", "denver-13009", "denver-13014"];
const haveDenverOpened = existsSync(citiesPath) && denverOpened.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveDenverOpened)("Denver's meetings opened after they did not hold, against the clerk's records", () => {
  const filesAt = (reading: Reading, clockTime: string) => {
    const [h, m, sec] = clockTime.split(":").map(Number);
    const rollCall = reading.rollCalls.find((candidate) => Math.floor(candidate.span.startMs / 1000) === h * 3600 + m * 60 + sec);
    return reading.decisions.filter((decision) => decision.rollCall === rollCall?.index).flatMap((decision) => decision.items.map((item) => item.fileNumber));
  };

  it("denver-12987: a run named by its two ends, and a block list with numbers written in pieces", () => {
    const { reading, score } = load("denver-12987");
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 38, found: 38, resultCorrect: 38, resultWrong: 0, resultNone: 0, votes: 456, correct: 446, wrong: 0, blank: 10, votesNotFound: 0 });
    // "roll call on Council Resolution 261348 through 261357": ten resolutions, one vote.
    expect(filesAt(reading, "2:30:06")).toHaveLength(10);
    // "...1412, 1413, 13, 14, 14, 14, 15, 14, 16, 1395, ..., 1380, 13, and 1370.": twenty items.
    expect(filesAt(reading, "2:31:46")).toHaveLength(20);
    expect(filesAt(reading, "2:31:46")).toEqual(expect.arrayContaining(["26-1414", "26-1415", "26-1416", "26-1370"]));
    // Gilmore is called first in the block vote and does not answer; eleven ayes are complete without
    // her, and the clerk calls her in none of the three roll calls that follow. She is absent on the
    // twenty block items. The ten blanks left are where one member's answer was not heard and only one
    // side was counted aloud.
    const block = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-1414"));
    expect(block?.votes.find((vote) => vote.memberId === "gilmore")).toMatchObject({ vote: "absent", settledBy: "not-called-again" });
    expect(block?.votes.find((vote) => vote.memberId === "gilmore")?.settledWhy).toContain("did not call them again");
    const blanks = score.rowScores.flatMap((row) => row.votes.filter((vote) => vote.outcome === "blank").map((vote) => vote.memberId));
    expect(blanks.filter((memberId) => memberId === "gilmore")).toHaveLength(0);
  });

  it("denver-13009: the first member's “Aye, here.” is read, so the member who did not answer is the one away", () => {
    const { reading, score } = load("denver-13009");
    expect(counts(score)).toEqual({ rows: 36, found: 36, resultCorrect: 36, resultWrong: 0, resultNone: 0, votes: 432, correct: 432, wrong: 0, blank: 0, votesNotFound: 0 });
    expect(reading.rollCalls[0].calls.find((call) => call.memberId === "sawyer")).toMatchObject({ answer: "present", settledBy: "heard" });
    expect(reading.decisions.every((decision) => decision.votes.find((vote) => vote.memberId === "gilmore")?.vote === "absent")).toBe(true);
    // The vote to publish notice of the budget names no number. Its motion says the item's title in its
    // own words: "...publish notice that, one, the mayor's proposed budget for 2027 is open for inspection...".
    expect(reading.unlinked).toEqual([]);
    expect(filesAt(reading, "0:05:20")).toEqual(["26-1547"]);
  });

  it("denver-13014: a roll call on a postponement has its result", () => {
    const { reading, score } = load("denver-13014");
    expect(counts(score)).toEqual({ rows: 31, found: 31, resultCorrect: 31, resultWrong: 0, resultNone: 0, votes: 372, correct: 367, wrong: 0, blank: 5, votesNotFound: 0 });
    const postponed = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-1435"));
    expect(postponed).toMatchObject({ motion: "procedural", putOff: "postponed", result: "passed", resultWords: "has been postponed" });
    expect(outcomeWord(postponed!)).toBe("postponed");
  });
});

// Denver's four of the twelve meetings that were the locked test: read blind and scored once on
// 2026-12-28 (100 of 171 decisions found), then opened. Two of them lost their whole block of bills to
// how a list was marked off. The rules they prompted are tested on made-up words in
// denver-round-three.test.ts.
const denverLocked = ["denver-13049", "denver-13060", "denver-13077", "denver-13094"];
const haveDenverLocked = existsSync(citiesPath) && denverLocked.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveDenverLocked)("Denver's meetings of the locked test, opened after it was run, against the clerk's records", () => {
  const blockOf = (reading: Reading) => reading.decisions.filter((decision) => decision.items.some((item) => item.how === "block-list")).flatMap((decision) => decision.items.map((item) => item.fileNumber));
  const notFound = (score: MeetingScore) => score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber);

  it("denver-13049: a number broken off in the middle of the list, and a member the clerk stops calling", () => {
    const { reading, score } = load("denver-13049");
    expect(counts(score)).toEqual({ rows: 45, found: 44, resultCorrect: 44, resultWrong: 0, resultNone: 0, votes: 540, correct: 518, wrong: 0, blank: 10, votesNotFound: 12 });
    // "... 26-1621, 26-6— 26-1584, 26-1619 ...": the list goes on past the number broken off.
    expect(blockOf(reading)).toHaveLength(35);
    expect(blockOf(reading)).toContain("26-1582");
    // A roll call "on the reduction of the assessment for the St. Luke's Pedestrian Mall", never named by number.
    expect(notFound(score)).toEqual(["26-1769"]);
    // Gilmore is not called in the last six roll calls, each with ten ayes announced and ten heard.
    const last = reading.decisions[reading.decisions.length - 1];
    expect(last.votes.find((vote) => vote.memberId === "gilmore")).toMatchObject({ vote: "absent", settledBy: "not-called" });
    // Romero-Campbell, the president, is seated that day and named in no roll call of the meeting. She
    // is absent wherever every vote the clerk announced is another member's: 42 of her 44 rows. In the
    // two where a vote is still nobody's (0:43:49 and 0:56:28) nothing is stated for her.
    expect(last.votes.find((vote) => vote.memberId === "romero-campbell")).toMatchObject({ vote: "absent", settledBy: "not-called", settledWhy: NAMED_IN_NO_ROLL_CALL });
    const hers = reading.decisions.flatMap((decision) => decision.items.map(() => decision.votes.find((vote) => vote.memberId === "romero-campbell")?.vote ?? null));
    expect(hers.filter((vote) => vote === "absent")).toHaveLength(42);
    expect(hers.filter((vote) => vote === null)).toHaveLength(2);
    // Mejía was not seated until two weeks later: she has no tab in this meeting.
    expect(reading.decisions.every((decision) => !decision.votes.some((vote) => vote.memberId === "mejia"))).toBe(true);
  });

  it("denver-13060: a list started over after its first number", () => {
    const { reading, score } = load("denver-13060");
    expect(counts(score)).toEqual({ rows: 45, found: 45, resultCorrect: 45, resultWrong: 0, resultNone: 0, votes: 540, correct: 536, wrong: 0, blank: 4, votesNotFound: 0 });
    // "for the following items: 26-1685, a series of 26-1685, 1686, 1687 ...".
    expect(blockOf(reading)).toHaveLength(40);
    expect(reading.unlinked).toEqual([]);
  });

  it("denver-13077: as it was read blind", () => {
    const { reading, score } = load("denver-13077");
    expect(counts(score)).toEqual({ rows: 49, found: 49, resultCorrect: 49, resultWrong: 0, resultNone: 0, votes: 637, correct: 632, wrong: 0, blank: 5, votesNotFound: 0 });
    expect(blockOf(reading)).toHaveLength(43);
  });

  it("denver-13094: something said aside in the middle of the list, a word before its last number, and one item the list does not name", () => {
    const { reading, score } = load("denver-13094");
    expect(counts(score)).toEqual({ rows: 32, found: 31, resultCorrect: 31, resultWrong: 0, resultNone: 0, votes: 416, correct: 402, wrong: 0, blank: 1, votesNotFound: 13 });
    // "... 1798, 1741. See back of page. 1728, 1727, 1729, and hallelujah 1730.": the list goes on past
    // the sentence said aside, and past "hallelujah" to 1730: the number was read into the motion, it
    // ends the sentence, and nothing else in the meeting names 26-1730.
    const block = reading.decisions.find((decision) => decision.items.some((item) => item.how === "block-list"));
    expect(block?.items).toHaveLength(24);
    expect(block?.items.every((item) => item.how === "block-list")).toBe(true);
    expect(blockOf(reading)).toContain("26-1729");
    expect(blockOf(reading)).toContain("26-1730");
    // 26-1771 is not in the list as transcribed. The clerk has it in the block. Nobody was heard to
    // read its number into the motion, so it is not stated; a note on the roll call names it
    // (eval/README.md has what stating such an item gained, and why that was taken out).
    expect(notFound(score).sort()).toEqual(["26-1771"]);
    const problems = reading.rollCalls[block?.rollCall ?? 0].problems;
    expect(problems).toContain(
      "The part of the agenda this block covers has one item the list did not name as it could be read: 26-1771. Nothing else in the meeting names it either. No decision is stated on it, because nobody was heard to read its number into the motion.",
    );
    expect(problems.some((problem) => problem.includes("The list of items was read as far as"))).toBe(false);
  });
});

// Four Oakland meetings that were set aside, scored, and opened on 2026-12-28 when the fixes made on
// the rehearsal carried to none of them.
const opened = ["oakland-9560", "oakland-9559", "oakland-9540", "oakland-9538"];
const haveOpened = existsSync(citiesPath) && opened.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveOpened)("four Oakland meetings opened after they were scored, against the clerk's records", () => {
  const notFound = (score: MeetingScore) => score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber);

  it("oakland-9560: the consent calendar is the agenda's section, and a member never called is counted excused by the clerk", () => {
    const { reading, score } = load("oakland-9560");
    expect(reading.rollCalls).toHaveLength(7);
    // An urgency finding "as stated on the record", made after the whole calendar was read out.
    expect(reading.unlinked).toEqual([4]);
    // The calendar was read out an hour before its vote, with two urgency findings in between. Jenkins
    // is called in no roll call; the clerk announces "6 ayes and 2 excused" and one other is excused.
    expect(counts(score)).toEqual({ rows: 59, found: 59, resultCorrect: 59, resultWrong: 0, resultNone: 0, votes: 472, correct: 470, wrong: 0, blank: 2, votesNotFound: 0 });
    // "There was a motion by …, seconded by …, to remove, withdraw item 5.1. … Item number 5.1 was
    // withdrawn with 5 ayes, 3 excused." It had no result read, and by the count of its ayes a flyer
    // said both resolutions passed. It is a step that took the item off, and it carried.
    const withdrawal = reading.decisions.filter((decision) => decision.rollCall === 0);
    expect(withdrawal.map((decision) => [decision.motion, decision.result, decision.resultWords, decision.items.map((item) => item.fileNumber)])).toEqual([["procedural", "passed", "was withdrawn", ["26-0903", "26-0904"]]]);
    expect(score.passedNotSo).toBe(0);
    // A member of the public asked the council "to pull and continue the item as 6.25". It was not
    // pulled. The reader cannot tell who is speaking, and the item was left out of the calendar on
    // that wish. What is asked of the council is not done by being asked: the item is on the calendar.
    expect(notFound(score)).toEqual([]);
    const calendar = reading.decisions.find((decision) => decision.items.length > 20);
    expect(calendar?.items.map((item) => item.fileNumber)).toContain("26-0905");
    // The administration asked "that item S6.40 … be continued until the next meeting", and it was.
    expect(reading.rollCalls[6].problems.some((problem) => problem.startsWith("6.40 was said to be continued, withdrawn, removed or pulled before the consent calendar was voted on"))).toBe(true);
    expect(calendar).toMatchObject({ kind: "together", motion: "passage", result: "passed", announcedAyes: 6 });
    expect(calendar?.votes.find((vote) => vote.memberId === "jenkins")).toMatchObject({ vote: "excused", settledBy: "count" });
  });

  it("oakland-9559: the calendar is known by “Item 6 was approved”, and an urgency finding is not a vote on items that were on the agenda from the start", () => {
    const { reading, score } = load("oakland-9559");
    // One fewer than before: the roll call on "5.5", which a member broke into ("Councilmember Houston.
    // How are we saying aye on something we didn't even see? …"), is one roll call now, left hanging
    // on him and taken up again.
    expect(reading.rollCalls).toHaveLength(30);
    // The urgency finding for six items named before it, and a motion "to extend the meeting for an
    // hour after 9:30". That last one used to be tied to consent item 6.11, which had been named a
    // quarter of an hour before it, and 6.11 was then left out of the calendar as already decided.
    // Both votes were 8 ayes, so no figure showed it.
    expect(reading.unlinked).toEqual([1, 28]);
    expect(reading.decisions.find((decision) => decision.items.length > 20)?.items.map((item) => item.fileNumber)).toContain("26-0848");
    expect(counts(score)).toEqual({ rows: 51, found: 51, resultCorrect: 51, resultWrong: 0, resultNone: 0, votes: 408, correct: 405, wrong: 0, blank: 3, votesNotFound: 0 });
    expect(notFound(score)).toEqual([]);
    // The two hearings of the joint meeting were tied to nothing. "But again, I will read in the item
    // 3.1, which is, adopt a resolution 2026-01 adopting the annual GAD budget …": "will" said it was
    // for later. "That now takes us to item 3.2.": nothing said the meeting was moving to it.
    const hearings = reading.decisions.filter((decision) => decision.rollCall === 6 || decision.rollCall === 7);
    expect(hearings.map((decision) => [decision.rollCall, decision.motion, decision.result, decision.items.map((item) => item.fileNumber)])).toEqual([
      [6, "passage", "passed", ["26-0753"]],
      [7, "passage", "passed", ["26-0754"]],
    ]);
    // Two results nobody said in words the reader knows. "The item 5.2 was received in council with 7
    // ayes and 1 abstain": seven ayes of eight seated and no noes. "Motion passes. Excuse me. With a
    // vote of 8 ayes.": the result stands before the sentence with the count.
    const resultOn = (fileNumber: string) => reading.decisions.filter((decision) => decision.items.some((item) => item.fileNumber === fileNumber)).map((decision) => [decision.result, decision.resultWords]);
    expect(resultOn("26-0829")).toEqual([["passed", "7 ayes"]]);
    expect(resultOn("26-0852")).toEqual([["passed", "Motion passes"]]);
    // "Going to 5.5, also moved by Houston, seconded by Unger.": the roll call's own words take the
    // item up, by a number with no "item" before it. It was tied to nothing. Houston breaks in ("How
    // are we saying aye on something we didn't even see?") and then answers; the count makes eight.
    const report = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-0869"));
    expect(report).toMatchObject({ rollCall: 21, kind: "decision", motion: "passage", result: "passed", announcedAyes: 8 });
    expect(report?.votes.every((vote) => vote.vote === "aye")).toBe(true);
    const calendar = reading.decisions.find((decision) => decision.items.length > 20);
    expect(calendar).toMatchObject({ kind: "together", motion: "passage", result: "passed", announcedAyes: 8 });
  });

  it("oakland-9540: “dispensed with item 5.2” is said of 5.2, and the announcement stops before the next item is taken up", () => {
    const { reading, score } = load("oakland-9540");
    expect(reading.rollCalls).toHaveLength(15);
    // An urgency vote taken while the consent calendar was being read out. It is tied to nothing; it is
    // a step on the way, and no row of the clerk's stands for it.
    expect(reading.unlinked).toEqual([13]);
    expect(counts(score)).toEqual({ rows: 39, found: 39, resultCorrect: 39, resultWrong: 0, resultNone: 0, votes: 312, correct: 312, wrong: 0, blank: 0, votesNotFound: 0 });
    // Item 5.2, a proposed ballot measure. "There is a motion by …, seconded by …, to continue this
    // meet— this item to the next City Council meeting", the roll call begins, a member breaks in,
    // "we will start the vote over", and the roll call that counts is led only by "Going to the vote."
    // It was stated as the measure passing 5 to 3. It was continued 5 to 3.
    const measure = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-0692"));
    expect(measure).toMatchObject({ rollCall: 1, motion: "procedural", putOff: "continued", result: "passed", announcedAyes: 5, announcedNoes: 3 });
    expect(outcomeWord(measure!)).toBe("continued");
    expect(reading.rollCalls[1].leadText).toBe("Going to the vote.");
    expect(reading.rollCalls[1].startedOver?.leadText).toMatch(/to continue this meet— this item to the next City Council meeting/);
    expect(score.passedNotSo).toBe(0);
  });

  it("oakland-9538: an item the consent motion continues is stated as continued by that vote, and the rest of the calendar is decided", () => {
    const { reading, score } = load("oakland-9538");
    expect(reading.rollCalls).toHaveLength(5);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 36, found: 36, resultCorrect: 36, resultWrong: 0, resultNone: 0, votes: 288, correct: 288, wrong: 0, blank: 0, votesNotFound: 0 });
    // "…to approve the consent calendar, which also includes continuing item 6. 5 to the next council
    // meeting of June 2nd". The clerk's row for it says "Continued", with the calendar's votes.
    expect(notFound(score)).toEqual([]);
    const continued = reading.decisions.filter((decision) => decision.putOff !== undefined);
    expect(continued.map((decision) => [decision.rollCall, decision.motion, decision.putOff, decision.result, decision.items.map((item) => item.fileNumber)])).toEqual([[4, "procedural", "continued", "passed", ["26-0535"]]]);
    // It is not among the items the calendar adopts.
    const calendar = reading.decisions.find((decision) => decision.items.length > 10);
    expect(calendar?.items.map((item) => item.fileNumber)).not.toContain("26-0535");
  });
});

// Oakland's four of the twelve meetings that were the locked test. They were read blind and scored
// once on 2026-12-28 (54 of 136 decisions found, five wrong votes) and opened afterwards. What they
// showed is set out in eval/README.md under that date; the rules are tested on made-up words in
// one-item-in-doubt.test.ts.
const lockedOakland = ["oakland-9578", "oakland-9589", "oakland-9597", "oakland-9609"];
const haveLockedOakland = existsSync(citiesPath) && lockedOakland.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveLockedOakland)("Oakland's four meetings of the locked test, opened after it was run, against the clerk's records", () => {
  const notFound = (score: MeetingScore) => score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber);
  const on = (reading: Reading, fileNumber: string) => reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === fileNumber));
  const voters = (reading: Reading, fileNumber: string, vote: string | null) =>
    (on(reading, fileNumber)?.votes ?? [])
      .filter((entry) => entry.vote === vote)
      .map((entry) => entry.memberId);

  it("oakland-9578: a consent item named during another item's debate is not what that roll call is on, and a no noted twice is one no", () => {
    const { reading, score } = load("oakland-9578");
    expect(reading.rollCalls).toHaveLength(6);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 24, found: 23, resultCorrect: 23, resultWrong: 0, resultNone: 0, votes: 192, correct: 184, wrong: 0, blank: 0, votesNotFound: 8 });
    // Item 5.1 is "Adopt One Of The Following": 1) a resolution accepting a slate, or 2) a resolution
    // rejecting it. "…to approve Item 5.1, Option Number 1 … Item 5.1, Option 1, was approved with 7
    // ayes, 1 no." Both were stated as passed together. Option 1 passed; nobody voted on option 2, and
    // nothing is stated about it. The clerk's record gives it the same votes under "Not Adopted".
    expect(reading.decisions.filter((decision) => decision.rollCall === 1).map((decision) => [decision.motion, decision.result, decision.items.map((item) => item.fileNumber)])).toEqual([["passage", "passed", ["26-0903"]]]);
    expect(score.rowScores.filter((row) => row.decision === null).map((row) => [row.row.fileNumber, row.row.action])).toEqual([["26-0904", "Not Adopted"]]);
    expect(score.passedNotSo).toBe(0);
    // A speaker names "item 6.9" while item 5.2 is debated. The clerk announces "Item 5.2 and all 3
    // pieces of legislation were approved with 7 ayes, 1 no": the roll call is on 5.2's three lines.
    const agreements = on(reading, "27-0031");
    expect(agreements?.items.map((item) => item.fileNumber)).toEqual(["27-0031", "27-0032", "27-0033"]);
    expect(agreements).toMatchObject({ rollCall: 2, motion: "passage", result: "passed", announcedAyes: 7, announcedNoes: 1 });
    expect(voters(reading, "27-0031", "no")).toEqual(["fife"]);
    // Item 6.9 is decided with the calendar. "With the no vote for 6.9 from Council Member Fife" before
    // the roll call, and "noting the 1 no vote on item 6.9" after it, are one no; the 1 is not a count
    // of the roll call, in which all eight answered aye.
    expect(on(reading, "27-0018")).toMatchObject({ rollCall: 5, result: "passed" });
    expect(voters(reading, "27-0018", "no")).toEqual(["fife"]);
    expect(voters(reading, "27-0018", "aye")).toHaveLength(7);
    expect(reading.rollCalls[5].announcement).toMatchObject({ ayes: 8, noes: null });
    // "Item 615" and "Item 617", as the clerk reads the calendar out, are items 6.15 and 6.17.
    const calendar = reading.decisions.find((decision) => decision.items.length > 10);
    expect(calendar).toMatchObject({ rollCall: 5, announcedAyes: 8, announcedNoes: null, checks: { matchesAnnouncement: true } });
    expect(calendar?.items).toHaveLength(17);
    expect(calendar?.items.map((item) => item.fileNumber)).toEqual(expect.arrayContaining(["27-0024", "27-0026"]));
  });

  it("oakland-9589: a number the clerk puts right, a no with no name on one item, and two votes said for one member", () => {
    const { reading, score } = load("oakland-9589");
    expect(reading.rollCalls).toHaveLength(8);
    expect(reading.unlinked).toEqual([]);
    // One result nobody said: "So that's a motion with 6 ayes to excuse Houston and Fife." Six ayes of
    // eight seated, and no noes counted or heard.
    expect(counts(score)).toEqual({ rows: 34, found: 34, resultCorrect: 34, resultWrong: 0, resultNone: 0, votes: 272, correct: 262, wrong: 0, blank: 10, votesNotFound: 0 });
    // "…noting the amendments made to item 6.5— I'm sorry, 6.12, and Councilmember 5's no vote. On item
    // 6.5": 6.12 stays in the calendar, and the no on 6.5 has no name that can be read ("5" is Fife).
    // Item 6.5 is blank for everyone; the other twenty-nine are decided.
    expect(voters(reading, "27-0033", null)).toHaveLength(8);
    const calendar = reading.decisions.find((decision) => decision.items.length > 10);
    expect(calendar?.items).toHaveLength(29);
    expect(calendar).toMatchObject({ rollCall: 7, result: "passed", announcedAyes: 7 });
    expect(calendar?.items.map((item) => item.fileNumber)).toContain("27-0049");
    // The hearing on item 4.1: "Councilmember Fife is excused", then "aye from Councilmember Fife", and
    // the clerk's record has her aye. Neither is stated, and the count of 6 can no longer say that the
    // one member whose answer was not heard is the sixth aye.
    const hearing = reading.decisions.find((decision) => decision.rollCall === 3);
    expect(hearing?.items.map((item) => item.fileNumber)).toEqual(["27-0037"]);
    expect(hearing?.votes.filter((vote) => vote.vote === null).map((vote) => vote.memberId)).toEqual(["fife", "jenkins"]);
    expect(hearing?.votes.find((vote) => vote.memberId === "fife")?.blankReason).toMatch(/^Two different votes were stated for this member in this roll call/);
  });

  it("oakland-9597: items named while the agenda was modified are not voted on with the item taken up next, and a member's own no in the roll call is read", () => {
    const { reading, score } = load("oakland-9597");
    expect(reading.rollCalls).toHaveLength(10);
    // An urgency finding whose words name no item, after a report with no late item in it.
    expect(reading.unlinked).toEqual([8]);
    expect(counts(score)).toEqual({ rows: 40, found: 40, resultCorrect: 40, resultWrong: 0, resultNone: 0, votes: 320, correct: 318, wrong: 0, blank: 2, votesNotFound: 0 });
    // "Continue items 6.5 and 6.6 to the next council meeting … Skipping to item 5.2": the roll call
    // that follows is on 5.2 alone. Tied to 6.5 and 6.6 as well, it made four wrong votes.
    // And on 5.2 it is "a motion to reject the slate. Second. On the motion to adopt item two": item two
    // is the resolution rejecting the slate, which passes, and the resolution accepting the slate is
    // rejected by the same eight ayes. Both were stated as passed together.
    expect(reading.decisions.filter((decision) => decision.rollCall === 1).map((decision) => [decision.items.map((item) => item.fileNumber), decision.motion, outcomeWord(decision)])).toEqual([
      [["27-0130"], "passage", "passed"],
      [["27-0129"], "passage", "rejected"],
    ]);
    expect(score.passedNotSo).toBe(0);
    // The consent motion "includes continuing item 6.5, 6.6, and 6.7, and the amendment to item 6.21".
    // The clerk records the roll call's votes on those three rows as "Continued", and so does the
    // reader now: one decision on the three, a step on the way, with the calendar's votes.
    expect(notFound(score)).toEqual([]);
    const continued = reading.decisions.filter((decision) => decision.putOff !== undefined);
    expect(continued.map((decision) => [decision.rollCall, decision.kind, decision.motion, decision.putOff, decision.result, decision.items.map((item) => item.fileNumber)])).toEqual([[9, "together", "procedural", "continued", "passed", ["27-0037", "27-0041", "27-0049"]]]);
    expect(continued[0].tally).toMatchObject({ ayes: 6, noes: 0, blank: 0 });
    // "Council Member Fife? I would like to register a no vote on item 6.26 due to the waivers …
    // Otherwise, aye." The roll call runs from Brown to the chair, through her statement.
    const calls = reading.rollCalls[9].calls.map((call) => call.memberId);
    expect(calls).toEqual(["brown", "fife", "gallo", "houston", "unger", "wang", "ramachandran"]);
    expect(on(reading, "27-0105")).toMatchObject({ rollCall: 9, kind: "decision", result: "passed" });
    expect(voters(reading, "27-0105", "no")).toEqual(["fife"]);
    expect(voters(reading, "27-0105", "aye")).toEqual(["brown", "houston", "ramachandran", "unger", "wang"]);
    const calendar = reading.decisions.find((decision) => decision.items.length > 10);
    expect(calendar?.items).toHaveLength(30);
    expect(calendar).toMatchObject({ rollCall: 9, result: "passed", announcedAyes: 6, checks: { matchesAnnouncement: true } });
    expect(calendar?.votes.find((vote) => vote.memberId === "fife")).toMatchObject({ vote: "aye", settledBy: "heard" });
  });

  it("oakland-9609: nothing changes; the one row not found is an item whose withdrawal the consent motion notes", () => {
    const { reading, score } = load("oakland-9609");
    expect(reading.rollCalls).toHaveLength(6);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 38, found: 37, resultCorrect: 37, resultWrong: 0, resultNone: 0, votes: 304, correct: 296, wrong: 0, blank: 0, votesNotFound: 8 });
    // "…noting the withdrawal, no new date of item 6.26". The clerk's row says "Rescheduled" and carries
    // the calendar's votes. The words say the item was withdrawn, and for an item a consent motion
    // says is withdrawn the same clerk records no vote at all (oakland-9433, item S5.25). Nothing is
    // stated about it.
    expect(notFound(score)).toEqual(["27-0199"]);
    expect(reading.decisions.filter((decision) => decision.putOff !== undefined)).toEqual([]);
  });
});

// One of eight Oakland meetings of late 2025 that were fetched to be scored and not studied. Its total
// showed 45 wrong votes, so it was opened on 2026-12-28. The rules are tested on made-up words in
// the-calendar-is-adopted-once.test.ts.
const haveWithdrawal = existsSync(citiesPath) && pathsFor("oakland-9376").every((path) => existsSync(path));

describe.skipIf(!haveWithdrawal)("a meeting in which a vote on withdrawing one item was read as the vote on the consent calendar", () => {
  it("oakland-9376: the roll call on withdrawing item 5.21 decides that withdrawal and nothing else; the calendar is decided by its own roll call", () => {
    const { reading, score } = load("oakland-9376");
    expect(reading.rollCalls).toHaveLength(8);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 50, found: 50, resultCorrect: 50, resultWrong: 0, resultNone: 0, votes: 400, correct: 398, wrong: 0, blank: 2, votesNotFound: 0 });
    // "On roll, councilmembers Brown, aye. Fife, absolutely not. Gallo, aye. Houston, Ramachandran is
    // excused." The roll call was found from Gallo on, because "absolutely not" was no answer the
    // reader knew, and that stopped the walk back to Brown. With Fife's no read, the count of five
    // ayes settles Houston, whose answer is not in the words.
    const onWithdrawing = reading.decisions.find((decision) => decision.rollCall === 1);
    expect(onWithdrawing?.votes.map((entry) => [entry.memberId, entry.vote, entry.settledBy])).toEqual([
      ["brown", "aye", "heard"],
      ["fife", "no", "heard"],
      ["gallo", "aye", "heard"],
      ["houston", "aye", "count"],
      ["jenkins", "aye", "heard"],
      ["ramachandran", "absent", "not-called"],
      ["unger", "aye", "heard"],
      ["wang", "no", "heard"],
    ]);
    // "For item 521 to be withdrawn from the consent calendar, moved by Councilmember Jenkins, seconded
    // by Councilmember Gallo. On roll, … Wong? Nay. … The motion passes with 5 ayes, 2 no, and 1
    // excused." Its own words take an item from the calendar, and the calendar had not been read out
    // yet. Read as the calendar's vote, it put Wang's nay on 44 items she voted for. It is tied to the
    // item its own words name ("521" for 5.21), as a step on the way.
    const withdrawal = reading.decisions.filter((decision) => decision.rollCall === 1);
    expect(withdrawal.map((decision) => [decision.motion, decision.result, decision.items.map((item) => item.fileNumber)])).toEqual([["procedural", "passed", ["25-0863"]]]);
    // Two noes: "Fife, absolutely not." and "Wong? Nay."
    expect(withdrawal[0].votes.filter((vote) => vote.vote === "no").map((vote) => vote.memberId)).toEqual(["fife", "wang"]);
    // Wang's no is on that one row and nowhere else in the meeting.
    for (const decision of reading.decisions) if (decision.rollCall !== 1) expect(decision.votes.find((vote) => vote.memberId === "wang")?.vote).not.toBe("no");
    // "To approve the urgencies for items S542, 543, 544, and 545" is an urgency finding on those four.
    expect(reading.decisions.filter((decision) => decision.rollCall === 2).map((decision) => [decision.motion, decision.items.map((item) => item.fileNumber)])).toEqual([["procedural", ["25-0906", "25-0905", "25-0903", "25-0907"]]]);
    // The calendar's own roll call, written "council members: Brown, aye. Pfeiff, aye. …": all eight
    // are in it, "Pfeiff" placed by the calling order. "Ramachandran, aye, but no on 5.41" is her own
    // vote on that item, and "Noting the no vote for Ramachandran for item S541" says it again.
    expect(reading.rollCalls[3].calls.map((call) => call.memberId)).toEqual(["brown", "fife", "gallo", "houston", "ramachandran", "unger", "wang", "jenkins"]);
    const animals = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "25-0851"));
    expect(animals).toMatchObject({ rollCall: 3, kind: "decision", result: "passed" });
    expect(animals?.votes.filter((vote) => vote.vote === "no").map((vote) => vote.memberId)).toEqual(["ramachandran"]);
    // Somebody asked early on to move S5.41 to non-consent, and the motion failed for want of a second.
    // The vote noted on it in the calendar's roll call says it stayed on the calendar.
    const calendar = reading.decisions.find((decision) => decision.items.length > 20);
    expect(calendar?.items).toHaveLength(44);
    expect(calendar).toMatchObject({ rollCall: 3, result: "passed", announcedAyes: 8, checks: { matchesAnnouncement: true } });
    // Item 5.21 was withdrawn, and "Item 5.4, declaring a continued homeless emergency" was not continued.
    expect(calendar?.items.map((item) => item.fileNumber)).not.toContain("25-0863");
    expect(calendar?.items.map((item) => item.fileNumber)).toContain("25-0877");
  });
});

// Three of seven Oakland meetings of late 2025 that were scored and not studied, opened on 2026-12-28
// for the fourth round. What they showed is set out in eval/README.md under that date; the rules are
// tested on made-up words in never-refused-whole.test.ts.
const lateOpened = ["oakland-9433", "oakland-9412", "oakland-9391"];
const haveLateOpened = existsSync(citiesPath) && lateOpened.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveLateOpened)("three Oakland meetings of late 2025, opened for the fourth round, against the clerk's records", () => {
  const notFound = (score: MeetingScore) => score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber);
  const on = (reading: Reading, fileNumber: string, rollCall?: number) => reading.decisions.find((decision) => (rollCall === undefined || decision.rollCall === rollCall) && decision.items.some((item) => item.fileNumber === fileNumber));
  const voters = (reading: Reading, fileNumber: string, vote: string | null, rollCall?: number) =>
    (on(reading, fileNumber, rollCall)?.votes ?? [])
      .filter((entry) => entry.vote === vote)
      .map((entry) => entry.memberId);

  it("oakland-9412: a named note whose list was thought to go on no longer costs the calendar, and two urgency votes are what they are", () => {
    const { reading, score } = load("oakland-9412");
    expect(reading.rollCalls).toHaveLength(8);
    // A recess and a motion to reconvene.
    expect(reading.unlinked).toEqual([5, 6]);
    expect(counts(score)).toEqual({ rows: 28, found: 28, resultCorrect: 28, resultWrong: 0, resultNone: 0, votes: 224, correct: 222, wrong: 0, blank: 2, votesNotFound: 0 });
    // "So we will do a roll call vote to remove this item": the vote on taking item 5.5 off, on that item.
    expect(reading.decisions.filter((decision) => decision.rollCall === 1).map((decision) => [decision.motion, decision.items.map((item) => item.fileNumber)])).toEqual([["procedural", ["26-0059"]]]);
    // "…with the urgency stated … Urgency passes with a vote of six ayes going to item 5.27. Moved by
    // …": two urgency findings, the second known by its place. Neither is the item's passage.
    expect(reading.decisions.filter((decision) => decision.rollCall === 2 || decision.rollCall === 3).map((decision) => [decision.rollCall, decision.motion, decision.items.map((item) => item.fileNumber)])).toEqual([
      [2, "procedural", ["26-0167"]],
      [3, "procedural", ["26-0151"]],
    ]);
    // "…noting Council Member Houston's no on item 5.27 and the amendment read in for item 5.7. 5.5. Oh
    // yes, the removal of 5.5 and the amendments made to item 5.7": Houston's no is on 5.27 alone, 5.7
    // is adopted as amended, and 5.5 is out.
    expect(on(reading, "26-0151", 4)).toMatchObject({ kind: "decision", motion: "passage", result: "passed" });
    expect(voters(reading, "26-0151", "no", 4)).toEqual(["houston"]);
    const calendar = reading.decisions.find((decision) => decision.items.length > 10);
    expect(calendar).toMatchObject({ rollCall: 4, result: "passed", announcedAyes: 6 });
    expect(calendar?.items).toHaveLength(25);
    expect(calendar?.items.map((item) => item.fileNumber)).toEqual(expect.arrayContaining(["26-0139", "26-0167"]));
    expect(calendar?.items.map((item) => item.fileNumber)).not.toContain("26-0059");
    // Item S8, one resolution accepting a slate of two commissioners. "…moved by …, seconded by …, to
    // reject the slate. … Motion passes with a vote of 7 ayes, 1 excused." It was stated as the
    // resolution passing 7 to 0. It was rejected, by seven ayes for rejecting it.
    const slate = on(reading, "26-0069");
    expect(slate).toMatchObject({ rollCall: 7, motion: "passage", turnedDown: "rejected", result: "passed", announcedAyes: 7 });
    expect(outcomeWord(slate!)).toBe("rejected");
    expect(score.passedNotSo).toBe(0);
    expect(calendar?.votes.find((vote) => vote.memberId === "houston")).toMatchObject({ vote: "aye" });
  });

  it("oakland-9391: an item of another part named in the motion, a roll call left hanging on one member, and a member called excused and then present", () => {
    const { reading, score } = load("oakland-9391");
    expect(reading.rollCalls).toHaveLength(13);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 32, found: 32, resultCorrect: 32, resultWrong: 0, resultNone: 0, votes: 256, correct: 254, wrong: 0, blank: 2, votesNotFound: 0 });
    // "On roll for the consent calendar moved by …, noting that item 6.2 is an emergency ordinance— I'm
    // sorry, item 6— yes." The words adopt the calendar, so the calendar is decided and nothing is said
    // of item 6.2 from this roll call.
    const calendar = reading.decisions.find((decision) => decision.items.length > 10);
    expect(calendar).toMatchObject({ rollCall: 1, result: "passed", announcedAyes: 8, checks: { matchesAnnouncement: true } });
    expect(calendar?.items).toHaveLength(18);
    expect(reading.rollCalls[1].problems.some((problem) => problem.startsWith("The motion names 6.2, which is in another part of the agenda"))).toBe(true);
    // "Councilmember Wong. And can I just make a comment, actually? … Otherwise, aye. Chair Jenkins.
    // Aye. Motion passes with a vote of 8 ayes." The roll call goes on after her remark, and the count
    // of eight settles the four the words do not: Fife ("is excused", then "is now present"),
    // Ramachandran and Wang (no answer heard), and Gallo (not heard called).
    expect(reading.rollCalls[1].calls.map((call) => call.memberId)).toEqual(["brown", "fife", "houston", "ramachandran", "unger", "wang", "jenkins"]);
    expect(calendar?.votes.every((vote) => vote.vote === "aye")).toBe(true);
    expect(calendar?.votes.filter((vote) => vote.settledBy === "count").map((vote) => vote.memberId).sort()).toEqual(["fife", "gallo", "ramachandran", "wang"]);
    // Item 12: "Councilmember Ramachandran is also excused", then "7 ayes, 2 excused. I'm sorry, 1
    // excused, Houston". The clerk's record has her aye. Neither is stated.
    expect(voters(reading, "26-0031", null)).toEqual(["brown", "ramachandran"]);
    expect(on(reading, "26-0031")?.votes.find((vote) => vote.memberId === "ramachandran")?.blankReason).toMatch(/^Two things were said of this member in this roll call/);
  });

  it("oakland-9433: the clerk asks a member what his answer was, a motion to suspend a rule is on no item, and an item the consent motion withdraws is not stated", () => {
    const { reading, score } = load("oakland-9433");
    expect(reading.rollCalls).toHaveLength(14);
    // Two motions "to suspend a portion of Rule 29". One was stated as item 9 failing.
    expect(reading.unlinked).toEqual([11, 12]);
    expect(counts(score)).toEqual({ rows: 33, found: 33, resultCorrect: 33, resultWrong: 0, resultNone: 0, votes: 264, correct: 261, wrong: 0, blank: 3, votesNotFound: 0 });
    // Item 5.19 was read out as "as well as 519, resolution regarding the senior companion program …",
    // with no "item" before it and its own title after it. It was not found.
    expect(notFound(score)).toEqual([]);
    // "Gallo? Present. Through the chair, is that an aye to open the public hearing? Aye."
    expect(on(reading, "26-0229", 3)?.votes.find((vote) => vote.memberId === "gallo")).toMatchObject({ vote: "aye", settledBy: "heard" });
    // "…as well as item 525, which will be withdrawn and rescheduled": not adopted with the calendar.
    const calendar = reading.decisions.find((decision) => decision.items.length > 10);
    expect(calendar?.items).toHaveLength(27);
    expect(calendar?.items.map((item) => item.fileNumber)).toContain("26-0143");
    expect(calendar?.items.map((item) => item.fileNumber)).not.toContain("26-0168");
    // "…to schedule this item to the 12/16 agenda on non-consent": a vote on item 9 that scheduled it
    // for another day. It is not item 9's passage. The clerk's row for it says "Continued".
    expect(reading.decisions.filter((decision) => decision.items.some((item) => item.fileNumber === "26-0028")).map((decision) => [decision.rollCall, decision.motion, decision.putOff, decision.result])).toEqual([[13, "procedural", "scheduled", "passed"]]);
    // "…as well as item 525, which will be withdrawn and rescheduled": said of the item, not done by
    // this motion, and the clerk records no vote on it. Nothing is stated about it.
    expect(reading.decisions.some((decision) => decision.items.some((item) => item.fileNumber === "26-0168"))).toBe(false);
  });
});

// A meeting that had been on disk since the rehearsal, in no list of the scorer's. Its two continued
// rows were studied on 2026-12-28 for the rules in the-smaller-ones.test.ts, and it is in
// eval/local.ts from then on.
const haveContinuedTwo = existsSync(citiesPath) && pathsFor("oakland-9548").every((path) => existsSync(path));

describe.skipIf(!haveContinuedTwo)("a meeting that continued two consent items by a roll call of their own", () => {
  it("oakland-9548: the two are continued 8 to 0, and neither passes with the calendar", () => {
    const { reading, score } = load("oakland-9548");
    const filesOf = (rollCall: number) => reading.decisions.filter((decision) => decision.rollCall === rollCall).map((decision) => decision.items.map((item) => item.fileNumber));
    // "On the motion to continue item 6 6.1 and 6.2 to your next meeting, which I believe is July 7th.
    // And I believe that was a motion by Council Member Brown and Council Member Gallo." The last
    // sentence says only who moved it, and it was all the roll call had for its words: tied to nothing.
    expect(reading.unlinked).toEqual([]);
    expect(reading.rollCalls[1].leadText).toContain("On the motion to continue item 6 6.1 and 6.2 to your next meeting");
    const continued = reading.decisions.find((decision) => decision.rollCall === 1);
    expect(continued).toMatchObject({ kind: "together", motion: "procedural", putOff: "continued", result: "passed", announcedAyes: 8 });
    expect(continued?.items.map((item) => item.fileNumber)).toEqual(["26-0753", "26-0754"]);
    expect(outcomeWord(continued!)).toBe("continued");
    // Hours later, as the calendar is read out: "…noting that items 6.1 and 6.2 have been removed from
    // this agenda", and then each named with its title. 6.2 was stated as passed with the calendar.
    const calendar = filesOf(7).find((files) => files.length > 10) ?? [];
    expect(calendar).toHaveLength(22);
    expect(calendar).not.toContain("26-0753");
    expect(calendar).not.toContain("26-0754");
    // Two items the clerk read out with a number that went wrong, each between its neighbours and
    // with its own title: "Item 6.4- 6, a resolution for declaration of a local emergency on
    // homelessness" between 6.5 and 6.7, and "Item 5- I'm sorry, excuse me, 6.19, a resolution for
    // Owen Equipment Sales Inc. purchase contract" between 6.18 and 6.20. Neither was found.
    expect(calendar).toContain("26-0768");
    expect(calendar).toContain("26-0757");
    expect(score.passedNotSo).toBe(0);
    expect(score.passedBeside).toBe(0);
    expect(counts(score)).toEqual({ rows: 30, found: 29, resultCorrect: 29, resultWrong: 0, resultNone: 0, votes: 240, correct: 223, wrong: 0, blank: 9, votesNotFound: 8 });
    // The bike share ordinance, which the motion names in words that were not read.
    expect(score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber)).toEqual(["26-0758"]);
  });

  it("oakland-9548: a tie the mayor broke is stated as passed, 4 to 4, and not as the motion failing", () => {
    // Item 5.2, a ballot measure. "Motion Fails with a vote of 1, 2, 3 ayes. 1, 2, 3, 4. I'm sorry,
    // it's a tie. 4 and 4. Is the mayor available to break a tie? … I vote yes. Thank you. Motion passes
    // with the tie-breaking vote by Mayor Lee." The reader stopped at the first result and stated that
    // the measure failed, with five of the eight votes blank because three ayes had been counted and
    // four heard. The clerk's record says adopted as amended, four ayes and four noes on the council.
    const { reading, score } = load("oakland-9548");
    const measure = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-0692"));
    expect(measure).toMatchObject({ rollCall: 2, motion: "passage", result: "passed", resultWords: "Motion passes", announcedAyes: 4, announcedNoes: 4 });
    expect(measure?.votes.map((entry) => [entry.memberId, entry.vote, entry.settledBy])).toEqual([
      ["brown", "aye", "heard"],
      ["fife", "aye", "heard"],
      ["gallo", "no", "heard"],
      ["houston", "no", "heard"],
      ["jenkins", "aye", "heard"],
      // "Councilmember Ramachandran? I couldn't hear you. One more time. No.": the count of the tie settles her.
      ["ramachandran", "no", "count"],
      ["unger", "no", "heard"],
      ["wang", "aye", "heard"],
    ]);
    expect(reading.rollCalls[2].problems.some((problem) => problem.startsWith("The clerk announced “Motion Fails”, took it back (“I'm sorry, it's a tie”) and then announced “Motion passes”."))).toBe(true);
    expect(score.rowScores.filter((row) => row.result === "wrong")).toEqual([]);
  });
});

// Four of six Oakland meetings of 2025 and 2026 fetched on 2026-12-28. Three were to be studied; the
// fourth, 9357, was to stay unseen and was opened because its totals alone showed eighteen of twenty
// decisions not found.
const fourOpened = ["oakland-9357", "oakland-9336", "oakland-9347", "oakland-9494"];
const haveFourOpened = existsSync(citiesPath) && fourOpened.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveFourOpened)("four Oakland meetings of 2025 and 2026 opened on 2026-12-28, against the clerk's records", () => {
  const notFoundIn = (score: MeetingScore) => score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber);

  it("oakland-9357: the calendar is known by its result, “Consent calendar passes with a vote of 7 ayes, 1 no”", () => {
    const { reading, score } = load("oakland-9357");
    // "So on the consent calendar moved by Councilmember— I forgot her. Too many pages. Councilmember
    // Fife, seconded by Councilmember Brown, noting Councilmember Gallo's no on item 5.5, Councilmember
    // Fife's no on item 5.7, And the amendment read for item 5.15." The words taken as the roll call's
    // own begin at "Councilmember Fife, seconded by", so nothing in them named the calendar, and the
    // roll call was tied to item 5.15 alone: 2 of 20 rows found.
    expect(reading.rollCalls[2].leadText.startsWith("Councilmember Fife, seconded by Councilmember Brown")).toBe(true);
    expect(reading.rollCalls[2].announcement?.text).toBe("Consent calendar passes with a vote of 7 ayes, 1 no, Gallo.");
    const calendar = reading.decisions.filter((decision) => decision.rollCall === 2);
    expect(calendar.flatMap((decision) => decision.items)).toHaveLength(19);
    expect(calendar.every((decision) => decision.motion === "passage" && decision.result === "passed")).toBe(true);
    // Gallo answers "No" to the calendar and the clerk records his no on every item of it. Fife's no
    // is on item 5.7 alone. Houston's answer is not in the words; the count of seven ayes settles him.
    for (const decision of calendar) {
      const noes = decision.votes.filter((entry) => entry.vote === "no").map((entry) => entry.memberId);
      expect(noes).toEqual(decision.items.some((item) => item.fileNumber === "25-0579") ? ["fife", "gallo"] : ["gallo"]);
      expect(decision.votes.find((entry) => entry.memberId === "houston")).toMatchObject({ vote: "aye", settledBy: "count" });
    }
    // "Item 5.18— I'm sorry, 5.8, An ordinance amending …", read between 5.7 and 5.9: the number the
    // clerk put right was not read as the item's, and its title says which item it is.
    expect(calendar.flatMap((decision) => decision.items.map((item) => item.fileNumber))).toContain("25-0712");
    expect(counts(score)).toEqual({ rows: 20, found: 20, resultCorrect: 20, resultWrong: 0, resultNone: 0, votes: 160, correct: 160, wrong: 0, blank: 0, votesNotFound: 0 });
    expect(notFoundIn(score)).toEqual([]);
  });

  it("oakland-9336: a member who came in late is not printed absent from a roll call that could not be read to its end", () => {
    const { reading, score } = load("oakland-9336");
    expect(counts(score)).toEqual({ rows: 31, found: 31, resultCorrect: 31, resultWrong: 0, resultNone: 0, votes: 248, correct: 244, wrong: 0, blank: 4, votesNotFound: 0 });
    // "Council Member Ramachandran? Excuse Council Member Wang— I'm sorry, Wong. Aye. Council Member
    // Unger, he's out of his seat, just left. Motion passes with a vote of 6— I'm sorry, I'm not used
    // to you being right there. Council Member, uh, Council President Jenkins. Aye. Motion passes with
    // a vote of 6 ayes." Four calls are read. Wang was away when the roll was taken at the start, so
    // she was printed absent as not called, and the clerk's record has her aye. Her name is said
    // after the last call that could be read, and two of the six ayes are nobody's: she is left blank
    // with the three others whose calls could not be read.
    const first = reading.decisions.find((decision) => decision.rollCall === 1);
    expect(first?.items.map((item) => item.fileNumber)).toEqual(["25-0659"]);
    expect(first?.votes.map((entry) => [entry.memberId, entry.vote])).toEqual([
      ["brown", "aye"],
      ["fife", "aye"],
      ["gallo", "aye"],
      ["houston", "aye"],
      ["jenkins", null],
      ["ramachandran", null],
      ["unger", null],
      ["wang", null],
    ]);
    expect(first?.votes.find((entry) => entry.memberId === "wang")?.blankReason).toContain("This member's name is said after the last call that could be read");
  });

  it("oakland-9347, known and not fixed: the clerk's row for an amended consent item carries the votes on the amendment", () => {
    const { reading, score } = load("oakland-9347");
    expect(counts(score)).toEqual({ rows: 30, found: 30, resultCorrect: 30, resultWrong: 0, resultNone: 0, votes: 240, correct: 238, wrong: 1, blank: 1, votesNotFound: 0 });
    // Item 5.19 was amended by a roll call of its own, 7 to 1 with Unger the no ("So on the amendment
    // moved by Council Member Houston, seconded by Fife, … to amend the contract to 18 months"), and
    // then adopted with the calendar "in its entirety … noting the amendment on item 519", 8 to 0 with
    // Unger an aye. The clerk's one row for it has Unger's no. The reader states what he said to the
    // calendar. The amendment's roll call names no item and is tied to nothing: the item is said three
    // times before it as "519" with no "item", and a remark about procedure ("that would have been
    // the time to pull the item") is read as the item being pulled.
    expect(reading.unlinked).toContain(3);
    expect(reading.rollCalls[3].leadText).toContain("So on the amendment moved by Council Member Houston");
    const wrong = score.rowScores.flatMap((row) => row.votes.filter((vote) => vote.outcome === "wrong").map((vote) => [row.row.fileNumber, vote.memberId, vote.clerk, vote.ours]));
    expect(wrong).toEqual([["25-0669", "unger", "no", "aye"]]);
  });

  it("oakland-9494: every row and every vote", () => {
    const { score } = load("oakland-9494");
    expect(counts(score)).toEqual({ rows: 25, found: 25, resultCorrect: 25, resultWrong: 0, resultNone: 0, votes: 200, correct: 200, wrong: 0, blank: 0, votesNotFound: 0 });
  });
});

// Two of the nine meetings set aside in the rehearsal and opened on 2026-12-28. What they showed is set
// out in eval/README.md under that date; the rules are tested on made-up words in
// pittsburgh-round-two.test.ts.
const pittsburghOpened = ["pittsburgh-12131", "pittsburgh-12124"];
const havePittsburghOpened = existsSync(citiesPath) && pittsburghOpened.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!havePittsburghOpened)("two Pittsburgh meetings opened on 2026-12-28, against the clerk's records", () => {
  const votesOf = (reading: Reading, fileNumber: string) => reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === fileNumber))?.votes ?? [];
  const members = (reading: Reading, fileNumber: string, vote: string | null) =>
    votesOf(reading, fileNumber)
      .filter((entry) => entry.vote === vote)
      .map((entry) => entry.memberId);

  it("pittsburgh-12131: three roll calls have no names, and the first two calls of the others are placed by the calling order", () => {
    const { reading, score } = load("pittsburgh-12131");
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 21, found: 21, resultCorrect: 21, resultWrong: 0, resultNone: 0, votes: 189, correct: 99, wrong: 0, blank: 90, votesNotFound: 0 });
    expect(score.extraDecisions).toEqual([]);
    // Five committees, five roll calls. In three of them the clerk is not heard at all.
    const voteCalls = reading.rollCalls.filter((rollCall) => rollCall.kind === "vote");
    expect(voteCalls.map((rollCall) => rollCall.calls.length)).toEqual([9, 0, 8, 0, 0]);
    expect(reading.decisions.map((decision) => decision.items.length)).toEqual([13, 4, 1, 1, 2]);
    expect(reading.decisions.map((decision) => decision.result)).toEqual(["passed", "passed", "passed", "passed", "passed"]);
    // "Please take the roll. Aye. Aye. Aye. President, aye. 8 ayes.": eight of nine, and no name. All blank.
    for (const index of [1, 3, 4]) expect(reading.decisions[index].votes.every((vote) => vote.vote === null)).toBe(true);
    expect(reading.decisions[1].announcedAyes).toBe(8);
    // "Bill 917" is 2026-0917.
    expect(reading.decisions[4].items.map((item) => item.fileNumber)).toEqual(["2026-1000", "2026-0917"]);
    // "...take the roll? Aye. Ronco? Aye. Miss Gross? Aye.": two calls for the two places before Gross.
    expect(voteCalls[0].calls.slice(0, 2).map((call) => [call.memberId, call.matchedBy, call.answer])).toEqual([
      ["charland", "position", "aye"],
      ["coghill", "position", "aye"],
    ]);
    // "Mr. Chairman? Aye. Mr. Buckler? Aye. Ms. Gross? Aye."
    expect(voteCalls[2].calls.slice(0, 2).map((call) => [call.calledAs, call.memberId, call.matchedBy])).toEqual([
      ["Chairman", "charland", "position"],
      ["Buckler", "coghill", "position"],
    ]);
    // Called and not heard, with no count announced: blank. The clerk has one of them aye and the other absent.
    expect(members(reading, "2026-1006", null)).toEqual(["mosley", "wilson"]);
    // Not called, with no count announced: blank, not absent.
    expect(members(reading, "2026-1012", null)).toEqual(["mosley"]);
    expect(reading.decisions.flatMap((decision) => decision.votes).some((vote) => vote.vote === "absent")).toBe(false);
  });

  it("pittsburgh-12124: bills named by three digits are found, and a roll call that was interrupted costs one bill its votes, not eight bills", () => {
    const { reading, score } = load("pittsburgh-12124");
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 19, found: 19, resultCorrect: 19, resultWrong: 0, resultNone: 0, votes: 171, correct: 164, wrong: 0, blank: 7, votesNotFound: 0 });
    expect(score.extraDecisions).toEqual([]);
    expect(reading.decisions.map((decision) => decision.items.length)).toEqual([1, 7, 1, 2, 2, 1, 3, 2]);
    // "With an affirmative recommendation, Bill 975, ...", and "121st Street" for "1 21st Street".
    expect(reading.decisions[6].items.map((item) => item.fileNumber)).toEqual(["2026-0975", "2026-0976", "2026-0992"]);
    expect(reading.decisions[7].items.map((item) => item.fileNumber)).toEqual(["2026-0977", "2026-0978"]);
    // The first roll call is broken off after "Mr. Charlan. No on 847." and taken up again half a
    // minute later with "No on 847. No on 847." from nobody the words name. On 847 only the members
    // who say their own no are stated; the clerk's count for it is 5 ayes, 4 noes.
    expect(members(reading, "2026-0847", "no")).toEqual(["salinetro", "warwick"]);
    expect(members(reading, "2026-0847", null)).toEqual(["charland", "coghill", "gross", "lavelle", "mosley", "strassburger", "wilson"]);
    expect(reading.decisions[0]).toMatchObject({ result: "passed", announcedAyes: 5, announcedNoes: 4 });
    // "And on bills 982, 983, 984, 985, 986, 987, and 994, 9 ayes.": nine seated, so every one of them.
    expect(reading.decisions[1]).toMatchObject({ announcedAyes: 9, checks: { matchesAnnouncement: true } });
    expect(members(reading, "2026-0994", "aye")).toHaveLength(9);
    expect(votesOf(reading, "2026-0994").filter((entry) => entry.settledBy === "count").map((entry) => entry.memberId)).toEqual(["charland", "coghill"]);
  });
});

// Pittsburgh's four meetings of the locked test, read blind and scored once on 2026-12-28 and opened
// afterwards. What they showed is set out in eval/README.md under "Pittsburgh, third round"; the rules
// are tested on made-up words in pittsburgh-round-three.test.ts.
const pittsburghLocked = ["pittsburgh-12160", "pittsburgh-12167", "pittsburgh-12183", "pittsburgh-12192"];
const havePittsburghLocked = existsSync(citiesPath) && pittsburghLocked.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!havePittsburghLocked)("Pittsburgh's four meetings of the locked test, opened after it was run, against the clerk's records", () => {
  const blanks = (reading: Reading, fileNumber: string) =>
    (reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === fileNumber))?.votes ?? []).filter((vote) => vote.vote === null).map((vote) => vote.memberId);
  const sizes = (reading: Reading) => reading.decisions.map((decision) => decision.items.length);

  it("pittsburgh-12167: the first committee's vote is on its four bills, not on the 27 read and referred before it", () => {
    const { reading, score } = load("pittsburgh-12167");
    expect(counts(score)).toEqual({ rows: 23, found: 23, resultCorrect: 23, resultWrong: 0, resultNone: 0, votes: 207, correct: 207, wrong: 0, blank: 0, votesNotFound: 0 });
    // "Councilperson Strasburger presents 1209, Report of the Committee on Finance and Law": no "Bill"
    // before the number, so the report was not heard, and the vote once listed 31 bills. The four
    // old numbers were the same then. The count of bills stated with no vote in the record was 27 of 50.
    expect(sizes(reading)).toEqual([1, 4, 1, 12, 1, 4]);
    expect(reading.decisions[1].items.map((item) => item.fileNumber)).toEqual(["2026-1165", "2026-1170", "2026-1185", "2026-1186"]);
    expect(score).toMatchObject({ stated: 23, statedNotRecorded: 0, statedNotRecordedFiles: [] });
    expect(score.extraDecisions).toEqual([]);
  });

  it("pittsburgh-12183: a roll call whose ayes are written “I”, two bills the clerk stumbled on, and no bill that was only read", () => {
    const { reading, score } = load("pittsburgh-12183");
    expect(counts(score)).toEqual({ rows: 24, found: 24, resultCorrect: 24, resultWrong: 0, resultNone: 0, votes: 216, correct: 204, wrong: 0, blank: 12, votesNotFound: 0 });
    expect(score).toMatchObject({ stated: 24, statedNotRecorded: 0 });
    expect(sizes(reading)).toEqual([14, 5, 1, 1, 3]);
    // "presents the 1255, report of the Committee on Finance and Law": once 46 bills, 33 of them only read.
    // "Ordinances amending the— or Bill 1199, …" is among the fourteen.
    expect(reading.decisions[0].items.map((item) => item.fileNumber)).toContain("2026-1199");
    // "Bill 1183, resolution authorizing the mayor and the director— I'm sorry, Bill 1187, …"
    expect(reading.decisions[1].items.map((item) => item.fileNumber)).toEqual(["2026-1011", "2026-1187", "2026-1188", "2026-1189", "2026-1190"]);
    // "Mr. Charlene, I. Miss Gross, I. … Miss Warwick, no on 1117, and I. on the others. … Yays and 1 no
    // on 1117, I believe. 1117, yes. 9 ayes on all other bills."
    const onGames = reading.decisions[2];
    expect(onGames.items.map((item) => item.fileNumber)).toEqual(["2026-1117"]);
    expect(onGames).toMatchObject({ result: "passed", announcedAyes: null, announcedNoes: 1 });
    expect(onGames.votes.filter((vote) => vote.vote === "no").map((vote) => vote.memberId)).toEqual(["warwick"]);
    expect(blanks(reading, "2026-1117")).toEqual(["coghill", "lavelle", "wilson"]);
    expect(reading.decisions[3]).toMatchObject({ announcedAyes: 9, checks: { matchesAnnouncement: true } });
    expect(blanks(reading, "2026-1005")).toEqual([]);
    // The last roll call: two members had registered their ayes and left, and the president's answer
    // and the count are one word, "nannies". No count, so three blanks on each of three bills.
    expect(blanks(reading, "2026-1069")).toEqual(["coghill", "lavelle", "wilson"]);
  });

  it("pittsburgh-12192: called and not heard with both sides counted is absent; a count the answers contradict settles nothing", () => {
    const { reading, score } = load("pittsburgh-12192");
    expect(counts(score)).toEqual({ rows: 15, found: 15, resultCorrect: 15, resultWrong: 0, resultNone: 0, votes: 135, correct: 125, wrong: 0, blank: 10, votesNotFound: 0 });
    expect(score).toMatchObject({ stated: 14, statedNotRecorded: 0 });
    expect(sizes(reading)).toEqual([5, 2, 1, 1, 2, 1, 1, 1, 1]);
    // "Mr. Mosley." and nothing, six times, each with "8 ayes, 0 nos" and eight ayes heard.
    for (const decision of reading.decisions.slice(0, 6)) {
      expect(decision.votes.find((vote) => vote.memberId === "mosley")).toMatchObject({ vote: "absent", settledBy: "count" });
      expect(decision.votes.filter((vote) => vote.vote === null)).toEqual([]);
    }
    // The seventh: two members called and not heard, seven ayes heard, eight counted. One of the two.
    expect(blanks(reading, "2026-1218")).toEqual(["mosley", "salinetro"]);
    // The motion to reconsider: "5 ayes, 3 nos" aloud, 5 and 2 heard. The clerk's record has 6 and 3.
    expect(reading.decisions[7].votes.filter((vote) => vote.vote === null).map((vote) => vote.memberId)).toEqual(["mosley", "strassburger"]);
    // The vote on the bill: six noes heard, "3 ayes, 5 nos" aloud. The clerk's record has six noes.
    expect(reading.decisions[8]).toMatchObject({ result: "failed", announcedAyes: 3, announcedNoes: 5 });
    expect(reading.decisions[8].votes.filter((vote) => vote.vote === null).map((vote) => vote.memberId)).toEqual(["charland", "coghill", "lavelle", "mosley", "salinetro", "wilson"]);
  });

  it("pittsburgh-12160: a member called and not heard stays blank when only the ayes are counted", () => {
    const { reading, score } = load("pittsburgh-12160");
    expect(counts(score)).toEqual({ rows: 24, found: 24, resultCorrect: 24, resultWrong: 0, resultNone: 0, votes: 216, correct: 212, wrong: 0, blank: 4, votesNotFound: 0 });
    expect(score).toMatchObject({ stated: 24, statedNotRecorded: 0 });
    expect(sizes(reading)).toEqual([5, 3, 7, 2, 1, 1, 5]);
    // "Mr. Charlan? … Mr. Charlan? Mr. Coghill? Aye. … 8 ayes."
    expect(blanks(reading, "2026-1095")).toEqual(["charland"]);
    expect(blanks(reading, "2026-1116")).toEqual(["coghill"]);
    expect(reading.decisions.flatMap((decision) => decision.votes).some((vote) => vote.vote === "absent")).toBe(false);
  });
});

// Three Denver meetings of April and May 2026, read once rosters went by date. In each, the count of
// members present at the start, or of ayes in a vote, was short of the answers heard with more members
// who could own what was missing than there was missing, and the reader gave it to some of them.
const shortCounts = ["denver-12714", "denver-12761", "denver-12639"];
const haveShortCounts = existsSync(citiesPath) && shortCounts.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveShortCounts)("Denver meetings in which a count was short and more than one member could own the rest, against the clerk's records", () => {
  const votesOf = (reading: Reading, file: string) => reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === file))?.votes ?? [];
  const voteOf = (reading: Reading, file: string, member: string) => votesOf(reading, file).find((vote) => vote.memberId === member);

  it("denver-12714: twelve ayes, eleven heard, two names not heard: neither member is given the twelfth", () => {
    // 0:56:56, the block of 28 bills: "Sawyer? Aye. I'll be the next. Flynn? Aye." and nobody called
    // between Hinds and Parady. The clerk has Alvidrez aye and Lewis absent. Until 2026-12-28 the
    // reader had them exchanged on all 28: 56 wrong votes. Now 56 blanks.
    const { reading, score } = load("denver-12714");
    expect(counts(score)).toEqual({ rows: 33, found: 33, resultCorrect: 33, resultWrong: 0, resultNone: 0, votes: 429, correct: 361, wrong: 0, blank: 68, votesNotFound: 0 });
    const block = reading.decisions.find((decision) => decision.items.length === 28);
    expect(block).toBeDefined();
    for (const member of ["alvidrez", "lewis"]) {
      const vote = block?.votes.find((candidate) => candidate.memberId === member);
      expect(vote).toMatchObject({ vote: null, settledBy: null });
      expect(vote?.blankReason).toContain("The name was not heard in this roll call. The clerk announced 12 ayes and 11 were heard; more than one member could be the missing aye.");
    }
    // The roll call at the start: "12 members present", ten heard, Gilmore and Lewis called with no
    // answer written, and Parady's name written "Herdy". Three could be the two missing: none is stated.
    expect(reading.rollCalls[0].kind).toBe("attendance");
    expect(reading.rollCalls[0].calls.filter((call) => call.answer === "present" && call.settledBy === "count")).toEqual([]);
  });

  it("denver-12761: a member called at the start with no answer is not taken as present, and is absent from the first complete count on", () => {
    // "10 members present", eight heard, Torres called with nothing coming back and two names not
    // heard. Torres had been "present by count", so every later count was "complete without this
    // member" and left blank, and in the block a vote the count needed could have been Torres's.
    const { reading, score } = load("denver-12761");
    expect(counts(score)).toEqual({ rows: 29, found: 29, resultCorrect: 29, resultWrong: 0, resultNone: 0, votes: 377, correct: 370, wrong: 0, blank: 7, votesNotFound: 0 });
    // The twenty-ninth is the nomination of an acting president pro tem at 0:04:53, voted with no
    // number said: "I nominate Councilmember Gonzalez Gutierrez to serve as acting president pro tem."
    // "10 ayes" and no word of a result. Ten ayes of thirteen seated, no noes counted and none heard:
    // the motion carried, and the result is given in the count's own words.
    const nomination = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-0894"));
    expect(nomination?.items[0].how).toBe("title");
    expect(nomination).toMatchObject({ result: "passed", resultWords: "10 ayes" });
    const block = reading.decisions.find((decision) => decision.items.length > 10);
    expect(block?.votes.find((vote) => vote.memberId === "torres")).toMatchObject({ vote: "absent", settledBy: "not-called" });
    expect(block?.votes.find((vote) => vote.memberId === "kashmann")).toMatchObject({ vote: "aye", settledBy: "count" });
  });

  it("denver-12639: four names not heard for two ayes are all left blank, and the member away all evening is absent", () => {
    // At the start "12 members present" with eleven heard: Kashmann called with no answer, Alvidrez's
    // name in the words before the roll call. Kashmann had been "present by count" and was then given
    // an aye at 2:55:48 that was Parady's.
    const { reading, score } = load("denver-12639");
    expect(counts(score)).toEqual({ rows: 49, found: 49, resultCorrect: 49, resultWrong: 0, resultNone: 0, votes: 637, correct: 627, wrong: 1, blank: 9, votesNotFound: 0 });
    // The forty-ninth is the proclamation at 0:20:23. A member says in the debate "sorry that I'm going
    // to have to abstain", naming nobody; then "Sawyer, abstain." and "11 ayes" with eleven heard.
    expect(voteOf(reading, "26-0511", "sawyer")).toMatchObject({ vote: "abstain", settledBy: "heard" });
    expect(voteOf(reading, "26-0207", "kashmann")).toMatchObject({ vote: "absent", settledBy: "not-called" });
    for (const member of ["alvidrez", "lewis", "parady"]) expect(voteOf(reading, "26-0207", member)).toMatchObject({ vote: null, settledBy: null });
    // The one wrong vote left is an answer written "Aye" where the clerk has a no (26-0206, Flynn).
  });
});

// Two Denver meetings of April 2026 whose block list the reader had mostly not read, and one of June
// in which the president is called by her title.
const longLists = ["denver-12667", "denver-12639", "denver-12691", "denver-12718"];
const haveLongLists = existsSync(citiesPath) && longLists.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!haveLongLists)("Denver meetings of April to June 2026 read after the first eight were opened, against the clerk's records", () => {
  const blockOf = (reading: Reading) => reading.decisions.find((decision) => decision.items.filter((item) => item.how === "block-list").length > 10);
  const blockOfShort = (reading: Reading) => reading.decisions.find((decision) => decision.items.filter((item) => item.how === "block-list").length > 3);
  const notFound = (score: MeetingScore) => score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber);

  it("denver-12667: the series said again in the middle of the list, and seven numbers written as one word", () => {
    // "26-0262, 26-0263, the rest series of 26, 0264, 0625, 0266, ..., 0291, 0326047304740493049404950496."
    // Until 2026-12-28 the list ended at "the rest": 18 of its numbers read, 22 of 58 decisions found.
    const { reading, score } = load("denver-12667");
    expect(counts(score)).toEqual({ rows: 58, found: 56, resultCorrect: 56, resultWrong: 0, resultNone: 0, votes: 754, correct: 715, wrong: 0, blank: 13, votesNotFound: 26 });
    const block = blockOf(reading);
    expect(block?.items).toHaveLength(52);
    const files = block?.items.map((item) => item.fileNumber) ?? [];
    for (const file of ["26-0264", "26-0266", "26-0291", "26-0326", "26-0473", "26-0496"]) expect(files).toContain(file);
    // "260436" and "0625" are on no agenda: 26-0463 and 26-0265, each with two digits changed places.
    // Nobody was heard to read those two numbers, so they are not stated; the roll call's notes name them.
    expect(notFound(score).sort()).toEqual(["26-0265", "26-0463"]);
    const problems = reading.rollCalls[block?.rollCall ?? 0].problems;
    expect(problems).toContain("0625 was read in the list of items but is not on the agenda.");
    expect(problems.some((problem) => problem.includes("has 2 items the list did not name as it could be read: 26-0463, 26-0265"))).toBe(true);
  });

  it("denver-12639: words of the reader's own inside the list, a number broken off, and two numbers of last year's series", () => {
    // "..., 0393, scrolling, 0385, ..., 0402, getting stuck here, 0403, ..., 0430. 0388, ..., 0366, 18—
    // oh, 25, 1861, 25, 2086. 260336." Until 2026-12-28 the reader had the last thirteen numbers, one by
    // one, and none of the first twenty-eight.
    const { reading } = load("denver-12639");
    const block = blockOf(reading);
    expect(block?.items).toHaveLength(41);
    expect(block?.items.every((item) => item.how === "block-list")).toBe(true);
    const files = block?.items.map((item) => item.fileNumber) ?? [];
    for (const file of ["26-0382", "26-0385", "26-0403", "26-0430", "26-0388", "25-1861", "25-2086", "26-0336"]) expect(files).toContain(file);
    expect(reading.rollCalls[block?.rollCall ?? 0].problems.filter((problem) => problem.includes("list of items"))).toEqual([]);
  });

  it("denver-12718: four items the clerk has in the block were never read into the motion, and the roll call says so", () => {
    // "..., 0672, 0674, 0675, Oh my gosh, that's it." The motion is on the resolutions and on the bills
    // on final consideration; the list as spoken stops one resolution short and reads none of the
    // bills. The clerk has all four in the block. Nobody was heard to read their numbers, so no
    // decision is stated on them; the note names them.
    const { reading, score } = load("denver-12718");
    expect(counts(score)).toEqual({ rows: 61, found: 57, resultCorrect: 57, resultWrong: 0, resultNone: 0, votes: 793, correct: 722, wrong: 0, blank: 19, votesNotFound: 52 });
    expect(notFound(score).sort()).toEqual(["26-0590", "26-0597", "26-0633", "26-0676"]);
    const block = blockOf(reading);
    expect(block?.items).toHaveLength(47);
    expect(reading.rollCalls[block?.rollCall ?? 0].problems).toContain(
      "The part of the agenda this block covers has 4 items the list did not name as it could be read: 26-0676, 26-0597, 26-0633, 26-0590. Nothing else in the meeting names them either. No decision is stated on them, because nobody was heard to read their numbers into the motion.",
    );
  });

  it("denver-12691: the president, called by her title in every roll call, may own the aye that is missing", () => {
    // 1:57:56: "Watson? Aye. Madam President, aye." and "12 ayes" with eleven heard. "President" matches
    // nobody on the roster, in this roll call and in the others, so the president is named in none.
    // Gilmore, absent all evening, is not heard either. Until 2026-12-28 Gilmore was given the twelfth
    // aye and the president was printed absent.
    const { reading, score } = load("denver-12691");
    expect(counts(score)).toEqual({ rows: 18, found: 18, resultCorrect: 18, resultWrong: 0, resultNone: 0, votes: 234, correct: 186, wrong: 0, blank: 48, votesNotFound: 0 });
    // The eighteenth is the proclamation read into the block after the resolutions, out of the agenda's
    // order and with its kind: "0563, 0564. And the proclamation, 0643. 0643."
    const blockFiles = blockOfShort(reading)?.items.map((item) => item.fileNumber) ?? [];
    expect(blockFiles).toContain("26-0643");
    expect(blockFiles).toContain("26-0552");
    // 0:45:32: "I move to postpone Council Resolution 260562 … roll call on approval only of Council
    // Resolution 0562 … 11 ayes. Council Resolution 0562 has been postponed to May 18th, 2026." The
    // words before the roll call were misheard, no result was read, and by the count of its ayes a
    // flyer said the resolution passed. The result says what the vote was on.
    const first = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-0562"));
    expect(first).toMatchObject({ motion: "procedural", putOff: "postponed", result: "passed", resultWords: "has been postponed" });
    expect(score.passedNotSo).toBe(0);
    const postponement = reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === "26-0392"));
    for (const member of ["gilmore", "sandoval"]) expect(postponement?.votes.find((vote) => vote.memberId === member)).toMatchObject({ vote: null, settledBy: null });
  });
});

// Eight Pittsburgh meetings of February to June 2026, opened on 2026-12-28 with eight twins kept unseen.
// What they showed is set out in eval/README.md under "Pittsburgh, first half of 2026"; the rules are
// tested on made-up words in pittsburgh-first-half.test.ts.
const pittsburghFirstHalf = ["pittsburgh-12000", "pittsburgh-11985", "pittsburgh-11970", "pittsburgh-11956", "pittsburgh-11944", "pittsburgh-11931", "pittsburgh-11915", "pittsburgh-11893"];
const havePittsburghFirstHalf = existsSync(citiesPath) && pittsburghFirstHalf.every((key) => pathsFor(key).every((path) => existsSync(path)));

describe.skipIf(!havePittsburghFirstHalf)("eight Pittsburgh meetings of February to June 2026, against the clerk's records", () => {
  const sizes = (reading: Reading) => reading.decisions.map((decision) => decision.items.length);
  const on = (reading: Reading, fileNumber: string) => reading.decisions.find((decision) => decision.items.some((item) => item.fileNumber === fileNumber));
  const wrongVotes = (score: MeetingScore) => score.rowScores.flatMap((row) => row.votes.filter((vote) => vote.outcome === "wrong").map((vote) => [row.row.fileNumber, vote.memberId, vote.clerk, vote.ours]));

  it("pittsburgh-11970: “President” written as “present”, “Ayes, 8. No, 0.”, two calls joined, and a result nobody said", () => {
    const { reading, score } = load("pittsburgh-11970");
    expect(counts(score)).toEqual({ rows: 17, found: 17, resultCorrect: 17, resultWrong: 0, resultNone: 0, votes: 153, correct: 152, wrong: 1, blank: 0, votesNotFound: 0 });
    expect(score).toMatchObject({ stated: 17, statedNotRecorded: 0 });
    expect(sizes(reading)).toEqual([2, 3, 5, 1, 2, 4]);
    // "Mr. Wilson. Mr. Lavelle, present. Aye. Ayes, 8. No, 0. The bill … is passed." Lavelle was once
    // read as "present" and the missing aye given to Wilson: six wrong votes and no result.
    const second = on(reading, "2026-0288");
    expect(second?.votes.find((vote) => vote.memberId === "lavelle")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(second?.votes.find((vote) => vote.memberId === "wilson")).toMatchObject({ vote: "absent", settledBy: "count" });
    expect(second).toMatchObject({ announcedAyes: 8, announcedNoes: 0, result: "passed", resultWords: "is passed" });
    // "Mr. Calkill. … Mr. Wilson and Mr. Lavelle, President. Aye. Aye seven no zero."
    const first = on(reading, "2026-0420");
    expect(first).toMatchObject({ announcedAyes: 7, announcedNoes: 0 });
    expect(first?.votes.filter((vote) => vote.vote === "absent").map((vote) => vote.memberId)).toEqual(["coghill", "wilson"]);
    // "Ayes 8, noes 0. Thank you. And finally, Councilman…": no result is said, and the count is one.
    expect(on(reading, "2026-0408")).toMatchObject({ result: "passed", resultWords: "8 ayes, 0 noes" });
    // The one that differs: the record has Coghill out of the room on 2026-0420 and aye on 2026-0450,
    // and one roll call decided both (eval/scoring.md).
    expect(wrongVotes(score)).toEqual([["2026-0450", "coghill", "aye", "absent"]]);
  });

  it("pittsburgh-11944: thirteen votes where the record and the recording differ, and the reader follows the recording", () => {
    const { reading, score } = load("pittsburgh-11944");
    expect(counts(score)).toEqual({ rows: 13, found: 13, resultCorrect: 13, resultWrong: 0, resultNone: 0, votes: 117, correct: 104, wrong: 13, blank: 0, votesNotFound: 0 });
    expect(sizes(reading)).toEqual([5, 5, 3]);
    // Eight names called and "8 ayes, 0 nos" in each of three roll calls; Charland is in none of them,
    // and the meeting ends "motion to excuse the absent member". The record has him aye on every bill.
    expect(wrongVotes(score).every(([, memberId, clerk, ours]) => memberId === "charland" && clerk === "aye" && ours === "absent")).toBe(true);
    expect(reading.decisions.every((decision) => decision.announcedAyes === 8 && decision.announcedNoes === 0)).toBe(true);
  });

  it("pittsburgh-11931: a bill amended by voice just before the roll call, and the bills the clerk counts by name", () => {
    const { reading, score } = load("pittsburgh-11931");
    expect(counts(score)).toEqual({ rows: 17, found: 17, resultCorrect: 17, resultWrong: 0, resultNone: 0, votes: 153, correct: 153, wrong: 0, blank: 0, votesNotFound: 0 });
    expect(score).toMatchObject({ stated: 17, statedNotRecorded: 0 });
    expect(sizes(reading)).toEqual([2, 1, 4, 2, 1, 7]);
    // "…Bill 260 1 … And Bill 2C2 … I have to abstain on Bill 260. Aye on all other bills. 9 ayes on
    // Bills 258, 259, 261, and 262. 8 ayes, 1 abstention on Bill 260."
    expect(on(reading, "2026-0260")?.votes.find((vote) => vote.memberId === "lavelle")).toMatchObject({ vote: "abstain", settledBy: "exception" });
    expect(on(reading, "2026-0260")?.votes.filter((vote) => vote.vote === "aye")).toHaveLength(8);
    expect(on(reading, "2026-0259")?.items.map((item) => item.fileNumber)).toEqual(["2026-0258", "2026-0259", "2026-0261", "2026-0262"]);
    expect(on(reading, "2026-0259")).toMatchObject({ announcedAyes: 9 });
    // 2026-0300, a paper whose title was matched where the recording is poor, is no longer stated.
    expect(on(reading, "2026-0300")).toBeUndefined();
    // "Bill 290 has been amended. Any further discussion on the bills?": once the roll call was on 290 alone.
    expect(reading.decisions[5].items.map((item) => item.fileNumber)).toEqual(["2026-0254", "2026-0255", "2026-0256", "2026-0257", "2026-0274", "2026-0275", "2026-0290"]);
  });

  it("pittsburgh-12000: a bill recommitted by voice before the roll call is not stated", () => {
    const { reading, score } = load("pittsburgh-12000");
    expect(counts(score)).toEqual({ rows: 14, found: 14, resultCorrect: 14, resultWrong: 0, resultNone: 0, votes: 126, correct: 126, wrong: 0, blank: 0, votesNotFound: 0 });
    expect(score).toMatchObject({ stated: 14, statedNotRecorded: 0 });
    // "I am motioning to recommit Bill 2026-0414 … Bill 0414 will be on tomorrow's standing committee agenda."
    expect(on(reading, "2026-0414")).toBeUndefined();
    expect(on(reading, "2026-0532")?.items.map((item) => item.fileNumber)).toEqual(["2026-0532", "2026-0533", "2026-0534", "2026-0535"]);
  });

  it("pittsburgh-11985, 11956, 11915 and 11893: every row found and every vote right, before and after", () => {
    const expected: Record<string, { rows: number; votes: number; sizes: number[] }> = {
      "pittsburgh-11985": { rows: 16, votes: 144, sizes: [4, 1, 5, 1, 1, 4] },
      "pittsburgh-11956": { rows: 23, votes: 207, sizes: [5, 10, 2, 1, 1, 4] },
      "pittsburgh-11915": { rows: 15, votes: 135, sizes: [1, 3, 3, 1, 7] },
      "pittsburgh-11893": { rows: 12, votes: 108, sizes: [4, 2, 2, 2, 2] },
    };
    for (const [key, want] of Object.entries(expected)) {
      const { reading, score } = load(key);
      expect(counts(score)).toEqual({ rows: want.rows, found: want.rows, resultCorrect: want.rows, resultWrong: 0, resultNone: 0, votes: want.votes, correct: want.votes, wrong: 0, blank: 0, votesNotFound: 0 });
      expect(score.statedNotRecorded).toBe(0);
      expect(sizes(reading)).toEqual(want.sizes);
    }
  });
});

describe.skipIf(!haveData)("whole development meetings against the clerks' records", () => {
  it("denver-13100: every row found, no wrong vote, 19 blanks", () => {
    const { reading, score } = load("denver-13100");
    expect(reading.rollCalls).toHaveLength(14);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 34, found: 34, resultCorrect: 34, resultWrong: 0, resultNone: 0, votes: 442, correct: 423, wrong: 0, blank: 19, votesNotFound: 0 });
    expect(score.noFileRows).toHaveLength(1);
    expect(score.extraDecisions).toEqual([]);
  });

  it("denver-13112: every row found, no wrong vote, 3 blanks", () => {
    const { reading, score } = load("denver-13112");
    expect(reading.rollCalls).toHaveLength(10);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 40, found: 40, resultCorrect: 40, resultWrong: 0, resultNone: 0, votes: 520, correct: 517, wrong: 0, blank: 3, votesNotFound: 0 });
  });

  it("pittsburgh-12187: every row found, every vote right", () => {
    const { reading, score } = load("pittsburgh-12187");
    expect(reading.rollCalls).toHaveLength(2);
    expect(reading.decisions).toHaveLength(3);
    expect(counts(score)).toEqual({ rows: 14, found: 14, resultCorrect: 14, resultWrong: 0, resultNone: 0, votes: 126, correct: 126, wrong: 0, blank: 0, votesNotFound: 0 });
  });

  it("oakland-9622: one row is not on the public agenda; two votes differ from the clerk's record", () => {
    const { reading, score } = load("oakland-9622");
    expect(reading.rollCalls).toHaveLength(16);
    // The scheduling motion (its file is not on the public agenda) and the opening of the third hearing.
    expect(reading.unlinked).toEqual([7, 12]);
    expect(counts(score)).toEqual({ rows: 49, found: 46, resultCorrect: 46, resultWrong: 0, resultNone: 0, votes: 392, correct: 366, wrong: 2, blank: 0, votesNotFound: 24 });
    // Item 5.2 has four pieces: a resolution accepting a petition's certification, and then one of
    // three: A, an ordinance enacting the measure; B, a resolution sending it to the voters; C, a
    // resolution ordering a report. "…to adopt the resolution accepting the certification …, and to
    // adopt Option B". All four were stated as passed together, the ordinance among them. The two the
    // motion names are stated, and nothing about A and C, which the clerk's record has as "No Action
    // Taken" and "Not Adopted".
    expect(reading.decisions.filter((decision) => decision.rollCall === 6).map((decision) => [decision.kind, decision.motion, decision.result, decision.items.map((item) => item.fileNumber)])).toEqual([["together", "passage", "passed", ["27-0173", "27-0175"]]]);
    expect(score.passedNotSo).toBe(0);
    const notFound = score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber);
    expect(notFound).toEqual(["27-0174", "27-0176", "27-0302"]);
    // Item 6.14: the clerk's record has Houston and Ramachandran abstaining. In the recording the clerk
    // reads out Jenkins and Ramachandran. The reader follows the recording.
    const wrong = score.rowScores.flatMap((row) => row.votes.filter((vote) => vote.outcome === "wrong").map((vote) => [row.row.fileNumber, vote.memberId, vote.clerk, vote.ours]));
    expect(wrong).toEqual([
      ["27-0216", "houston", "abstain", "aye"],
      ["27-0216", "jenkins", "aye", "abstain"],
    ]);
  });

  it("oakland-9622: a debate runs on through a procedural vote on the same item", () => {
    // Item 5.4 (27-0288) is taken up at 1:29, the council votes that it is urgent at 1:31, and then
    // debates it until the vote at 1:42. The item is named again only when its resolution is read
    // out just before that vote. The debate is everything since the urgency vote.
    const { reading, roster } = load("oakland-9622");
    const decision = reading.decisions.find((candidate) => candidate.motion === "passage" && candidate.items.some((item) => item.fileNumber === "27-0288"));
    expect(decision).toBeDefined();
    if (!decision) return;
    const minutes = (decision.floor.endMs - decision.floor.startMs) / 60_000;
    expect(minutes).toBeGreaterThan(9);
    expect(minutes).toBeLessThan(11);
    const { words } = JSON.parse(readFileSync(pathsFor("oakland-9622")[0], "utf8")) as { words: Word[] };
    const confirmed = findTurns(words, roster, decision.floor).filter((turn) => turn.acknowledged || turn.closedByChair);
    expect(confirmed.map((turn) => turn.memberId)).toEqual(["ramachandran"]);
  });

  it("in total", () => {
    const total = addScores(keys.map((key) => load(key).score));
    expect(counts(total)).toEqual({ rows: 137, found: 134, resultCorrect: 134, resultWrong: 0, resultNone: 0, votes: 1480, correct: 1432, wrong: 2, blank: 22, votesNotFound: 24 });
  });

  it("stays quick enough to run inside one transaction", () => {
    const [wordsPath, agendaPath] = pathsFor("oakland-9622");
    const cities = JSON.parse(readFileSync(citiesPath, "utf8")) as City[];
    const { words } = JSON.parse(readFileSync(wordsPath, "utf8")) as { words: Word[] };
    const { lines, date } = JSON.parse(readFileSync(agendaPath, "utf8")) as { lines: AgendaLine[]; date?: string };
    const oakland = cities.find((candidate) => candidate.slug === "oakland");
    const roster = oakland ? rosterOn(oakland, date) : [];
    // A fresh copy of the words, so nothing is reused from the tests above.
    const copy = words.map((word) => ({ ...word }));
    const started = Date.now();
    readMeeting(copy, roster, lines);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
