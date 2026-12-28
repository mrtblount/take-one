// Score one meeting's decisions against the clerk's official record.
//
//   npx tsx eval/score.ts <decisions-export.json> <official-snapshot.json> <cities.json> [--json]
//
// What is scored is set out in eval/README.md; how the clerk's rows are paired with decisions is set
// out in eval/scoring.md. This file only counts. It reads the answer key; the reader never does.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { matchClerkRows, normaliseClerkRecord, notAdoptedThere, sameVote, type ClerkItem, type ClerkRow, type ClerkVote } from "../convex/reader/match";
import { saysPassed } from "../convex/reader/read";
import { rosterOn } from "../convex/reader/roster";
import type { Answer, DecisionsExport, Member } from "../convex/reader/types";

export type City = { slug: string; name: string; legistar?: string; members: Member[] };

export type OfficialSnapshot = {
  client?: string;
  event?: { EventDate?: string | null };
  items: ClerkItem[];
  votesByEventItemId: Record<string, ClerkVote[] | undefined>;
};

export type VoteScore = {
  memberId: string;
  name: string;
  clerk: Answer;
  ours: Answer | null;
  outcome: "correct" | "wrong" | "blank";
};

export type RowScore = {
  row: ClerkRow;
  /** Position of the paired decision in the export, or null when the row was not found. */
  decision: number | null;
  atMs: number | null;
  ourResult: "passed" | "failed" | null;
  /** no-flag: the clerk recorded neither pass nor fail, so there is nothing to compare. */
  result: "correct" | "wrong" | "none" | "not-found" | "no-flag";
  votes: VoteScore[];
  /** People in the clerk's roll who are not on the roster, or whose vote value is not understood. Counted as blank. */
  strangers: number;
};

export type MeetingScore = {
  meetingKey: string;
  city: string;
  /** Rows of the clerk's record with recorded votes and a file number. Everything below is out of these. */
  rows: number;
  found: number;
  /** Rows that carry a pass or fail flag. */
  resultRows: number;
  resultCorrect: number;
  resultWrong: number;
  /** The decision was found but has no result. */
  resultNone: number;
  resultNotFound: number;
  /** Every member vote the clerk recorded in those rows. */
  votes: number;
  correct: number;
  wrong: number;
  /** Votes in found rows that the reader left blank, or members the decision does not list. */
  blank: number;
  /** Votes in rows that were not found. */
  votesNotFound: number;
  /** Rows with votes but no file number ("Block Vote", "Approval of the Consent Agenda"): reported, not scored. */
  noFileRows: ClerkRow[];
  /** Decisions in the export that were paired with no row. */
  extraDecisions: number[];
  /** Bills the reader states a decision on, of any kind: the different file numbers in its decisions. */
  stated: number;
  /**
   * Of those, the bills for which the clerk's record of this meeting has no vote at all. Every number
   * above is out of the clerk's rows, so none of them sees these: a bill that was only read and
   * referred, listed under somebody else's roll call, is called decided on a flyer and costs nothing
   * in the percentages. This count is what shows it.
   */
  statedNotRecorded: number;
  /** Their file numbers, as the reader gave them. Empty in a total. */
  statedNotRecordedFiles: string[];
  /**
   * Rows the reader states as passed whose action in the clerk's record says the item was not adopted
   * at that vote: continued, withdrawn, not adopted, no action taken. The row is found, the motion did
   * carry and every vote may agree, so none of the numbers above moves. The statement is false all the
   * same, and this count is what shows it.
   */
  passedNotSo: number;
  /** Their file numbers with the clerk's action. Empty in a total. */
  passedNotSoFiles: string[];
  /**
   * Files the reader states as passed in a decision that is paired with none of the file's rows, where
   * every row the clerk's record has for the file says it was not adopted at that vote. It happens
   * when a file is stated more than once in a meeting: the clerk's one row is paired with the
   * statement that agrees with it ("continued"), and the other, which says the item passed with the
   * consent calendar, is paired with nothing. `passedNotSo` counts paired rows, so it cannot see it,
   * and no other number does.
   */
  passedBeside: number;
  /** Their file numbers with the clerk's actions. Empty in a total. */
  passedBesideFiles: string[];
  rowScores: RowScore[];
};

/**
 * A file number as the reader's decisions and the clerk's rows are compared for `statedNotRecorded`:
 * without regard to spaces or capitals, and without the century ("2026-1183" and "26-1183" are one bill).
 */
export function billKey(fileNumber: string): string {
  return fileNumber
    .replace(/\s+/g, "")
    .toUpperCase()
    .replace(/^20(?=\d\d\D)/, "");
}

/**
 * The bills the reader states a decision on, and those among them that the clerk's record has no vote
 * for. `recorded` are the file numbers of the clerk's rows that have recorded votes.
 */
export function statedBills(decisions: DecisionsExport["decisions"], recorded: string[]): { stated: number; notRecorded: string[] } {
  const inRecord = new Set(recorded.map(billKey));
  const stated = new Map<string, string>();
  for (const decision of decisions) {
    for (const fileNumber of decision.fileNumbers) if (!stated.has(billKey(fileNumber))) stated.set(billKey(fileNumber), fileNumber);
  }
  const notRecorded: string[] = [];
  for (const [key, fileNumber] of stated) if (!inRecord.has(key)) notRecorded.push(fileNumber);
  return { stated: stated.size, notRecorded };
}

function cityFor(meetingKey: string, official: OfficialSnapshot, cities: City[]): City {
  const byClient = official.client ? cities.find((city) => city.legistar === official.client || city.slug === official.client) : undefined;
  const bySlug = cities.find((city) => meetingKey.startsWith(`${city.slug}-`));
  const city = byClient ?? bySlug;
  if (!city) throw new Error(`No city in cities.json matches ${meetingKey} (client ${official.client ?? "?"}).`);
  return city;
}

/** Score one meeting. Pure counting: the same inputs always give the same numbers. */
export function scoreMeeting(exported: DecisionsExport, official: OfficialSnapshot, cities: City[]): MeetingScore {
  const city = cityFor(exported.meetingKey, official, cities);
  // The members seated on the day of the meeting, as the clerk's record dates it. A record with no
  // date is scored against today's members, as every record was before members carried their days.
  const roster = rosterOn(city, official.event?.EventDate);
  const allRows = normaliseClerkRecord(official.items, official.votesByEventItemId, roster);
  const rows = allRows.filter((row) => row.fileNumber !== null);
  const noFileRows = allRows.filter((row) => row.fileNumber === null);
  const match = matchClerkRows(rows, exported.decisions);
  const nameOf = (memberId: string) => city.members.find((member) => member.id === memberId)?.name ?? memberId;
  const bills = statedBills(
    exported.decisions,
    rows.map((row) => row.fileNumber as string),
  );

  const score: MeetingScore = {
    meetingKey: exported.meetingKey,
    city: city.name,
    rows: rows.length,
    found: 0,
    resultRows: 0,
    resultCorrect: 0,
    resultWrong: 0,
    resultNone: 0,
    resultNotFound: 0,
    votes: 0,
    correct: 0,
    wrong: 0,
    blank: 0,
    votesNotFound: 0,
    noFileRows,
    extraDecisions: match.unmatchedDecisions,
    stated: bills.stated,
    statedNotRecorded: bills.notRecorded.length,
    statedNotRecordedFiles: bills.notRecorded,
    passedNotSo: 0,
    passedNotSoFiles: [],
    passedBeside: 0,
    passedBesideFiles: [],
    rowScores: [],
  };

  // A file stated as passed by a decision that none of its rows is paired with, when all its rows
  // say it was not adopted at that vote. One count for each such file.
  const actionsOf = new Map<string, (string | null | undefined)[]>();
  const pairedWith = new Map<string, Set<number>>();
  rows.forEach((row, index) => {
    const key = billKey(row.fileNumber as string);
    actionsOf.set(key, [...(actionsOf.get(key) ?? []), row.action]);
    const decisionIndex = match.rows[index];
    if (decisionIndex !== null) pairedWith.set(key, (pairedWith.get(key) ?? new Set<number>()).add(decisionIndex));
  });
  const beside = new Map<string, string>();
  exported.decisions.forEach((decision, index) => {
    if (!saysPassed(decision)) return;
    for (const fileNumber of decision.fileNumbers) {
      const key = billKey(fileNumber);
      const actions = actionsOf.get(key);
      if (actions === undefined || beside.has(key) || pairedWith.get(key)?.has(index)) continue;
      if (actions.every((action) => notAdoptedThere(action))) beside.set(key, `${fileNumber} (${actions.map((action) => action ?? "no action").join(", ")})`);
    }
  });
  score.passedBeside = beside.size;
  score.passedBesideFiles = [...beside.values()];

  rows.forEach((row, index) => {
    const decisionIndex = match.rows[index];
    const decision = decisionIndex === null ? null : exported.decisions[decisionIndex];
    const strangers = row.strangers ? row.strangers.length : 0;
    const rowScore: RowScore = { row, decision: decisionIndex, atMs: decision ? decision.atMs : null, ourResult: decision ? decision.result : null, result: "not-found", votes: [], strangers };
    const total = row.votes.length + strangers;
    score.votes += total;
    if (!decision) {
      score.votesNotFound += total;
      if (row.passed !== null) {
        score.resultRows++;
        score.resultNotFound++;
      }
      score.rowScores.push(rowScore);
      return;
    }
    score.found++;
    if (saysPassed(decision) && notAdoptedThere(row.action)) {
      score.passedNotSo++;
      score.passedNotSoFiles.push(`${row.fileNumber} (${row.action})`);
    }
    if (row.passed === null) {
      rowScore.result = "no-flag";
    } else {
      score.resultRows++;
      if (decision.result === null) {
        rowScore.result = "none";
        score.resultNone++;
      } else if ((decision.result === "passed") === row.passed) {
        rowScore.result = "correct";
        score.resultCorrect++;
      } else {
        rowScore.result = "wrong";
        score.resultWrong++;
      }
    }
    for (const clerkVote of row.votes) {
      const ours = decision.votes.find((vote) => vote.memberId === clerkVote.memberId);
      const ourVote = ours ? ours.vote : null;
      const outcome: VoteScore["outcome"] = ourVote === null ? "blank" : sameVote(ourVote, clerkVote.vote) ? "correct" : "wrong";
      rowScore.votes.push({ memberId: clerkVote.memberId, name: nameOf(clerkVote.memberId), clerk: clerkVote.vote, ours: ourVote, outcome });
      if (outcome === "correct") score.correct++;
      else if (outcome === "wrong") score.wrong++;
      else score.blank++;
    }
    score.blank += strangers;
    score.rowScores.push(rowScore);
  });
  return score;
}

/** Add meetings together. Lists are left empty; the counts are what a total is for. */
export function addScores(scores: MeetingScore[], label = "total"): MeetingScore {
  const total: MeetingScore = {
    meetingKey: label,
    city: "",
    rows: 0,
    found: 0,
    resultRows: 0,
    resultCorrect: 0,
    resultWrong: 0,
    resultNone: 0,
    resultNotFound: 0,
    votes: 0,
    correct: 0,
    wrong: 0,
    blank: 0,
    votesNotFound: 0,
    noFileRows: [],
    extraDecisions: [],
    stated: 0,
    statedNotRecorded: 0,
    statedNotRecordedFiles: [],
    passedNotSo: 0,
    passedNotSoFiles: [],
    passedBeside: 0,
    passedBesideFiles: [],
    rowScores: [],
  };
  for (const score of scores) {
    total.rows += score.rows;
    total.found += score.found;
    total.resultRows += score.resultRows;
    total.resultCorrect += score.resultCorrect;
    total.resultWrong += score.resultWrong;
    total.resultNone += score.resultNone;
    total.resultNotFound += score.resultNotFound;
    total.votes += score.votes;
    total.correct += score.correct;
    total.wrong += score.wrong;
    total.blank += score.blank;
    total.votesNotFound += score.votesNotFound;
    total.stated += score.stated;
    total.statedNotRecorded += score.statedNotRecorded;
    total.passedNotSo += score.passedNotSo;
    total.passedBeside += score.passedBeside;
  }
  return total;
}

function percent(part: number, whole: number): string {
  return whole === 0 ? "n/a" : `${((100 * part) / whole).toFixed(1)}%`;
}

function clock(ms: number | null): string {
  if (ms === null) return "-";
  const seconds = Math.floor(ms / 1000);
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value));
  return `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

/**
 * The four scored lines for a meeting or a total, with the counts behind every percentage, and three
 * that no percentage contains: the bills the reader calls decided that the clerk has no vote for, the
 * rows stated as passed that were not adopted at that vote, and the files stated as passed beside
 * such a row.
 */
export function summaryLines(score: MeetingScore): string[] {
  return [
    `found         ${score.found} of ${score.rows} rows (${percent(score.found, score.rows)})`,
    `result        ${score.resultCorrect} of ${score.resultRows} correct (${percent(score.resultCorrect, score.resultRows)}); ${score.resultWrong} wrong, ${score.resultNone} with no result read, ${score.resultNotFound} in rows not found`,
    `member votes  ${score.correct} of ${score.votes} correct (${percent(score.correct, score.votes)}); ${score.wrong} wrong (${percent(score.wrong, score.votes)}); ${score.votesNotFound} in rows not found`,
    `blanks        ${score.blank} of ${score.votes} (${percent(score.blank, score.votes)}), never counted as correct`,
    `not recorded  ${score.statedNotRecorded} of the ${score.stated} bills the reader states a decision on have no vote in the clerk's record (${percent(score.statedNotRecorded, score.stated)}); in none of the figures above`,
    `passed, not   ${score.passedNotSo} of the ${score.found} rows found are stated as passed where the clerk's record says the item was not adopted at that vote; in none of the figures above`,
    `passed beside ${score.passedBeside} files are stated as passed by a decision paired with none of their rows, where every row the clerk's record has for the file says it was not adopted at that vote; in none of the figures above`,
  ];
}

function rowLabel(row: ClerkRow): string {
  const flag = row.passed === null ? "no flag" : row.passed ? "Pass" : "Fail";
  return `${row.fileNumber ?? "(no file number)"} · minutes ${row.sequence} · ${row.action ?? "no action"} · ${flag}`;
}

function tallyOf(row: ClerkRow): string {
  const counts = new Map<string, number>();
  for (const vote of row.votes) counts.set(vote.vote, (counts.get(vote.vote) ?? 0) + 1);
  return [...counts.entries()].map(([vote, count]) => `${count} ${vote}`).join(", ");
}

/** The full report for one meeting: the summary, then every failure with enough detail to look it up. */
export function formatScore(score: MeetingScore): string {
  const lines: string[] = [`${score.meetingKey}${score.city ? ` (${score.city})` : ""}`];
  for (const line of summaryLines(score)) lines.push(`  ${line}`);
  lines.push(`  rows with votes and no file number (reported, not scored): ${score.noFileRows.length}`);
  for (const row of score.noFileRows) lines.push(`    ${row.title ?? ""} · minutes ${row.sequence} · ${row.action ?? "no action"} · ${tallyOf(row)}`);
  lines.push(`  decisions that match no row (do not affect the percentages): ${score.extraDecisions.length}`);
  lines.push(`  bills stated with no vote in the clerk's record (do not affect the percentages): ${score.statedNotRecorded}`);
  for (let at = 0; at < score.statedNotRecordedFiles.length; at += 12) lines.push(`    ${score.statedNotRecordedFiles.slice(at, at + 12).join(", ")}`);
  lines.push(`  rows stated as passed where the clerk's record says the item was not adopted at that vote (do not affect the percentages): ${score.passedNotSo}`);
  for (const file of score.passedNotSoFiles) lines.push(`    ${file}`);
  lines.push(`  files stated as passed beside a row that says the item was not adopted at that vote (do not affect the percentages): ${score.passedBeside}`);
  for (const file of score.passedBesideFiles) lines.push(`    ${file}`);

  const notFound = score.rowScores.filter((row) => row.decision === null);
  lines.push(`  rows not found: ${notFound.length}`);
  for (const row of notFound) lines.push(`    ${rowLabel(row.row)} · ${tallyOf(row.row)} · ${row.row.title ?? ""}`.slice(0, 220));

  const badResults = score.rowScores.filter((row) => row.result === "wrong" || row.result === "none");
  lines.push(`  results wrong or missing: ${badResults.length}`);
  for (const row of badResults) lines.push(`    ${rowLabel(row.row)} · ours ${row.ourResult ?? "none"} at ${clock(row.atMs)}`);

  const wrong = score.rowScores.flatMap((row) => row.votes.filter((vote) => vote.outcome === "wrong").map((vote) => ({ row, vote })));
  lines.push(`  wrong votes: ${wrong.length}`);
  for (const { row, vote } of wrong) lines.push(`    ${rowLabel(row.row)} · ${vote.name}: clerk ${vote.clerk}, ours ${vote.ours} · roll call at ${clock(row.atMs)}`);

  const blanks = score.rowScores.filter((row) => row.decision !== null && (row.votes.some((vote) => vote.outcome === "blank") || row.strangers > 0));
  lines.push(`  rows with blanks: ${blanks.length}`);
  for (const row of blanks) {
    const who = row.votes.filter((vote) => vote.outcome === "blank").map((vote) => `${vote.name} (clerk ${vote.clerk})`);
    if (row.strangers > 0) who.push(`${row.strangers} not on the roster`);
    lines.push(`    ${rowLabel(row.row)} · roll call at ${clock(row.atMs)} · ${who.join(", ")}`);
  }
  return lines.join("\n");
}

function main(argv: string[]): number {
  const paths = argv.filter((arg) => !arg.startsWith("--"));
  if (paths.length !== 3) {
    console.error("usage: npx tsx eval/score.ts <decisions-export.json> <official-snapshot.json> <cities.json> [--json]");
    return 2;
  }
  const exported = JSON.parse(readFileSync(paths[0], "utf8")) as DecisionsExport;
  const official = JSON.parse(readFileSync(paths[1], "utf8")) as OfficialSnapshot;
  const cities = JSON.parse(readFileSync(paths[2], "utf8")) as City[];
  const score = scoreMeeting(exported, official, cities);
  console.log(argv.includes("--json") ? JSON.stringify(score, null, 1) : formatScore(score));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
