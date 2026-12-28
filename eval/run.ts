// Score what the app read against the clerks' own records, for one set of meetings.
//
// The decisions come out of the deployed app (billposter:decisions): what the reader actually decided
// when the meeting went through the pipeline, from the recording, the public agenda and the roster.
// The clerk's record is opened here, by the scorer, and nowhere else.
//
// Usage: npx tsx eval/run.ts <development|fresh|second|held|cross|locked> [--publish] [--details]
//   --publish   put the result on the app's "how it works" page
//   --details   list every failure (always on for the development meetings)
//
// For the locked set this is run once, and the numbers are published whichever way they fall. A
// meeting that has not been read stays in the totals, with every one of its decisions not found.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { DecisionsExport } from "../convex/reader";
import { addScores, formatScore, scoreMeeting, summaryLines, type City, type MeetingScore, type OfficialSnapshot } from "./score";
import { convexRun } from "../scripts/convex-run.mjs";

const SETS = {
  // Used while building. The reader was shaped on these, so their figures are its best case.
  development: {
    records: "data/official",
    keys: ["denver-13100", "denver-13112", "pittsburgh-12187", "oakland-9622"],
  },
  // Eight more development meetings, first read on the night of 2026-12-27, after the reader was finished: a
  // dress rehearsal for the locked set, and not part of its score. What the rehearsal showed was fixed in the
  // reader before the locked set was run, so these are development figures too (eval/README.md has the notes).
  fresh: {
    records: "data/official",
    keys: ["pittsburgh-12200", "pittsburgh-12150", "pittsburgh-12138", "oakland-9632", "oakland-9636", "oakland-9634", "denver-13041", "denver-13025"],
  },
  // Nine more, set aside on 2026-12-27 and only ever scored in total, to say whether what was fixed after the
  // rehearsal held on meetings nobody had studied. It did not (145 of 330 decisions found, against 187 of 188 on
  // the eight above), so on 2026-12-28 they were opened and are development meetings from then on.
  second: {
    records: "data/official",
    keys: ["denver-13014", "denver-13009", "denver-12987", "pittsburgh-12131", "pittsburgh-12124", "oakland-9560", "oakland-9559", "oakland-9540", "oakland-9538"],
  },
  // The meetings set aside after that: read and scored, never opened to find out why the reader failed on them.
  // The first nine were the mark the reader had to meet before the locked set was run (eval/README.md); the
  // second nine were a cross-check, scored once. Their clerks' records are kept out of the repository so that
  // they stay unstudied; `python3 scripts/snapshot-official.py data/official <council>:<number>` fetches one.
  held: {
    records: "data/official",
    keys: ["denver-12963", "denver-12929", "denver-12905", "pittsburgh-12107", "pittsburgh-12093", "pittsburgh-12099", "oakland-9524", "oakland-9487", "oakland-9479"],
  },
  cross: {
    records: "data/official",
    keys: ["denver-12894", "denver-12879", "denver-12868", "pittsburgh-12076", "pittsburgh-12085", "pittsburgh-12069", "oakland-9470", "oakland-9460", "oakland-9451"],
  },
  // Chosen and committed before the reader was written (eval/README.md).
  locked: {
    records: "eval/official",
    keys: [
      "denver-13049", "denver-13060", "denver-13077", "denver-13094",
      "pittsburgh-12160", "pittsburgh-12167", "pittsburgh-12183", "pittsburgh-12192",
      "oakland-9578", "oakland-9589", "oakland-9597", "oakland-9609",
    ],
  },
} as const;

const [name, ...flags] = process.argv.slice(2);
if (name !== "development" && name !== "fresh" && name !== "second" && name !== "held" && name !== "cross" && name !== "locked") {
  console.error("usage: npx tsx eval/run.ts <development|fresh|second|held|cross|locked> [--publish] [--details]");
  process.exit(2);
}
const set = SETS[name];
const details = name === "development" || name === "fresh" || name === "second" || flags.includes("--details");

const cities = JSON.parse(readFileSync("data/cities.json", "utf8")) as City[];
const scores: MeetingScore[] = [];
const notRead: string[] = [];
for (const key of set.keys) {
  const official = JSON.parse(readFileSync(`${set.records}/${key}.json`, "utf8")) as OfficialSnapshot;
  const read = await convexRun("billposter:decisions", { key }) as DecisionsExport | null;
  if (!read) notRead.push(key);
  const score = scoreMeeting(read ?? { meetingKey: key, decisions: [] }, official, cities);
  scores.push(score);
  console.log(details ? formatScore(score) : [`${key}${read ? "" : " (not read yet)"}`, ...summaryLines(score).map((line) => `  ${line}`)].join("\n"));
  console.log();
}

const byCity = cities
  .map((city) => ({ city, of: scores.filter((score) => score.meetingKey.startsWith(`${city.slug}-`)) }))
  .filter(({ of }) => of.length > 0)
  .map(({ city, of }) => ({ city: city.name, meetings: of.length, total: addScores(of, city.name) }));
const all = addScores(scores, "all");
for (const { city, total } of [...byCity, { city: "All", total: all }]) {
  console.log(city);
  for (const line of summaryLines(total)) console.log(`  ${line}`);
}
if (notRead.length > 0) console.log(`\nNot read yet, and counted as not found: ${notRead.join(", ")}`);

const rows = byCity.map(({ city, meetings, total }) => ({
  city,
  meetings,
  decisions: total.rows,
  found: total.found,
  votes: total.votes,
  right: total.correct,
  wrong: total.wrong,
  blank: total.blank,
  missed: total.votesNotFound,
  // Bills the reader states a decision on, and those of them the clerk's record has no vote for. In no
  // figure above: eval/scoring.md.
  stated: total.stated,
  statedNotRecorded: total.statedNotRecorded,
}));
if (!existsSync("eval/results")) mkdirSync("eval/results");
writeFileSync(
  `eval/results/${name}.json`,
  JSON.stringify({ set: name, scoredAt: new Date().toISOString(), notRead, rows, meetings: scores.map(({ rowScores: _rows, noFileRows: _noFile, ...counts }) => counts) }, null, 1),
);
console.log(`\nWritten to eval/results/${name}.json`);

if (flags.includes("--publish") && (name === "development" || name === "locked")) {
  const note =
    name === "locked"
      ? `Twelve meetings chosen before the reader was written, read blind and scored once against the clerks' own records, on 2026-12-28. Before that one run the reader was revised on 21 other meetings and checked on 18 more that nobody had studied.${notRead.length > 0 ? ` ${notRead.length} of them have not been read yet; their decisions count as not found.` : ""}`
      : "Four meetings used while building the reader, scored against the clerks' own records. The reader was shaped on these, so this is its best case. The twelve locked meetings have not been read yet: someone has to bring their recordings.";
  await convexRun("meetings:saveScore", { name, score: { note, rows } });
  console.log("Published to the how-it-works page.");
}
