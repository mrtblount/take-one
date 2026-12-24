#!/usr/bin/env node
// Fetch the audio track of a council meeting's official recording.
//
// Cities that publish through Granicus list a media id on each meeting in the clerk's record. The
// public player page for that id names the recording file. ffmpeg then reads only the audio out of
// it (about a minute and a half per hour of meeting) into one mono MP3 under data/media/.
//
// Usage: node scripts/fetch-audio.mjs <client> <eventId>
//   e.g. node scripts/fetch-audio.mjs denver 13100
//
// Reads the snapshot in data/official/ or eval/official/ to find the media id. Needs ffmpeg.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const [client, eventId] = process.argv.slice(2);
if (!client || !eventId) {
  console.error("usage: node scripts/fetch-audio.mjs <client> <eventId>");
  process.exit(2);
}
const key = `${client}-${eventId}`;
const snapshotPath = [`data/official/${key}.json`, `eval/official/${key}.json`].find((p) => existsSync(p));
if (!snapshotPath) {
  console.error(`No snapshot for ${key}. Run scripts/snapshot-official.py first.`);
  process.exit(1);
}
const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
const mediaId = snapshot.event.EventMedia;
if (!mediaId || !/^\d+$/.test(String(mediaId))) {
  console.error(`${key}: the clerk's record has no Granicus media id (EventMedia = ${mediaId}).`);
  process.exit(1);
}

const playerUrl = `https://${client}.granicus.com/player/clip/${mediaId}`;
const page = await (await fetch(playerUrl, { headers: { "User-Agent": USER_AGENT } })).text();
const guid = page.match(new RegExp(`archive/${client}/(${client}_[0-9a-f-]+)\\.mp4`))?.[1];
if (!guid) {
  console.error(`${key}: could not find the recording file on ${playerUrl}`);
  process.exit(1);
}
const recordingUrl = `https://archive-video.granicus.com/${client}/${guid}.mp4`;

await mkdir("data/media", { recursive: true });
const out = `data/media/${key}.mp3`;
console.log(`${key}: ${recordingUrl}`);
const started = Date.now();
await run(
  "ffmpeg",
  ["-hide_banner", "-loglevel", "error", "-y", "-user_agent", USER_AGENT, "-i", recordingUrl,
    "-vn", "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "64k", out],
  { maxBuffer: 16 * 1024 * 1024 },
);
const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]);
const seconds = Math.round(Number(stdout.trim()));
await writeFile(
  `data/media/${key}.source.json`,
  JSON.stringify({ key, client, eventId: Number(eventId), mediaId, playerUrl, recordingUrl, seconds, fetchedAt: new Date().toISOString() }, null, 1),
);
console.log(`${key}: ${(seconds / 3600).toFixed(2)} hours of audio in ${Math.round((Date.now() - started) / 1000)} s -> ${out}`);
