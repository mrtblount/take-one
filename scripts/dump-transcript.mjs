#!/usr/bin/env node
// Write a meeting's whole transcript (every word with its timings) to one local JSON file.
// Chunks overlap by a few seconds; a word that starts before the previous chunk ended is dropped.
//
// Usage: node scripts/dump-transcript.mjs <meetingKey> [out-file]
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const [meetingKey, outFile = `data/media/${meetingKey}.words.json`] = process.argv.slice(2);
if (!meetingKey) {
  console.error("usage: node scripts/dump-transcript.mjs <meetingKey> [out-file]");
  process.exit(2);
}
async function convexRun(fn, args) {
  const { stdout } = await run("npx", ["convex", "run", fn, JSON.stringify(args)], { maxBuffer: 64 * 1024 * 1024 });
  const start = stdout.search(/^[[{"]|^(null|true|false|-?\d)/m);
  return JSON.parse(stdout.slice(start));
}
const { chunks } = await convexRun("transcripts:progress", { meetingKey });
const words = [];
let lastEnd = -1;
for (let index = 0; index < chunks; index++) {
  const chunk = await convexRun("transcripts:chunk", { meetingKey, index });
  if (!chunk) continue;
  for (const word of chunk.words) {
    // Skip the overlap: anything that starts before the last kept word ended.
    if (word.s < lastEnd) continue;
    words.push(word);
    lastEnd = word.e;
  }
}
await writeFile(outFile, JSON.stringify({ meetingKey, words }));
console.log(`${meetingKey}: ${words.length} words -> ${outFile}`);
