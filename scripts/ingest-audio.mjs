#!/usr/bin/env node
// Cut a meeting's audio into ten-minute chunks and upload each to Convex file storage. There the
// meeting's run (npx convex run billposter:begin) transcribes it with word timings, and later cuts
// each tab's clip out of the same stored chunks. Chunks overlap by a few seconds so a word is never
// cut in half; the overlap is removed when the transcript is read.
//
// Usage: node scripts/ingest-audio.mjs <meetingKey> <audio-file> [--from <chunk>] [--to <chunk>] [--parallel <n>] [--transcribe]
//        node scripts/ingest-audio.mjs <meetingKey> <audio-file> --whole
//   --transcribe   have each chunk transcribed straight away instead of leaving it for the run
//   --heard        the meeting is already transcribed; only add its audio, for cutting clips
//   --whole        needs ASSEMBLYAI_API_KEY on the deployment: upload the recording in one piece and
//                  send it to AssemblyAI's own API, for speaker labels and the members' names as key
//                  terms. AssemblyAI calls the app back when it has finished.
//   --name-speakers with --whole: also tell AssemblyAI how many voices to expect and ask it to name them from
//                  the roster. What it names is stored on each word; nothing uses it to state who spoke yet.
//
// Needs ffmpeg and ffprobe on the PATH and a Convex dev deployment (`npx convex dev --once` has run).
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { rosterOn } from "../convex/reader/roster.ts";
import { convexRun } from "./convex-run.mjs";

const run = promisify(execFile);
const CHUNK_SECONDS = 600;
const OVERLAP_SECONDS = 4;

const [meetingKey, audioFile, ...rest] = process.argv.slice(2);
if (!meetingKey || !audioFile) {
  console.error("usage: node scripts/ingest-audio.mjs <meetingKey> <audio-file> [--from n] [--to n] [--parallel n]");
  process.exit(2);
}
const option = (name, fallback) => {
  const i = rest.indexOf(name);
  return i === -1 ? fallback : Number(rest[i + 1]);
};


const { stdout: probe } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audioFile]);
const duration = Number(probe.trim());

if (rest.includes("--whole")) {
  // One smaller file for the whole meeting: speech survives 32 kbit/s mono well, and the upload is quick.
  const whole = path.join(path.dirname(audioFile), `${meetingKey}.whole.mp3`);
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", audioFile, "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k", whole]);
  const uploadUrl = await convexRun("transcripts:uploadUrl", {});
  const response = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "audio/mpeg" }, body: await readFile(whole) });
  if (!response.ok) throw new Error(`upload failed: ${response.status}`);
  const { storageId } = await response.json();
  // The names of the members seated on the meeting's day, so the speech model spells them the way the
  // roster does. The day is the one on the meeting's public agenda; with no agenda on disk, today's members.
  const cities = JSON.parse(await readFile("data/cities.json", "utf8"));
  const city = cities.find((candidate) => meetingKey.startsWith(`${candidate.slug}-`));
  const agendaFile = `data/agenda/${meetingKey}.json`;
  const day = existsSync(agendaFile) ? JSON.parse(await readFile(agendaFile, "utf8")).date : undefined;
  const seated = city ? rosterOn(city, day) : [];
  const names = seated.flatMap((member) => [member.lastName, member.name]);
  // --name-speakers: also ask AssemblyAI how many voices to expect and which label is which member.
  const speakers = rest.includes("--name-speakers") ? seated.map((member) => member.name) : undefined;
  const jobId = await convexRun("assemblyai:transcribeRecording", { meetingKey, storageId, names, ...(speakers ? { speakers } : {}) });
  console.log(`${meetingKey}: ${(duration / 3600).toFixed(2)} hours sent to AssemblyAI as job ${jobId}. It calls the app back when it has finished; then start the run with: npx convex run billposter:begin '{"key":"${meetingKey}"}'`);
  process.exit(0);
}
const total = Math.ceil(duration / CHUNK_SECONDS);
const from = option("--from", 0);
const to = Math.min(option("--to", total - 1), total - 1);
const parallel = option("--parallel", 3);
const outDir = path.join(path.dirname(audioFile), meetingKey);
await mkdir(outDir, { recursive: true });
console.log(`${meetingKey}: ${(duration / 3600).toFixed(2)} hours, ${total} chunks; doing ${from} to ${to}, ${parallel} at a time`);

let cost = 0;
let words = 0;

async function ingest(index) {
  const startSeconds = index * CHUNK_SECONDS;
  const file = path.join(outDir, `chunk-${String(index).padStart(3, "0")}.mp3`);
  // "-reservoir 0" makes every MP3 frame stand alone, so the app can later cut each tab's clip out of
  // this file by copying whole frames, with no audio library (convex/mp3.ts).
  await run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    "-ss", String(startSeconds), "-t", String(CHUNK_SECONDS + OVERLAP_SECONDS),
    "-i", audioFile, "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "64k", "-reservoir", "0", file,
  ]);
  const uploadUrl = await convexRun("transcripts:uploadUrl", {});
  const response = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "audio/mpeg" }, body: await readFile(file) });
  if (!response.ok) throw new Error(`upload of chunk ${index} failed: ${response.status}`);
  const { storageId } = await response.json();
  const chunk = { meetingKey, index, offsetMs: startSeconds * 1000, storageId, format: "mp3" };
  const size = (await stat(file)).size;
  await convexRun("transcripts:addAudio", { ...chunk, standsAlone: true, alreadyHeard: rest.includes("--heard") });
  if (!rest.includes("--transcribe")) {
    console.log(`  chunk ${index} (${Math.round(size / 1024)} KB): uploaded`);
    return;
  }
  const result = await convexRun("assemblyai:transcribeChunk", chunk);
  cost += result.costUsd ?? 0;
  words += result.words;
  console.log(`  chunk ${index} (${Math.round(size / 1024)} KB): ${result.words} words in ${result.ms} ms, $${(result.costUsd ?? 0).toFixed(4)}`);
}

const queue = [];
for (let i = from; i <= to; i++) queue.push(i);
await Promise.all(
  Array.from({ length: parallel }, async () => {
    while (queue.length) {
      const index = queue.shift();
      try {
        await ingest(index);
      } catch (error) {
        console.error(`  chunk ${index} FAILED: ${String(error).slice(0, 300)}`);
      }
    }
  }),
);
console.log(
  rest.includes("--transcribe")
    ? `done: ${words} words, $${cost.toFixed(4)} of transcription`
    : `done: ${to - from + 1} chunks uploaded. Start the run with: npx convex run billposter:begin '{"key":"${meetingKey}"}'`,
);
