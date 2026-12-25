// Storing and reading what was heard in a recording.
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./functions";

/** A one-time address the ingest script uploads an audio chunk to. */
export const uploadUrl = internalMutation({
  args: {},
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

/** Saves one transcribed chunk, replacing an earlier attempt at the same chunk. */
export const saveChunk = internalMutation({
  args: {
    meetingKey: v.string(),
    index: v.number(),
    offsetMs: v.number(),
    text: v.string(),
    words: v.array(v.object({ w: v.string(), s: v.number(), e: v.number(), sp: v.optional(v.string()) })),
    model: v.string(),
    costUsd: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("transcriptChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", args.meetingKey).eq("index", args.index))
      .unique();
    if (existing) await ctx.db.delete("transcriptChunks", existing._id);
    await ctx.db.insert("transcriptChunks", args);
    // The audio this came from has now been heard.
    const audio = await ctx.db
      .query("audioChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", args.meetingKey).eq("index", args.index))
      .unique();
    if (audio) await ctx.db.patch("audioChunks", audio._id, { heard: true });
    return null;
  },
});

/** The words of a meeting between two moments, in order. */
export const between = internalQuery({
  args: { meetingKey: v.string(), fromMs: v.number(), toMs: v.number() },
  handler: async (ctx, { meetingKey, fromMs, toMs }) => {
    const chunks = await ctx.db
      .query("transcriptChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meetingKey))
      .take(200);
    const words = chunks.flatMap((c) => c.words).filter((w) => w.e >= fromMs && w.s <= toMs);
    return { words, text: words.map((w) => w.w).join(" ") };
  },
});

/** How much of a meeting has been transcribed so far. */
export const progress = internalQuery({
  args: { meetingKey: v.string() },
  handler: async (ctx, { meetingKey }) => {
    const chunks = await ctx.db
      .query("transcriptChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meetingKey))
      .take(200);
    return {
      chunks: chunks.length,
      words: chunks.reduce((n, c) => n + c.words.length, 0),
      costUsd: chunks.reduce((n, c) => n + (c.costUsd ?? 0), 0),
      lastMs: chunks.length ? Math.max(...chunks.map((c) => c.words[c.words.length - 1]?.e ?? 0)) : 0,
    };
  },
});

/** One stored chunk of a meeting, by its position. Used by scripts that read a whole transcript. */
export const chunk = internalQuery({
  args: { meetingKey: v.string(), index: v.number() },
  handler: async (ctx, { meetingKey, index }) => {
    return await ctx.db
      .query("transcriptChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meetingKey).eq("index", index))
      .unique();
  },
});

/** Registers one uploaded piece of audio as waiting to be heard. The meeting's run transcribes it. */
export const addAudio = internalMutation({
  args: {
    meetingKey: v.string(),
    index: v.number(),
    offsetMs: v.number(),
    storageId: v.id("_storage"),
    format: v.string(),
    standsAlone: v.boolean(),
    // Set when the meeting has already been transcribed and the audio is only being added for cutting clips.
    alreadyHeard: v.optional(v.boolean()),
  },
  handler: async (ctx, { alreadyHeard, ...piece }) => {
    const before = await ctx.db
      .query("audioChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", piece.meetingKey).eq("index", piece.index))
      .unique();
    // Uploading the same piece again replaces the earlier upload, and it will be heard again.
    const heard = alreadyHeard ?? false;
    if (before) await ctx.db.patch("audioChunks", before._id, { ...piece, heard });
    else await ctx.db.insert("audioChunks", { ...piece, heard });
    return null;
  },
});

/** The stored pieces of a meeting's recording, for cutting stretches out of it. Empty when the audio is not in storage or cannot be cut. */
export const audioFor = internalQuery({
  args: { meetingKey: v.string() },
  handler: async (ctx, { meetingKey }) => {
    const audio = await ctx.db
      .query("audioChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meetingKey))
      .take(200);
    if (!audio.every((piece) => piece.standsAlone)) return [];
    return audio.map(({ index, offsetMs, storageId }) => ({ index, offsetMs, storageId }));
  },
});

/** Marks a meeting's stored audio as not yet heard, so its next run transcribes all of it again. Returns how many pieces. */
export const hearAgain = internalMutation({
  args: { meetingKey: v.string() },
  handler: async (ctx, { meetingKey }) => {
    const audio = await ctx.db
      .query("audioChunks")
      .withIndex("by_meeting", (q) => q.eq("meetingKey", meetingKey))
      .take(200);
    for (const piece of audio) await ctx.db.patch("audioChunks", piece._id, { heard: false });
    return audio.length;
  },
});
