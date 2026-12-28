#!/usr/bin/env node
// Tell the app about a meeting before it is read: the council and its members, the meeting, and its
// public agenda. Nothing about what happened at the meeting is sent.
//
// Usage: node scripts/bring-meeting.mjs <meetingKey>      e.g. denver-13100
//
// Reads data/cities.json, data/agenda/<key>.json (made by scripts/agenda-only.py) and, for the length
// of the recording, data/media/<key>.source.json (made by scripts/bring-recording.mjs).
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { rosterOn } from "../convex/reader/roster.ts";
import { convexRun } from "./convex-run.mjs";

const [key] = process.argv.slice(2);
if (!key) {
  console.error("usage: node scripts/bring-meeting.mjs <meetingKey>");
  process.exit(2);
}
const json = async (path) => JSON.parse(await readFile(path, "utf8"));

const agendaPath = [`data/agenda/${key}.json`, `eval/agenda/${key}.json`].find((path) => existsSync(path));
if (!agendaPath) {
  console.error(`No agenda for ${key}. Run scripts/agenda-only.py on its clerk's record first.`);
  process.exit(1);
}
const agenda = await json(agendaPath);
const cities = await json("data/cities.json");
const city = cities.find((candidate) => candidate.legistar === agenda.client);
if (!city) {
  console.error(`data/cities.json has no council for ${agenda.client}.`);
  process.exit(1);
}
const sourcePath = `data/media/${key}.source.json`;
const seconds = existsSync(sourcePath) ? (await json(sourcePath)).seconds : 0;

// The council goes in whole: everyone who sat on it, each with the days they were seated. The app
// takes the roster of a meeting's own day from that (convex/reader/roster.ts).
await convexRun("meetings:saveCity", city);
const meetingId = await convexRun("meetings:saveMeeting", {
  city: city.slug,
  key,
  date: agenda.date,
  title: agenda.body.replace(/^\*\s*/, ""),
  sourceUrl: agenda.sourceUrl ?? `https://${agenda.client}.legistar.com/Calendar.aspx`,
  // A link for a person to open. The recording itself comes through scripts/fetch-recording.mjs.
  playerUrl: agenda.mediaId ? `https://${agenda.client}.granicus.com/player/clip/${agenda.mediaId}` : "",
  durationMs: seconds * 1000,
  agenda: agenda.lines,
});
console.log(`${key}: ${city.name} ${agenda.body}, ${agenda.date}, ${rosterOn(city, agenda.date).length} members seated that day, ${agenda.lines.length} agenda lines -> ${meetingId}`);
