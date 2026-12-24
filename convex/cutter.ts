// The cutting room. Cuts each tab's clip out of the stored recording and attaches it to the tab.
//
// A clip is the member's remark, when there is one, followed by the roll-call moment: the clerk says
// the name, the member answers. The recording is stored in ten-minute MP3 pieces whose frames stand
// alone, so a clip is made by copying whole frames out of them (mp3.ts). No audio library and no
// machine outside Convex is involved: the action reads the pieces from file storage, copies the
// frames, and stores the clip.
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { cut, framesStandAlone, indexFrames, join, type Mp3 } from "./mp3";

/** One ten-minute piece of a recording in file storage. */
type Piece = { index: number; offsetMs: number; storageId: Id<"_storage"> };
/** What to cut for one tab: stretches of the recording, and the moments inside them a page needs to find. */
type Order = {
  tabId: Id<"tabs">;
  parts: { startMs: number; endMs: number }[];
  remarkAtMs: number | null;
  answerAtMs: number;
};

/** Cuts and attaches the clip for every tab of one flyer. Returns how many it cut. */
export const cutFlyer = internalAction({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }): Promise<number> => {
    const work: { pieces: Piece[]; orders: Order[] } = await ctx.runQuery(internal.tabs.clipOrders, { flyerId });
    // Each piece is read from storage once, however many clips come out of it.
    const open = new Map<number, { bytes: Uint8Array; mp3: Mp3; lengthMs: number }>();
    const piece = async (index: number) => {
      const found = open.get(index);
      if (found) return found;
      const stored = work.pieces.find((candidate) => candidate.index === index);
      const blob = stored ? await ctx.storage.get(stored.storageId) : null;
      if (!blob) throw new Error(`Piece ${index} of the recording is not in storage.`);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const mp3 = indexFrames(bytes);
      if (!framesStandAlone(bytes, mp3)) throw new Error(`Piece ${index} was not encoded with frames that stand alone, so it cannot be cut by copying frames.`);
      const opened = { bytes, mp3, lengthMs: (mp3.frames.length * mp3.samplesPerFrame * 1000) / mp3.sampleRate };
      open.set(index, opened);
      return opened;
    };
    const offsets = new Map(work.pieces.map((stored) => [stored.index, stored.offsetMs]));
    const pieceAt = (ms: number) => {
      // The last piece that starts at or before this moment.
      const starting = work.pieces.filter((stored) => stored.offsetMs <= ms).sort((a, b) => b.offsetMs - a.offsetMs)[0];
      if (!starting) throw new Error(`No piece of the recording covers ${ms} ms.`);
      return starting.index;
    };

    /** One stretch of the recording as frames. A stretch that runs past the end of a piece carries on in the next. */
    const stretch = async (startMs: number, endMs: number) => {
      const copied: Uint8Array[] = [];
      let from = startMs;
      let realStart: number | null = null;
      let realEnd = startMs;
      while (from < endMs) {
        const index = pieceAt(from);
        const offset = offsets.get(index) ?? 0;
        const { bytes, mp3, lengthMs } = await piece(index);
        const to = Math.min(endMs, offset + lengthMs);
        if (to <= from) break;
        const copy = cut(bytes, mp3, from - offset, to - offset);
        copied.push(copy.bytes);
        realStart ??= offset + copy.startMs;
        realEnd = offset + copy.endMs;
        from = realEnd;
      }
      return { bytes: join(copied), startMs: realStart ?? startMs, endMs: realEnd };
    };

    const clips: { tabId: Id<"tabs">; storageId: Id<"_storage">; ms: number; answerOffsetMs: number; remarkOffsetMs: number | null }[] = [];
    for (const order of work.orders) {
      const parts: { bytes: Uint8Array; startMs: number; endMs: number }[] = [];
      for (const part of order.parts) parts.push(await stretch(part.startMs, part.endMs));
      // Where the remark and the answer fall inside the clip: every part before them, then how far into their own part.
      const within = (atMs: number) => {
        let before = 0;
        for (const part of parts) {
          if (atMs >= part.startMs && atMs <= part.endMs) return Math.round(before + atMs - part.startMs);
          before += part.endMs - part.startMs;
        }
        return Math.round(before);
      };
      const audio = join(parts.map((part) => part.bytes));
      const storageId = await ctx.storage.store(new Blob([audio.slice().buffer], { type: "audio/mpeg" }));
      clips.push({
        tabId: order.tabId,
        storageId,
        ms: Math.round(parts.reduce((total, part) => total + part.endMs - part.startMs, 0)),
        answerOffsetMs: within(order.answerAtMs),
        remarkOffsetMs: order.remarkAtMs === null ? null : within(order.remarkAtMs),
      });
    }
    if (clips.length > 0) await ctx.runMutation(internal.tabs.attachClips, { clips });
    return clips.length;
  },
});
