// Score what the reader makes of the development meetings (thirty-three of them), read from files on this machine.
//
//   npx tsx eval/local.ts [--details] [meetingKey ...]
//
// Each meeting is read with readMeeting from data/transcripts/<key>.words.json, data/agenda/<key>.json
// and the roster in data/cities.json, the way scripts/read-meeting.ts does, and scored with
// scoreMeeting against the clerk's record in data/official/<key>.json. No deployment is reached.
//
// THESE ARE NOT THE PUBLISHED FIGURES. The deployed app also has two more speech models hear every
// roll call again, and an answer either of them hears differently is no longer taken as heard
// (convex/hearing.ts). A read from files does not do that, so a figure here can differ from the one
// eval/run.ts prints for the same meeting. This script is for comparing the reader before and after a
// change to it: the same files go in both times, so any difference in the table is the change.
//
// Only development meetings are read. Since 2026-12-28 that includes the twelve that were the locked
// test: they were scored once, blind, and then opened (eval/README.md). The meetings set aside now
// (`held` and `cross` in eval/run.ts) are not listed here, and their records are not in the repository. Nor are the nine meetings kept aside (the
// `held` set in eval/run.ts): they are scored and never studied, so they are not for comparing changes.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readMeeting, toExport } from "../convex/reader/index";
import type { AgendaLine, Word } from "../convex/reader/types";
import { addScores, formatScore, scoreMeeting, type City, type MeetingScore, type OfficialSnapshot } from "./score";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * The four the reader was shaped on, the eight it first met in the rehearsal of 2026-12-27, and the nine that
 * were set aside that night and opened on 2026-12-28 when what had been fixed did not hold on them.
 */
const DEVELOPMENT = [
  "denver-13100",
  "denver-13112",
  "pittsburgh-12187",
  "oakland-9622",
  "pittsburgh-12200",
  "pittsburgh-12150",
  "pittsburgh-12138",
  "oakland-9632",
  "oakland-9636",
  "oakland-9634",
  "denver-13041",
  "denver-13025",
  "denver-13014",
  "denver-13009",
  "denver-12987",
  "pittsburgh-12131",
  "pittsburgh-12124",
  "oakland-9560",
  "oakland-9559",
  "oakland-9540",
  "oakland-9538",
  // The twelve that were the locked test. They were read blind and scored once on 2026-12-28 (236 of 393
  // decisions found) and opened afterwards, so from then on they are development meetings like the rest.
  "denver-13049",
  "denver-13060",
  "denver-13077",
  "denver-13094",
  "pittsburgh-12160",
  "pittsburgh-12167",
  "pittsburgh-12183",
  "pittsburgh-12192",
  "oakland-9578",
  "oakland-9589",
  "oakland-9597",
  "oakland-9609",
];

function json<T>(...parts: string[]): T {
  return JSON.parse(readFileSync(resolve(root, ...parts), "utf8")) as T;
}

function score(key: string, cities: City[]): MeetingScore {
  const city = cities.find((candidate) => key.startsWith(`${candidate.slug}-`));
  if (!city) throw new Error(`No city in data/cities.json matches ${key}.`);
  const { words } = json<{ words: Word[] }>("data/transcripts", `${key}.words.json`);
  const { lines } = json<{ lines: AgendaLine[] }>("data/agenda", `${key}.json`);
  const official = json<OfficialSnapshot>("data/official", `${key}.json`);
  return scoreMeeting(toExport(key, readMeeting(words, city.members, lines)), official, cities);
}

// The last column is in none of the others: bills the reader states a decision on that the clerk's
// record of the meeting has no vote for (eval/scoring.md). The rest are out of the clerk's rows.
const COLUMNS = ["meeting", "rows found", "results right", "results wrong", "member votes right", "wrong", "blank", "votes in rows not found", "bills stated, no vote in the record"];

function row(name: string, of: MeetingScore): string[] {
  return [name, `${of.found} of ${of.rows}`, `${of.resultCorrect} of ${of.resultRows}`, String(of.resultWrong), `${of.correct} of ${of.votes}`, String(of.wrong), String(of.blank), String(of.votesNotFound), `${of.statedNotRecorded} of ${of.stated}`];
}

function table(rows: string[][]): string {
  const widths = COLUMNS.map((heading, column) => Math.max(heading.length, ...rows.map((cells) => cells[column].length)));
  const line = (cells: string[]) => cells.map((cell, column) => (column === 0 ? cell.padEnd(widths[column]) : cell.padStart(widths[column]))).join("   ");
  return [line(COLUMNS), widths.map((width) => "-".repeat(width)).join("   "), ...rows.map(line)].join("\n");
}

function main(argv: string[]): number {
  const details = argv.includes("--details");
  const asked = argv.filter((arg) => !arg.startsWith("--"));
  const unknown = asked.filter((key) => !DEVELOPMENT.includes(key));
  if (unknown.length > 0) {
    console.error(`Not a development meeting: ${unknown.join(", ")}. This script reads only ${DEVELOPMENT.join(", ")}.`);
    return 2;
  }
  const keys = asked.length > 0 ? DEVELOPMENT.filter((key) => asked.includes(key)) : DEVELOPMENT;
  const cities = json<City[]>("data/cities.json");
  const scores = keys.map((key) => score(key, cities));
  if (details) for (const one of scores) console.log(`${formatScore(one)}\n`);
  console.log("Read from files, without the second and third speech models: not the published figures.\n");
  console.log(table([...scores.map((one) => row(one.meetingKey, one)), row("total", addScores(scores))]));
  return 0;
}

process.exitCode = main(process.argv.slice(2));
