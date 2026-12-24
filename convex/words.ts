// Reading a stretch of a meeting's transcript back out of the database.
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel } from "./_generated/dataModel";

export type HeardWord = { w: string; s: number; e: number; sp?: string };

/** Each stored chunk is ten minutes of the recording, plus a few seconds that overlap the next one. */
export const CHUNK_MS = 600_000;

/**
 * Every word of a meeting between two moments, in order. Chunks overlap by a few seconds, so a word
 * that starts before the last kept word ended is the same sound heard twice, and is dropped.
 */
export async function loadWords(
  db: GenericDatabaseReader<DataModel>,
  meetingKey: string,
  fromMs = 0,
  toMs = Number.MAX_SAFE_INTEGER,
): Promise<HeardWord[]> {
  const first = Math.max(0, Math.floor(fromMs / CHUNK_MS) - 1);
  const last = toMs === Number.MAX_SAFE_INTEGER ? Number.MAX_SAFE_INTEGER : Math.floor(toMs / CHUNK_MS) + 1;
  const words: HeardWord[] = [];
  let lastEnd = -1;
  const chunks = db
    .query("transcriptChunks")
    .withIndex("by_meeting", (q) => q.eq("meetingKey", meetingKey).gte("index", first).lte("index", last));
  for await (const chunk of chunks) {
    for (const word of chunk.words) {
      if (word.s < lastEnd) continue;
      lastEnd = word.e;
      if (word.e >= fromMs && word.s <= toMs) words.push(word);
    }
  }
  return words;
}
