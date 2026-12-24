#!/usr/bin/env node
// Write a meeting's whole transcript (every word with its timings) to one local JSON file.
// Chunks overlap by a few seconds; a word that starts before the previous chunk ended is dropped.
//
// Usage: node scripts/dump-transcript.mjs <meetingKey> [out-file]
import { writeFile } from "node:fs/promises";
import { convexRun } from "./convex-run.mjs";

const [meetingKey, outFile = `data/media/${meetingKey}.words.json`] = process.argv.slice(2);
if (!meetingKey) {
  console.error("usage: node scripts/dump-transcript.mjs <meetingKey> [out-file]");
  process.exit(2);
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
