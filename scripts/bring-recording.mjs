#!/usr/bin/env node
// Take the audio out of a council meeting recording that a person downloaded.
//
// Take One does not fetch recordings from a host that asks robots to stay out. The video host these
// three cities use publishes a robots.txt that disallows every automated client except a few named
// search engines. So a person opens the city's public player, uses its download link, and hands the
// file to this script, which keeps only the sound: one mono MP3 under data/media/.
//
// Usage:
//   node scripts/bring-recording.mjs <client> <eventId> --where    print the public player link
//   node scripts/bring-recording.mjs <client> <eventId> <file>     take the audio out of <file>
//
// Reads the clerk's record in data/official/ or eval/official/ for the player link. Needs ffmpeg.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const [client, eventId, source] = process.argv.slice(2);
if (!client || !eventId || !source) {
  console.error("usage: node scripts/bring-recording.mjs <client> <eventId> --where | <downloaded-file>");
  process.exit(2);
}
const key = `${client}-${eventId}`;
const snapshotPath = [`data/official/${key}.json`, `eval/official/${key}.json`].find((p) => existsSync(p));
if (!snapshotPath) {
  console.error(`No clerk's record for ${key}. Run scripts/snapshot-official.py first.`);
  process.exit(1);
}
// Only the event header is read here: the date and the id of the recording in the city's player.
const { event } = JSON.parse(await readFile(snapshotPath, "utf8"));
const mediaId = event.EventMedia;
const playerUrl = mediaId ? `https://${client}.granicus.com/player/clip/${mediaId}` : null;

if (source === "--where") {
  console.log(playerUrl ?? `${key}: the clerk's record names no recording.`);
  process.exit(playerUrl ? 0 : 1);
}
if (!existsSync(source)) {
  console.error(`${source}: no such file. Download the recording from ${playerUrl ?? "the city's site"} first.`);
  process.exit(1);
}

await mkdir("data/media", { recursive: true });
const out = `data/media/${key}.mp3`;
const started = Date.now();
await run(
  "ffmpeg",
  ["-hide_banner", "-loglevel", "error", "-y", "-i", source,
    "-vn", "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "64k", out],
  { maxBuffer: 16 * 1024 * 1024 },
);
const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]);
const seconds = Math.round(Number(stdout.trim()));
await writeFile(
  `data/media/${key}.source.json`,
  JSON.stringify(
    { key, client, eventId: Number(eventId), mediaId, playerUrl, broughtFile: basename(source), seconds, broughtAt: new Date().toISOString() },
    null,
    1,
  ),
);
console.log(`${key}: ${(seconds / 3600).toFixed(2)} hours of audio in ${Math.round((Date.now() - started) / 1000)} s -> ${out}`);
