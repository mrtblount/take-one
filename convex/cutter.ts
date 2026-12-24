// The cutting room. Cuts each tab's clip out of the stored recording and attaches it to the tab.
//
// A clip is the member's remark, when there is one, followed by the roll-call moment: the clerk says
// the name, the member answers. The recording is stored in ten-minute MP3 pieces whose frames stand
// alone, so a clip is made by copying whole frames out of them (mp3.ts, pieces.ts). No audio library
// and no machine outside Convex is involved: the action reads the pieces from file storage, copies
// the frames, and stores the clip.
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { join } from "./mp3";
import { openRecording, type Piece, type Stretch } from "./pieces";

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
    const recording = openRecording(work.pieces, (storageId) => ctx.storage.get(storageId));

    const clips: { tabId: Id<"tabs">; storageId: Id<"_storage">; ms: number; answerOffsetMs: number; remarkOffsetMs: number | null }[] = [];
    for (const order of work.orders) {
      const parts: Stretch[] = [];
      for (const part of order.parts) parts.push(await recording.stretch(part.startMs, part.endMs));
      // Where a moment falls inside the clip: every part before it, then how far into its own part.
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
