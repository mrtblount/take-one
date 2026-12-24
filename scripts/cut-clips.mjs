#!/usr/bin/env node
// The cutting room. Cuts each tab's audio out of a meeting's recording and hands it to the app.
//
// The app decides what to cut: for every tab that passed its checks, the stretches of the recording
// to join (the member's remark when there is one, a short silence, then the roll-call moment). This
// script only does the cutting, with ffmpeg, from the audio a person brought in.
//
// Usage: node scripts/cut-clips.mjs <meetingKey> [--audio <file>]     default: data/media/<key>.mp3
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const args = process.argv.slice(2);
const key = args[0];
const audio = args.includes("--audio") ? args[args.indexOf("--audio") + 1] : `data/media/${key}.mp3`;
if (!key || !existsSync(audio)) {
  console.error(key ? `${audio}: no such file. Bring the recording first (scripts/bring-recording.mjs).` : "usage: node scripts/cut-clips.mjs <meetingKey> [--audio <file>]");
  process.exit(2);
}
const convexRun = async (fn, input) => {
  const { stdout } = await run("npx", ["convex", "run", fn, JSON.stringify(input)], { maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(stdout.slice(stdout.search(/^[[{"]|^(null|true|false|-?\d)/m)));
};
const seconds = (ms) => (ms / 1000).toFixed(3);

/** Joins the parts of one clip, with a short fade on each so no cut clicks, and a silence between. */
async function cut(plan, out) {
  const inputs = plan.parts.flatMap((part) => ["-ss", seconds(part.startMs), "-t", seconds(part.endMs - part.startMs), "-i", audio]);
  const faded = plan.parts.map((part, i) => {
    const length = (part.endMs - part.startMs) / 1000;
    return `[${i}:a]afade=t=in:d=0.04,afade=t=out:st=${Math.max(0, length - 0.06).toFixed(3)}:d=0.06[a${i}]`;
  });
  const joined =
    plan.parts.length === 2
      ? [...faded, `anullsrc=r=24000:cl=mono,atrim=duration=${seconds(plan.gapMs)}[gap]`, "[a0][gap][a1]concat=n=3:v=0:a=1[out]"]
      : [...faded, "[a0]anull[out]"];
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", joined.join(";"),
    "-map", "[out]", "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "64k", out]);
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]);
  return Math.round(Number(stdout.trim()) * 1000);
}

const todo = await convexRun("tabs:clipsToCut", { key });
console.log(`${key}: ${todo.length} clips to cut from ${audio}`);
const room = await mkdtemp(join(tmpdir(), "take-one-clips-"));
let left = todo.length;
try {
  for (let from = 0; from < todo.length; from += 40) {
    const batch = todo.slice(from, from + 40);
    const urls = await convexRun("tabs:clipUploadUrls", { count: batch.length });
    const clips = [];
    // Four at a time: ffmpeg is quick here, and the laptop stays usable.
    for (let i = 0; i < batch.length; i += 4) {
      await Promise.all(
        batch.slice(i, i + 4).map(async (plan, j) => {
          const file = join(room, `${plan.tabId}.mp3`);
          const ms = await cut(plan, file);
          const response = await fetch(urls[i + j], { method: "POST", headers: { "Content-Type": "audio/mpeg" }, body: await readFile(file) });
          if (!response.ok) throw new Error(`Upload failed for ${plan.tabId}: ${response.status}`);
          const { storageId } = await response.json();
          clips.push({ tabId: plan.tabId, storageId, ms, answerOffsetMs: plan.answerOffsetMs, remarkOffsetMs: plan.remarkOffsetMs });
        }),
      );
    }
    ({ left } = await convexRun("tabs:attachClips", { clips }));
    console.log(`  ${Math.min(from + 40, todo.length)} of ${todo.length} attached, ${left} still to cut`);
  }
} finally {
  await rm(room, { recursive: true, force: true });
}
console.log(left === 0 ? `${key}: every tab has its audio.` : `${key}: ${left} tabs are still waiting.`);
