// Reading a stretch of a recording back out of file storage.
//
// A recording is stored in ten-minute MP3 pieces that overlap by a few seconds. A stretch is copied
// out as whole frames (mp3.ts); one that runs past the end of a piece carries on in the next.
// Used to cut each tab's clip (cutter.ts) and to hear a roll call again (assemblyai.ts).
import type { Id } from "./_generated/dataModel";
import { cut, framesStandAlone, indexFrames, join, type Mp3 } from "./mp3";

/** One ten-minute piece of a recording in file storage. */
export type Piece = { index: number; offsetMs: number; storageId: Id<"_storage"> };

/** A stretch of the recording as MP3 bytes, with the moments it really starts and ends. */
export type Stretch = { bytes: Uint8Array; startMs: number; endMs: number };

/**
 * Opens a recording for cutting. `load` fetches one stored piece. Each piece is fetched once,
 * however many stretches come out of it.
 */
export function openRecording(pieces: Piece[], load: (storageId: Id<"_storage">) => Promise<Blob | null>) {
  const open = new Map<number, { bytes: Uint8Array; mp3: Mp3; lengthMs: number }>();

  async function piece(index: number) {
    const found = open.get(index);
    if (found) return found;
    const stored = pieces.find((candidate) => candidate.index === index);
    const blob = stored ? await load(stored.storageId) : null;
    if (!blob) throw new Error(`Piece ${index} of the recording is not in storage.`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const mp3 = indexFrames(bytes);
    if (!framesStandAlone(bytes, mp3)) {
      throw new Error(`Piece ${index} was not encoded with frames that stand alone, so it cannot be cut by copying frames.`);
    }
    const opened = { bytes, mp3, lengthMs: (mp3.frames.length * mp3.samplesPerFrame * 1000) / mp3.sampleRate };
    open.set(index, opened);
    return opened;
  }

  /** The last piece that starts at or before a moment. */
  function pieceAt(ms: number): Piece {
    const starting = pieces.filter((stored) => stored.offsetMs <= ms).sort((a, b) => b.offsetMs - a.offsetMs)[0];
    if (!starting) throw new Error(`No piece of the recording covers ${ms} ms.`);
    return starting;
  }

  /** One stretch of the recording, between two moments counted from its start. */
  async function stretch(startMs: number, endMs: number): Promise<Stretch> {
    const copied: Uint8Array[] = [];
    let from = Math.max(0, startMs);
    let realStart: number | null = null;
    let realEnd = from;
    while (from < endMs) {
      const { index, offsetMs } = pieceAt(from);
      const { bytes, mp3, lengthMs } = await piece(index);
      const to = Math.min(endMs, offsetMs + lengthMs);
      if (to <= from) break;
      const copy = cut(bytes, mp3, from - offsetMs, to - offsetMs);
      copied.push(copy.bytes);
      realStart ??= offsetMs + copy.startMs;
      realEnd = offsetMs + copy.endMs;
      // The next copy starts where this one's last frame ended.
      from = realEnd;
    }
    return { bytes: join(copied), startMs: realStart ?? startMs, endMs: realEnd };
  }

  return { stretch };
}
