"use node";
// AssemblyAI hears the recording: hours of many voices, with the millisecond every word starts and
// ends. Everything else in Take One is built on those timings: a roll call is found by the names and
// answers in order, a quote is checked word for word, and each tab's audio is cut at the exact word.
//
// Two routes to AssemblyAI's models:
// - With ASSEMBLYAI_API_KEY set, the whole recording goes to AssemblyAI's own API in one job, with
//   speaker labels and the members' names as key terms. A roll call then labels the voices for free:
//   whoever answers right after "Flynn?" is Flynn, for the rest of the meeting.
// - Without the key, each ten minutes goes to AssemblyAI's Universal model through the Convex AI
//   Gateway. That gives words and timings, which is enough to find every roll call.
//
// "Aye" and "nay" are one syllable each, so every roll call is then heard again by two other speech
// models (listenAgainTo, below), and code compares the three hearings member by member (hearing.ts).
import { AssemblyAI } from "assemblyai";
import { createHash } from "node:crypto";
import { getServiceToken } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";
import { openRecording, type Piece } from "./pieces";
import { traced } from "./sentry";

const GATEWAY_URL = "https://ai-gateway.convex.dev/v1/audio/transcriptions";
const GATEWAY_MODEL = "assemblyai/universal-3-6-pro";
const OWN_MODEL = "assemblyai-stt-3-7";
const CHUNK_MS = 600_000;

type GatewayWord = { word: string; start: number; end: number };

/** AssemblyAI does not sign its callbacks, so the app asks it to send back a value only the two of them know. */
export const callbackSecret = (key: string) => createHash("sha256").update(`take-one:${key}`).digest("hex");

/** With the key: one job for the whole recording. AssemblyAI calls back at /assemblyai/done when it has finished. */
export const transcribeRecording = internalAction({
  args: { meetingKey: v.string(), storageId: v.id("_storage"), names: v.array(v.string()), speakers: v.optional(v.array(v.string())) },
  handler: async (ctx, { meetingKey, storageId, names, speakers }): Promise<string> => {
    if (!env.ASSEMBLYAI_API_KEY) throw new Error("ASSEMBLYAI_API_KEY is not set. Without it, use transcribeChunk.");
    const audio = await ctx.storage.getUrl(storageId);
    if (!audio) throw new Error("The uploaded recording is missing from storage.");
    const client = new AssemblyAI({ apiKey: env.ASSEMBLYAI_API_KEY });
    const job = await client.transcripts.submit({
      audio,
      speech_models: [OWN_MODEL],
      speaker_labels: true,
      // The clerk says each member's name dozens of times; telling the model the names keeps them spelled right.
      keyterms_prompt: names.slice(0, 100),
      // With the members' full names: ask how many voices to expect, and ask AssemblyAI to say which label is
      // which member. Left alone, a roll call's one-word answers take the clerk's label, and a long meeting can
      // come back with two labels in all (seen on 2026-12-28). A name it gives is a proposal, not a fact.
      ...(speakers && speakers.length > 0
        ? {
            speaker_options: { min_speakers_expected: Math.max(2, Math.ceil(speakers.length / 2)), max_speakers_expected: speakers.length + 12 },
            speech_understanding: { request: { speaker_identification: { speaker_type: "name" as const, known_values: speakers } } },
          }
        : {}),
      webhook_url: `${env.CONVEX_SITE_URL}/assemblyai/done?meeting=${encodeURIComponent(meetingKey)}`,
      webhook_auth_header_name: "x-take-one",
      webhook_auth_header_value: callbackSecret(env.ASSEMBLYAI_API_KEY),
    });
    return job.id;
  },
});

/** Fetches a finished job and saves its words in ten-minute rows, each word with its speaker label. */
export const collect = internalAction({
  args: { meetingKey: v.string(), transcriptId: v.string() },
  handler: async (ctx, { meetingKey, transcriptId }): Promise<number> => {
    if (!env.ASSEMBLYAI_API_KEY) throw new Error("ASSEMBLYAI_API_KEY is not set.");
    const client = new AssemblyAI({ apiKey: env.ASSEMBLYAI_API_KEY });
    const job = await client.transcripts.get(transcriptId);
    if (job.status !== "completed") throw new Error(`The job is ${job.status}${job.error ? `: ${job.error}` : ""}.`);
    // Each word takes the speaker of the utterance it falls in: that is where a name is put when names were asked for.
    const utterances = job.utterances ?? [];
    let at = 0;
    const words = (job.words ?? []).map((word) => {
      while (at < utterances.length && utterances[at].end < word.start) at++;
      const inside = at < utterances.length && utterances[at].start <= word.start ? utterances[at].speaker : null;
      return { w: word.text, s: word.start, e: word.end, sp: inside ?? word.speaker ?? undefined };
    });
    const last = words.length > 0 ? Math.floor(words[words.length - 1].s / CHUNK_MS) : -1;
    for (let index = 0; index <= last; index++) {
      const chunk = words.filter((word) => Math.floor(word.s / CHUNK_MS) === index);
      await ctx.runMutation(internal.transcripts.saveChunk, {
        meetingKey,
        index,
        offsetMs: index * CHUNK_MS,
        text: chunk.map((word) => word.w).join(" "),
        words: chunk,
        model: OWN_MODEL,
      });
    }
    return words.length;
  },
});

/** Without the key: transcribes one uploaded ten-minute chunk through the gateway and saves its words. */
export const transcribeChunk = internalAction({
  args: {
    meetingKey: v.string(),
    index: v.number(),
    offsetMs: v.number(),
    storageId: v.id("_storage"),
    format: v.string(),
  },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new Error("The uploaded chunk is missing from storage.");
    const started = Date.now();
    const audio = Buffer.from(await blob.arrayBuffer()).toString("base64");
    const body = await traced(`listen to chunk ${args.index}`, { meetingKey: args.meetingKey }, () => hear(audio, args.format, GATEWAY_MODEL));
    // Timings come back in seconds from the start of the chunk. They are kept in milliseconds from the start of the recording.
    const words = (body.words ?? []).map((word) => ({
      w: word.word.trim(),
      s: Math.round(word.start * 1000) + args.offsetMs,
      e: Math.round(word.end * 1000) + args.offsetMs,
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
    // The audio stays in storage: each tab's clip is cut from it later (cutter.ts).
    return { words: words.length, audioSeconds: body.usage?.seconds ?? null, costUsd: body.usage?.cost ?? null, ms: Date.now() - started };
  },
});

/** The speech models that listen to each roll call again. */
const OTHER_LISTENERS = ["elevenlabs/scribe-v2", "openai/whisper-large-v3-turbo"] as const;

/**
 * A second and a third opinion on every roll call. "Aye" and "nay" are one syllable each, the hardest
 * thing in a meeting for any speech model to hear. Two other models listen to the same seconds, cut
 * from the stored recording, and what each heard goes back to code, which decides (hearing.ts): an
 * answer one of them heard differently is not taken as heard, and the clerk's count has to settle it.
 */
export const listenAgainTo = internalAction({
  args: { meetingKey: v.string(), stretches: v.array(v.object({ startMs: v.number(), endMs: v.number() })) },
  handler: async (ctx, { meetingKey, stretches }) => {
    const pieces: Piece[] = await ctx.runQuery(internal.transcripts.audioFor, { meetingKey });
    const recording = openRecording(pieces, (storageId) => ctx.storage.get(storageId));
    const listenTo = async ({ startMs, endMs }: { startMs: number; endMs: number }) => {
      const stretch = await recording.stretch(startMs, endMs);
      const audio = Buffer.from(stretch.bytes).toString("base64");
      const listens = await Promise.all(
        OTHER_LISTENERS.map(async (model) => {
          try {
            const body = await hear(audio, "mp3", model);
            const words = (body.words ?? []).map((word) => ({
              w: word.word.trim(),
              s: Math.round(word.start * 1000 + stretch.startMs),
              e: Math.round(word.end * 1000 + stretch.startMs),
            }));
            return { model, words };
          } catch {
            // A listener that cannot be reached has no opinion. The others still count.
            return { model, words: [] };
          }
        }),
      );
      return { startMs: stretch.startMs, endMs: stretch.endMs, listens };
    };
    // A few roll calls at a time, so a long meeting does not send dozens of requests at once.
    const heard: Awaited<ReturnType<typeof listenTo>>[] = [];
    for (let at = 0; at < stretches.length; at += 4) {
      heard.push(...(await traced(`listen again to roll calls ${at + 1} to ${Math.min(at + 4, stretches.length)}`, { meetingKey }, () => Promise.all(stretches.slice(at, at + 4).map(listenTo)))));
    }
    return heard;
  },
});

/**
 * Hears a short piece of audio and returns the words with their timings. For checking a cut clip, or
 * anything else made from the recordings, when nobody is there to listen to it.
 */
export const hearThis = internalAction({
  args: { audio: v.string(), format: v.string(), model: v.optional(v.string()) },
  handler: async (_ctx, { audio, format, model }) => {
    const body = await hear(audio, format, model ?? GATEWAY_MODEL);
    return (body.words ?? []).map((word) => ({ w: word.word.trim(), s: Math.round(word.start * 1000), e: Math.round(word.end * 1000) }));
  },
});

/** One request to the gateway's transcription endpoint, asking for a timing on every word. */
async function hear(audio: string, format: string, model: string) {
  const response = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${await getServiceToken("ai-gateway")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      input_audio: { data: audio, format },
      response_format: "verbose_json",
      timestamp_granularities: ["word"],
    }),
  });
  const raw = await response.text();
  if (!response.ok) throw new Error(`Transcription failed (${response.status}): ${raw.slice(0, 300)}`);
  return JSON.parse(raw) as { text?: string; words?: GatewayWord[]; usage?: { seconds?: number; cost?: number } };
}
