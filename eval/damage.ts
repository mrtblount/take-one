// What the reader does when a speech model damages the words it depends on.
//
//   npx tsx eval/damage.ts [--trials N] [--rate R] [--kinds "name, name"] [--examples] [--losses] [--out file.json] [meetingKey ...]
//   npx tsx eval/damage.ts --merge file.json file.json ... [--examples] [--losses]
//   npx tsx eval/damage.ts --list
//
// For each development meeting and each kind of accident in tests/reader/damage.ts, the words are
// damaged, read, and scored against the clerk's record exactly as eval/local.ts scores the undamaged
// ones. That is done `--trials` times per meeting and kind (25 when not said), each with its own
// seeded draw. Without `--rate` a trial is one accident at one place. With `--rate 0.02` a trial
// damages each place the kind applies to with that probability, so several accidents of the one kind
// can fall in the same roll call or list.
//
// What is counted is what the damage changed: the clerk's rows no longer found, right votes that
// became blank, votes that became wrong, and items put on a roll call that did not have them before.
// The last two are the ones to fix. A row lost or a tab left blank is the reader declining. A wrong
// vote, or an item tied to a vote that was not on it, is the reader saying something the words no
// longer support; `--examples` lists each with the accident that made it.
//
// Only development meetings are read: the same list as eval/local.ts. No deployment is reached.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readMeeting, rosterOn, toExport } from "../convex/reader/index";
import type { AgendaLine, Member, Reading, Word } from "../convex/reader/types";
import { damageAtRate, damageOnce, KINDS, marksOf, seeded, seedOf, type Marks } from "../tests/reader/damage";
import { scoreMeeting, type City, type MeetingScore, type OfficialSnapshot } from "./score";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The development meetings: the same list as eval/local.ts (tests/reader/damage.test.ts holds the two together). */
export const DEVELOPMENT = [
  "denver-13100", "denver-13112", "pittsburgh-12187", "oakland-9622", "pittsburgh-12200", "pittsburgh-12150", "pittsburgh-12138",
  "oakland-9632", "oakland-9636", "oakland-9634", "denver-13041", "denver-13025", "denver-13014", "denver-13009",
  "denver-12987", "pittsburgh-12131", "pittsburgh-12124", "oakland-9560", "oakland-9559", "oakland-9540", "oakland-9538",
  "denver-13049", "denver-13060", "denver-13077", "denver-13094", "pittsburgh-12160", "pittsburgh-12167", "pittsburgh-12183",
  "pittsburgh-12192", "oakland-9578", "oakland-9589", "oakland-9597", "oakland-9609", "oakland-9376", "oakland-9433",
  "oakland-9412", "oakland-9391", "denver-12842", "denver-12817", "denver-12780", "denver-12761", "denver-12718",
  "denver-12691", "denver-12667", "denver-12639", "denver-12714",
  "pittsburgh-12000", "pittsburgh-11985", "pittsburgh-11970", "pittsburgh-11956", "pittsburgh-11944", "pittsburgh-11931", "pittsburgh-11915",
  "pittsburgh-11893", "oakland-9548", "oakland-9336", "oakland-9347", "oakland-9494", "oakland-9357",
];

function json<T>(...parts: string[]): T {
  return JSON.parse(readFileSync(resolve(root, ...parts), "utf8")) as T;
}

/** One meeting ready to be damaged and scored. `roster`: the members seated on the meeting's own day. */
export type Loaded = { key: string; words: Word[]; agenda: AgendaLine[]; roster: Member[]; official: OfficialSnapshot; cities: City[] };

export function load(key: string): Loaded {
  const cities = json<City[]>("data/cities.json");
  const city = cities.find((candidate) => key.startsWith(`${candidate.slug}-`));
  if (!city) throw new Error(`No city in data/cities.json matches ${key}.`);
  const { words } = json<{ words: Word[] }>("data/transcripts", `${key}.words.json`);
  const { lines, date } = json<{ lines: AgendaLine[]; date?: string }>("data/agenda", `${key}.json`);
  const official = json<OfficialSnapshot>("data/official", `${key}.json`);
  return { key, words, agenda: lines, roster: rosterOn(city, date ?? official.event?.EventDate), official, cities };
}

/** A reading and its score against the clerk's record. */
export type Read = { reading: Reading; score: MeetingScore };

export function readAndScore(meeting: Loaded, words: Word[]): Read {
  const reading = readMeeting(words, meeting.roster, meeting.agenda);
  return { reading, score: scoreMeeting(toExport(meeting.key, reading), meeting.official, meeting.cities) };
}

/** What damage changed, counted in the clerk's rows and member votes. */
export type Change = {
  /** Rows that had a decision and no longer have one. */
  rowsLost: number;
  /** Votes that were right and are now blank, or in a row that is no longer found. */
  blanked: number;
  /** Votes that were not right and now are. */
  gained: number;
  /** Votes that are wrong and were not wrong before, each as "file member: clerk X, ours Y". */
  wrong: string[];
  /** Items now tied to a roll call that did not have them before, each as "file at h:mm:ss". */
  misplaced: string[];
  /** Bills now stated that the clerk's record of the meeting has no vote for, and that were not stated before. */
  notRecorded: string[];
};

type Outcome = "correct" | "wrong" | "blank" | "not-found";

/** Each of the clerk's member votes: how ours compares, and in words what ours is and how it was settled. */
function outcomes({ reading, score }: Read): Map<string, { outcome: Outcome; said: string }> {
  const map = new Map<string, { outcome: Outcome; said: string }>();
  for (const row of score.rowScores) {
    for (const vote of row.row.votes) {
      const scored = row.votes.find((entry) => entry.memberId === vote.memberId);
      const outcome: Outcome = row.decision === null ? "not-found" : (scored?.outcome ?? "blank");
      const ours = row.decision === null ? undefined : reading.decisions[row.decision]?.votes.find((entry) => entry.memberId === vote.memberId);
      const how = ours && ours.vote !== null && ours.settledBy !== null && ours.settledBy !== "heard" ? ` (by ${ours.settledBy})` : "";
      map.set(`${row.row.rowId}|${vote.memberId}`, { outcome, said: `${row.row.fileNumber} ${vote.memberId}: clerk ${vote.vote}, ours ${scored?.ours ?? "blank"}${how}` });
    }
  }
  return map;
}

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** The items each roll call decided, with when the roll call was. */
function placed(reading: Reading): { startMs: number; endMs: number; items: Set<string>; files: Map<string, string> }[] {
  return reading.rollCalls.map((rollCall) => {
    const items = new Set<string>();
    const files = new Map<string, string>();
    for (const decision of reading.decisions) {
      if (decision.rollCall !== rollCall.index) continue;
      for (const item of decision.items) {
        items.add(item.lineId);
        files.set(item.lineId, item.fileNumber ?? item.lineId);
      }
    }
    return { startMs: rollCall.span.startMs, endMs: rollCall.span.endMs, items, files };
  });
}

export function changeBetween(before: Read, after: Read): Change {
  const stated = new Set(before.score.statedNotRecordedFiles);
  const change: Change = { rowsLost: 0, blanked: 0, gained: 0, wrong: [], misplaced: [], notRecorded: after.score.statedNotRecordedFiles.filter((file) => !stated.has(file)) };
  for (const row of before.score.rowScores) {
    const now = after.score.rowScores.find((candidate) => candidate.row.rowId === row.row.rowId);
    if (row.decision !== null && now?.decision === null) change.rowsLost++;
  }
  const was = outcomes(before);
  for (const [key, now] of outcomes(after)) {
    const then = was.get(key)?.outcome ?? "not-found";
    if (now.outcome === "wrong" && then !== "wrong") change.wrong.push(now.said);
    if (then === "correct" && (now.outcome === "blank" || now.outcome === "not-found")) change.blanked++;
    if (then !== "correct" && now.outcome === "correct") change.gained++;
  }
  // A roll call is the same one when it is at the same time: damage moves places in the words, not times.
  const clean = placed(before.reading);
  for (const rollCall of placed(after.reading)) {
    const same = clean.filter((candidate) => candidate.startMs <= rollCall.endMs && rollCall.startMs <= candidate.endMs);
    for (const item of rollCall.items) {
      if (!same.some((candidate) => candidate.items.has(item))) change.misplaced.push(`${rollCall.files.get(item)} at ${clock(rollCall.startMs)}`);
    }
  }
  return change;
}

/** The totals for one kind of accident in one meeting, and the trials that changed something. */
export type Tally = {
  kind: string;
  meeting: string;
  places: number;
  trials: number;
  accidents: number;
  rowsLost: number;
  blanked: number;
  gained: number;
  wrong: number;
  misplaced: number;
  notRecorded: number;
  /** Trials that made a vote wrong, misplaced an item, or stated a bill the record has no vote for. */
  examples: { what: string; wrong: string[]; misplaced: string[]; notRecorded: string[] }[];
  /** Trials that lost a row or blanked a vote, largest first. */
  losses: { what: string; rowsLost: number; blanked: number }[];
};

/**
 * One accident by its seed: trial `trial` of kind `kindName` on this meeting, the same one the study
 * makes. What was damaged, and what that changed. Null when the kind finds no place in the meeting.
 */
export function accident(meeting: Loaded, kindName: string, trial: number): { what: string[]; change: Change } | null {
  const kind = KINDS.find((one) => one.name === kindName);
  if (!kind) throw new Error(`No such kind of accident: ${kindName}`);
  const damaged = damageOnce(kind, meeting.words, marksOf(meeting.words, meeting.roster, meeting.agenda), seeded(seedOf(`${meeting.key}|${kindName}|${trial}`)));
  if (!damaged) return null;
  return { what: damaged.what, change: changeBetween(readAndScore(meeting, meeting.words), readAndScore(meeting, damaged.words)) };
}

export function study(meeting: Loaded, kinds: string[], trials: number, rate: number | null, marks?: Marks, before?: Read): Tally[] {
  const clean = before ?? readAndScore(meeting, meeting.words);
  const where = marks ?? marksOf(meeting.words, meeting.roster, meeting.agenda);
  const tallies: Tally[] = [];
  for (const kind of KINDS) {
    if (kinds.length > 0 && !kinds.includes(kind.name)) continue;
    const places = kind.places(meeting.words, where).length;
    const tally: Tally = { kind: kind.name, meeting: meeting.key, places, trials: 0, accidents: 0, rowsLost: 0, blanked: 0, gained: 0, wrong: 0, misplaced: 0, notRecorded: 0, examples: [], losses: [] };
    for (let trial = 0; trial < trials && places > 0; trial++) {
      const rng = seeded(seedOf(`${meeting.key}|${kind.name}|${trial}`));
      const damaged = rate === null ? damageOnce(kind, meeting.words, where, rng) : damageAtRate(kind, meeting.words, where, rng, rate);
      tally.trials++;
      if (!damaged) continue;
      const change = changeBetween(clean, readAndScore(meeting, damaged.words));
      const what = `trial ${trial}: ${damaged.what.join("; ")}`;
      tally.accidents += damaged.what.length;
      tally.rowsLost += change.rowsLost;
      tally.blanked += change.blanked;
      tally.gained += change.gained;
      tally.wrong += change.wrong.length;
      tally.misplaced += change.misplaced.length;
      tally.notRecorded += change.notRecorded.length;
      if (change.wrong.length > 0 || change.misplaced.length > 0 || change.notRecorded.length > 0) tally.examples.push({ what, wrong: change.wrong, misplaced: change.misplaced, notRecorded: change.notRecorded });
      if (change.rowsLost > 0 || change.blanked > 0) tally.losses.push({ what, rowsLost: change.rowsLost, blanked: change.blanked });
    }
    tally.losses.sort((a, b) => b.blanked + 12 * b.rowsLost - (a.blanked + 12 * a.rowsLost));
    tallies.push(tally);
  }
  return tallies;
}

const COLUMNS = ["kind of accident", "meetings", "places", "trials", "accidents", "rows lost", "votes blanked", "votes made wrong", "items misplaced", "bills stated, no vote in the record"];

export function table(tallies: Tally[]): string {
  const rows: string[][] = [];
  const total = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const kind of KINDS) {
    const of = tallies.filter((tally) => tally.kind === kind.name && tally.places > 0);
    if (of.length === 0) continue;
    const sum = (pick: (tally: Tally) => number) => of.reduce((all, tally) => all + pick(tally), 0);
    const cells = [sum((t) => t.places), sum((t) => t.trials), sum((t) => t.accidents), sum((t) => t.rowsLost), sum((t) => t.blanked), sum((t) => t.wrong), sum((t) => t.misplaced), sum((t) => t.notRecorded)];
    cells.forEach((cell, column) => (total[column] += cell));
    rows.push([kind.name, String(of.length), ...cells.map(String)]);
  }
  rows.push(["total", "", ...total.map(String)]);
  const widths = COLUMNS.map((heading, column) => Math.max(heading.length, ...rows.map((cells) => cells[column].length)));
  const line = (cells: string[]) => cells.map((cell, column) => (column === 0 ? cell.padEnd(widths[column]) : cell.padStart(widths[column]))).join("   ");
  return [line(COLUMNS), widths.map((width) => "-".repeat(width)).join("   "), ...rows.map(line)].join("\n");
}

function main(argv: string[]): number {
  const value = (flag: string) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const taken = new Set([value("--trials"), value("--kinds"), value("--out"), value("--rate")].filter((entry) => entry !== undefined));
  const names = argv.filter((arg) => !arg.startsWith("--") && !taken.has(arg));
  if (argv.includes("--list")) {
    for (const kind of KINDS) console.log(`${kind.name}\n    ${kind.seen}`);
    return 0;
  }
  let tallies: Tally[];
  let how = "";
  if (argv.includes("--merge")) {
    tallies = names.flatMap((file) => JSON.parse(readFileSync(file, "utf8")) as Tally[]);
  } else {
    const unknown = names.filter((key) => !DEVELOPMENT.includes(key));
    if (unknown.length > 0) {
      console.error(`Not a development meeting: ${unknown.join(", ")}.`);
      return 2;
    }
    const kinds = (value("--kinds") ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    const missing = kinds.filter((name) => !KINDS.some((kind) => kind.name === name));
    if (missing.length > 0) {
      console.error(`No kind of damage is called: ${missing.join(", ")}. Try --list.`);
      return 2;
    }
    const trials = Number(value("--trials") ?? 25);
    const rate = value("--rate") === undefined ? null : Number(value("--rate"));
    how = rate === null ? "One accident at a time" : `Each place damaged with probability ${rate}`;
    tallies = (names.length > 0 ? names : DEVELOPMENT).flatMap((key) => study(load(key), kinds, trials, rate));
    const out = value("--out");
    if (out) {
      writeFileSync(out, JSON.stringify(tallies));
      return 0;
    }
  }
  console.log(`${how || "Damage"}, read from files: what each kind of accident changes in what the reader says.\n`);
  console.log(table(tallies));
  if (argv.includes("--examples")) {
    for (const tally of tallies) {
      for (const example of tally.examples) {
        console.log(`\n${tally.meeting} · ${tally.kind} · ${example.what}`);
        for (const wrong of example.wrong) console.log(`  wrong: ${wrong}`);
        for (const misplaced of example.misplaced) console.log(`  misplaced: ${misplaced}`);
        for (const file of example.notRecorded) console.log(`  stated, no vote in the record: ${file}`);
      }
    }
  }
  if (argv.includes("--losses")) {
    for (const tally of tallies) {
      for (const loss of tally.losses.slice(0, 3)) console.log(`\n${tally.meeting} · ${tally.kind} · ${loss.what}\n  rows lost ${loss.rowsLost}, votes blanked ${loss.blanked}`);
    }
  }
  return 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) process.exitCode = main(process.argv.slice(2));
