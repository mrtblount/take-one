// Give the app a clerk's own record of a meeting's votes, and compare every tab with it.
//
// This happens after the recording has been read. The reader never sees the clerk's votes; they are
// the answer key. For the twelve locked evaluation meetings the record stays out of the app until
// the meeting has been scored, so this script only reads data/official/.
//
// Usage: npx tsx scripts/bring-clerk-record.ts <meetingKey>      e.g. denver-13100
import { existsSync, readFileSync } from "node:fs";
import { normaliseClerkRecord, type ClerkItem, type ClerkVote, type Member } from "../convex/reader";
import { convexRun } from "./convex-run.mjs";

const [key] = process.argv.slice(2);
const path = `data/official/${key}.json`;
if (!key || !existsSync(path)) {
  console.error(key ? `${path}: no such record. Save it with scripts/snapshot-official.py.` : "usage: npx tsx scripts/bring-clerk-record.ts <meetingKey>");
  process.exit(2);
}

const snapshot = JSON.parse(readFileSync(path, "utf8")) as {
  client: string;
  items: ClerkItem[];
  votesByEventItemId: Record<string, ClerkVote[] | undefined>;
};
const cities = JSON.parse(readFileSync("data/cities.json", "utf8")) as { legistar: string; members: Member[] }[];
const city = cities.find((candidate) => candidate.legistar === snapshot.client);
if (!city) {
  console.error(`data/cities.json has no council for ${snapshot.client}.`);
  process.exit(1);
}

const rows = normaliseClerkRecord(snapshot.items, snapshot.votesByEventItemId, city.members).map((row) => ({
  rowId: row.rowId,
  fileNumber: row.fileNumber,
  sequence: row.sequence,
  action: row.action ?? "",
  passed: row.passed,
  // "Present" answers an attendance call. It is not a vote, so it is not compared.
  votes: row.votes.flatMap(({ memberId, vote }) => (vote === "present" ? [] : [{ member: memberId, vote }])),
}));
const saved = await convexRun("meetings:saveClerkRows", { key, rows });
const compared = await convexRun("meetings:compareWithClerk", { key }) as { compared: number; differ: number; takenDown: number };
const down = compared.takenDown > 0 ? ` ${compared.takenDown} flyer${compared.takenDown === 1 ? "" : "s"} taken down: the record says something else was decided.` : "";
console.log(`${key}: ${String(saved)} rows of the clerk's record saved. ${compared.compared} tabs compared, ${compared.differ} differ.${down}`);
