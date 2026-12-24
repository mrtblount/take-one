"use node";
// Speech to text for council recordings, with the millisecond every word starts and ends.
//
// Two routes to the same AssemblyAI model family:
// - Until ASSEMBLYAI_API_KEY is set, each ten-minute chunk goes to AssemblyAI's Universal model
//   through the Convex AI Gateway. That gives words and timings, which is enough to find a roll call.
// - With the key, the whole recording goes to AssemblyAI directly for speaker labels and key terms
//   (member names, street names), so a tab can play a member's own remarks. That route is not built yet.
import { getServiceToken } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

const GATEWAY_URL = "https://ai-gateway.convex.dev/v1/audio/transcriptions";
const GATEWAY_MODEL = "assemblyai/universal-3-6-pro";

type GatewayWord = { word: string; start: number; end: number };

/** Transcribes one uploaded chunk and saves its words, timed from the start of the whole recording. */
export const transcribeChunk = internalAction({
  args: {
    meetingKey: v.string(),
    index: v.number(),
    offsetMs: v.number(),
    storageId: v.id("_storage"),
    format: v.string(),
    keep: v.optional(v.boolean()),
    // AssemblyAI settings passed through the gateway, as JSON: for example key terms and speaker labels.
    assemblyaiOptions: v.optional(v.string()),
    dryRun: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new Error("The uploaded chunk is missing from storage.");
    const audio = Buffer.from(await blob.arrayBuffer()).toString("base64");
    const started = Date.now();
    const response = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await getServiceToken("ai-gateway")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GATEWAY_MODEL,
        input_audio: { data: audio, format: args.format },
        response_format: "verbose_json",
        timestamp_granularities: ["word"],
        ...(args.assemblyaiOptions ? { provider: { options: { assemblyai: JSON.parse(args.assemblyaiOptions) } } } : {}),
      }),
    });
    const raw = await response.text();
    if (!response.ok) throw new Error(`Transcription failed (${response.status}): ${raw.slice(0, 300)}`);
    const body = JSON.parse(raw) as {
      text?: string;
      words?: GatewayWord[];
      usage?: { seconds?: number; cost?: number };
    };
    if (args.dryRun) {
      // Show what came back without saving it: used to learn which settings the gateway passes on.
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        keys: Object.keys(parsed),
        firstWords: ((parsed.words as unknown[]) ?? []).slice(0, 6),
        text: String(parsed.text ?? "").slice(0, 1200),
        utterances: Array.isArray(parsed.utterances) ? (parsed.utterances as unknown[]).slice(0, 2) : null,
        ms: Date.now() - started,
      };
    }
    const words = (body.words ?? []).map((w) => ({
      w: w.word.trim(),
      s: Math.round(w.start * 1000) + args.offsetMs,
      e: Math.round(w.end * 1000) + args.offsetMs,
    }));
    await ctx.runMutation(internal.transcripts.saveChunk, {
      meetingKey: args.meetingKey,
      index: args.index,
      offsetMs: args.offsetMs,
      text: body.text ?? "",
      words,
      model: GATEWAY_MODEL,
      costUsd: body.usage?.cost,
    });
    // The chunk was only needed to be heard once.
    if (!args.keep) await ctx.storage.delete(args.storageId);
    return {
      words: words.length,
      audioSeconds: body.usage?.seconds ?? null,
      costUsd: body.usage?.cost ?? null,
      ms: Date.now() - started,
    };
  },
});

/**
 * A second opinion on a short stretch of audio: transcribe an uploaded clip with any speech model the
 * gateway serves and return the words without saving them. One-syllable answers ("aye", "nay") are the
 * hardest thing in a roll call to hear, so a roll call that does not add up is listened to again.
 */
export const listenAgain = internalAction({
  args: { storageId: v.id("_storage"), format: v.string(), model: v.optional(v.string()), offsetMs: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new Error("The uploaded clip is missing from storage.");
    const model = args.model ?? GATEWAY_MODEL;
    const response = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await getServiceToken("ai-gateway")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input_audio: { data: Buffer.from(await blob.arrayBuffer()).toString("base64"), format: args.format },
        response_format: "verbose_json",
        timestamp_granularities: ["word"],
      }),
    });
    const raw = await response.text();
    await ctx.storage.delete(args.storageId);
    if (!response.ok) throw new Error(`Transcription failed (${response.status}): ${raw.slice(0, 300)}`);
    const body = JSON.parse(raw) as { text?: string; words?: GatewayWord[]; usage?: { cost?: number } };
    const offset = args.offsetMs ?? 0;
    return {
      model,
      text: body.text ?? "",
      words: (body.words ?? []).map((w) => ({
        w: w.word.trim(),
        s: Math.round(w.start * 1000) + offset,
        e: Math.round(w.end * 1000) + offset,
      })),
      costUsd: body.usage?.cost ?? null,
    };
  },
});
