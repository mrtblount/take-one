// Whole meetings, scored against the clerks' records. These numbers are the reader's result on the
// development meetings; a change that moves one shows up here.
//
// The whole-meeting transcripts may be kept out of the repository, so these tests skip when the data
// they need is not on disk. The excerpt tests beside this file always run.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findTurns, readMeeting, toExport } from "../../convex/reader/index";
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
  const { lines } = JSON.parse(readFileSync(agendaPath, "utf8")) as { lines: AgendaLine[] };
  const official = JSON.parse(readFileSync(officialPath, "utf8")) as OfficialSnapshot;
  const city = cities.find((candidate) => key.startsWith(`${candidate.slug}-`));
  if (!city) throw new Error(`no city for ${key}`);
  const reading = readMeeting(words, city.members, lines);
  return { reading, score: scoreMeeting(toExport(key, reading), official, cities), roster: city.members };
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
    // Mejía is on the roster and in no roll call of this meeting: nothing is stated for her.
    expect(reading.decisions.every((decision) => decision.votes.find((vote) => vote.memberId === "mejia")?.vote === null)).toBe(true);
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
    expect(reading.decisions.map((decision) => decision.items.length)).toEqual([5, 2, 2]);
    // 2026-1055 was passed by a roll call the transcript has six ayes and no names for: not found.
    expect(score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber)).toEqual(["2026-1055"]);
    expect(reading.decisions.flatMap((decision) => decision.votes).some((vote) => vote.vote === "absent")).toBe(false);
    expect(counts(score)).toEqual({ rows: 10, found: 9, resultCorrect: 9, resultWrong: 0, resultNone: 0, votes: 90, correct: 59, wrong: 5, blank: 17, votesNotFound: 9 });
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
    expect(postponed).toMatchObject({ motion: "procedural", result: "passed", resultWords: "has been postponed" });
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
    expect(counts(score)).toEqual({ rows: 59, found: 58, resultCorrect: 56, resultWrong: 0, resultNone: 2, votes: 472, correct: 462, wrong: 0, blank: 2, votesNotFound: 8 });
    // A member of the public asked the council "to pull and continue the item as 6.25". It was not
    // pulled; the reader cannot tell who is speaking, so the item is left out of the calendar.
    expect(notFound(score)).toEqual(["26-0905"]);
    const calendar = reading.decisions.find((decision) => decision.items.length > 20);
    expect(calendar).toMatchObject({ kind: "together", motion: "passage", result: "passed", announcedAyes: 6 });
    expect(calendar?.votes.find((vote) => vote.memberId === "jenkins")).toMatchObject({ vote: "excused", settledBy: "count" });
  });

  it("oakland-9559: the calendar is known by “Item 6 was approved”, and an urgency finding is not a vote on items that were on the agenda from the start", () => {
    const { reading, score } = load("oakland-9559");
    expect(reading.rollCalls).toHaveLength(31);
    // The urgency finding for six items named before it, two hearings of the joint meeting, and a
    // roll call on "5.5" that broke off and was taken again.
    expect(reading.unlinked).toEqual([1, 6, 7, 21, 22]);
    expect(counts(score)).toEqual({ rows: 51, found: 48, resultCorrect: 46, resultWrong: 0, resultNone: 2, votes: 408, correct: 382, wrong: 0, blank: 2, votesNotFound: 24 });
    expect(notFound(score).sort()).toEqual(["26-0753", "26-0754", "26-0869"]);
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
  });

  it("oakland-9538: an item the consent motion continues is left out, and the rest of the calendar is decided", () => {
    const { reading, score } = load("oakland-9538");
    expect(reading.rollCalls).toHaveLength(5);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 36, found: 35, resultCorrect: 35, resultWrong: 0, resultNone: 0, votes: 288, correct: 280, wrong: 0, blank: 0, votesNotFound: 8 });
    // "…to approve the consent calendar, which also includes continuing item 6. 5 to the next council meeting".
    expect(notFound(score)).toEqual(["26-0535"]);
  });
});

describe.skipIf(!haveData)("whole development meetings against the clerks' records", () => {
  it("denver-13100: every row found, no wrong vote, 18 blanks", () => {
    const { reading, score } = load("denver-13100");
    expect(reading.rollCalls).toHaveLength(14);
    expect(reading.unlinked).toEqual([]);
    expect(counts(score)).toEqual({ rows: 34, found: 34, resultCorrect: 34, resultWrong: 0, resultNone: 0, votes: 442, correct: 424, wrong: 0, blank: 18, votesNotFound: 0 });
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
    expect(counts(score)).toEqual({ rows: 49, found: 48, resultCorrect: 48, resultWrong: 0, resultNone: 0, votes: 392, correct: 382, wrong: 2, blank: 0, votesNotFound: 8 });
    const notFound = score.rowScores.filter((row) => row.decision === null).map((row) => row.row.fileNumber);
    expect(notFound).toEqual(["27-0302"]);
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
    expect(counts(total)).toEqual({ rows: 137, found: 136, resultCorrect: 136, resultWrong: 0, resultNone: 0, votes: 1480, correct: 1449, wrong: 2, blank: 21, votesNotFound: 8 });
  });

  it("stays quick enough to run inside one transaction", () => {
    const [wordsPath, agendaPath] = pathsFor("oakland-9622");
    const cities = JSON.parse(readFileSync(citiesPath, "utf8")) as City[];
    const { words } = JSON.parse(readFileSync(wordsPath, "utf8")) as { words: Word[] };
    const { lines } = JSON.parse(readFileSync(agendaPath, "utf8")) as { lines: AgendaLine[] };
    const roster = cities.find((candidate) => candidate.slug === "oakland")?.members ?? [];
    // A fresh copy of the words, so nothing is reused from the tests above.
    const copy = words.map((word) => ({ ...word }));
    const started = Date.now();
    readMeeting(copy, roster, lines);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
