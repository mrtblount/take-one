// What the reader does when a speech model damages the words it depends on.
//
//   npx tsx eval/damage.ts [--trials N] [--kinds "name, name"] [--examples] [--out file.json] [meetingKey ...]
//   npx tsx eval/damage.ts --merge file.json file.json ...
//
// For each development meeting and each kind of accident in tests/reader/damage.ts, one accident is
// made at a place chosen by a seeded draw, the damaged words are read, and the reading is scored
// against the clerk's record exactly as eval/local.ts scores the undamaged one. That is done `--trials`
// times per meeting and kind (25 when not said). What is counted is what the accident changed:
// decisions no longer found, right votes that became blank, and votes that became wrong.
//
// A vote that is wrong after an accident and was not wrong before is listed with the accident that
// made it (`--examples`), because that is the thing to fix: a row lost or a tab left blank is the
// reader declining, and a wrong vote is the reader saying something the words no longer support.
//
// Only development meetings are read: the same list as eval/local.ts. No deployment is reached.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readMeeting, toExport } from "../convex/reader/index";
import type { AgendaLine, Word } from "../convex/reader/types";
import { KINDS, marksOf, seeded, seedOf } from "../tests/reader/damage";
import { scoreMeeting, type City, type MeetingScore, type OfficialSnapshot } from "./score";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const DEVELOPMENT = [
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
];

function json<T>(...parts: string[]): T {
  return JSON.parse(readFileSync(resolve(root, ...parts), "utf8")) as T;
}

/** What one accident changed, counted in the clerk's rows and member votes. */
export type Change = {
  /** Rows that had a decision and no longer have one. */
  rowsLost: number;
  /** Rows that had none and now have one. */
  rowsGained: number;
  /** Votes that were right and are now blank, or in a row that is no longer found. */
  blanked: number;
  /** Votes that were not right and now are. */
  gained: number;
  /** Votes that are wrong and were not wrong before, each as "file member: clerk X, ours Y". */
  wrong: string[];
};

type Outcome = "correct" | "wrong" | "blank" | "not-found";

function outcomes(score: MeetingScore): Map<string, { outcome: Outcome; said: string }> {
  const map = new Map<string, { outcome: Outcome; said: string }>();
  for (const row of score.rowScores) {
    for (const vote of row.row.votes) {
      const scored = row.votes.find((entry) => entry.memberId === vote.memberId);
      const outcome: Outcome = row.decision === null ? "not-found" : (scored?.outcome ?? "blank");
      map.set(`${row.row.rowId}|${vote.memberId}`, { outcome, said: `${row.row.fileNumber} ${vote.memberId}: clerk ${vote.vote}, ours ${scored?.ours ?? "blank"}` });
    }
  }
  return map;
}

export function changeBetween(before: MeetingScore, after: MeetingScore): Change {
  const change: Change = { rowsLost: 0, rowsGained: 0, blanked: 0, gained: 0, wrong: [] };
  for (const row of before.rowScores) {
    const now = after.rowScores.find((candidate) => candidate.row.rowId === row.row.rowId);
    if (row.decision !== null && now?.decision === null) change.rowsLost++;
    if (row.decision === null && now && now.decision !== null) change.rowsGained++;
  }
  const was = outcomes(before);
  for (const [key, now] of outcomes(after)) {
    const then = was.get(key)?.outcome ?? "not-found";
    if (now.outcome === "wrong" && then !== "wrong") change.wrong.push(now.said);
    if (then === "correct" && (now.outcome === "blank" || now.outcome === "not-found")) change.blanked++;
    if (then !== "correct" && now.outcome === "correct") change.gained++;
  }
  return change;
}

/** One meeting ready to be damaged and scored. */
export type Loaded = { key: string; words: Word[]; agenda: AgendaLine[]; city: City; official: OfficialSnapshot; cities: City[] };

export function load(key: string): Loaded {
  const cities = json<City[]>("data/cities.json");
  const city = cities.find((candidate) => key.startsWith(`${candidate.slug}-`));
  if (!city) throw new Error(`No city in data/cities.json matches ${key}.`);
  const { words } = json<{ words: Word[] }>("data/transcripts", `${key}.words.json`);
  const { lines } = json<{ lines: AgendaLine[] }>("data/agenda", `${key}.json`);
  return { key, words, agenda: lines, city, official: json<OfficialSnapshot>("data/official", `${key}.json`), cities };
}

export function scoreOf(meeting: Loaded, words: Word[]): MeetingScore {
  return scoreMeeting(toExport(meeting.key, readMeeting(words, meeting.city.members, meeting.agenda)), meeting.official, meeting.cities);
}

/** The totals for one kind of accident in one meeting, and the accidents that made a vote wrong. */
export type Tally = { kind: string; meeting: string; accidents: number; rowsLost: number; rowsGained: number; blanked: number; gained: number; wrong: number; wrongAccidents: number; examples: { what: string; wrong: string[] }[] };

export function study(meeting: Loaded, kinds: string[], trials: number): Tally[] {
  const before = scoreOf(meeting, meeting.words);
  const marks = marksOf(meeting.words, meeting.city.members, meeting.agenda);
  const tallies: Tally[] = [];
  for (const kind of KINDS) {
    if (kinds.length > 0 && !kinds.includes(kind.name)) continue;
    const tally: Tally = { kind: kind.name, meeting: meeting.key, accidents: 0, rowsLost: 0, rowsGained: 0, blanked: 0, gained: 0, wrong: 0, wrongAccidents: 0, examples: [] };
    for (let trial = 0; trial < trials; trial++) {
      const damaged = kind.damage(meeting.words, marks, seeded(seedOf(`${meeting.key}|${kind.name}|${trial}`)));
      if (!damaged) break;
      const change = changeBetween(before, scoreOf(meeting, damaged.words));
      tally.accidents++;
      tally.rowsLost += change.rowsLost;
      tally.rowsGained += change.rowsGained;
      tally.blanked += change.blanked;
      tally.gained += change.gained;
      tally.wrong += change.wrong.length;
      if (change.wrong.length > 0) {
        tally.wrongAccidents++;
        tally.examples.push({ what: `trial ${trial}, ${damaged.what}`, wrong: change.wrong });
      }
    }
    tallies.push(tally);
  }
  return tallies;
}

const COLUMNS = ["kind of accident", "meetings", "accidents", "rows lost", "votes blanked", "votes made wrong", "accidents that made a vote wrong"];

function table(tallies: Tally[]): string {
  const rows: string[][] = [];
  for (const kind of KINDS) {
    const of = tallies.filter((tally) => tally.kind === kind.name && tally.accidents > 0);
    if (of.length === 0) continue;
    const sum = (pick: (tally: Tally) => number) => of.reduce((total, tally) => total + pick(tally), 0);
    rows.push([kind.name, String(of.length), String(sum((t) => t.accidents)), String(sum((t) => t.rowsLost)), String(sum((t) => t.blanked)), String(sum((t) => t.wrong)), String(sum((t) => t.wrongAccidents))]);
  }
  const widths = COLUMNS.map((heading, column) => Math.max(heading.length, ...rows.map((cells) => cells[column].length)));
  const line = (cells: string[]) => cells.map((cell, column) => (column === 0 ? cell.padEnd(widths[column]) : cell.padStart(widths[column]))).join("   ");
  return [line(COLUMNS), widths.map((width) => "-".repeat(width)).join("   "), ...rows.map(line)].join("\n");
}

function main(argv: string[]): number {
  const value = (flag: string) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const taken = new Set([value("--trials"), value("--kinds"), value("--out")].filter((entry) => entry !== undefined));
  const names = argv.filter((arg) => !arg.startsWith("--") && !taken.has(arg));
  let tallies: Tally[];
  if (argv.includes("--merge")) {
    tallies = names.flatMap((file) => JSON.parse(readFileSync(file, "utf8")) as Tally[]);
  } else {
    const unknown = names.filter((key) => !DEVELOPMENT.includes(key));
    if (unknown.length > 0) {
      console.error(`Not a development meeting: ${unknown.join(", ")}.`);
      return 2;
    }
    const kinds = (value("--kinds") ?? "").split(",").map((name) => name.trim()).filter((name) => name.length > 0);
    const trials = Number(value("--trials") ?? 25);
    tallies = (names.length > 0 ? names : DEVELOPMENT).flatMap((key) => study(load(key), kinds, trials));
    const out = value("--out");
    if (out) {
      writeFileSync(out, JSON.stringify(tallies));
      return 0;
    }
  }
  console.log("One accident at a time, read from files: what each kind of damage changes in what the reader says.\n");
  console.log(table(tallies));
  if (argv.includes("--examples")) {
    for (const tally of tallies) for (const example of tally.examples) console.log(`\n${tally.meeting} · ${tally.kind} · ${example.what}\n  ${example.wrong.join("\n  ")}`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) process.exitCode = main(process.argv.slice(2));
