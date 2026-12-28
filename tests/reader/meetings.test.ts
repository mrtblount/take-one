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
    expect(counts(total)).toEqual({ rows: 137, found: 136, resultCorrect: 136, resultWrong: 0, resultNone: 0, votes: 1480, correct: 1448, wrong: 2, blank: 22, votesNotFound: 8 });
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
