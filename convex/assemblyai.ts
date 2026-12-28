"use node";
// AssemblyAI hears the recording: hours of many voices, with the millisecond every word starts and
// ends. Everything else in Take One is built on those timings: a roll call is found by the names and
// answers in order, a quote is checked word for word, and each tab's audio is cut at the exact word.
//
// Two routes to AssemblyAI's models:
// - With ASSEMBLYAI_API_KEY set, the whole recording can go to AssemblyAI's own API in one job, with
//   speaker labels and the members' names as key terms. The hope was that a roll call would then
//   label the voices for free (whoever answers right after "Flynn?" is Flynn for the rest of the
//   meeting). Measured on three meetings on 2026-12-28, it does not: a one-word answer mostly gets
//   the clerk's label, and with the roster given the service named 27 of 36 Denver turns (25 rightly)
//   and four of nine Pittsburgh members. So a label is a proposal and nothing is printed from it.
// - Without the key, each ten minutes goes to AssemblyAI's Universal model through the Convex AI
//   Gateway. That gives words and timings, which is enough to find every roll call.
//
// "Aye" and "nay" are one syllable each, so every roll call is then heard again by two other speech
// models (listenAgainTo, below), and code compares the three hearings member by member (hearing.ts).
// The words printed on a tab are heard again too, by one other model, once the tab's clip is cut
// (listenAgainToQuotes, below), and code compares the two hearings word by word (quotes.ts).
import { AssemblyAI } from "assemblyai";
import { createHash } from "node:crypto";
import { getServiceToken } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { env, internalAction } from "./_generated/server";
import { indexFrames, upTo } from "./mp3";
import { openRecording, type Piece } from "./pieces";
import { compareHearings, differs, withinQuote } from "./quotes";
import { reporting, Sentry, traced } from "./sentry";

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

/** How many quotes are heard at a time, and the wait before the next few, so that a long list never reaches the gateway all at once. */
const QUOTES_AT_ONCE = 3;
const PAUSE_MS = 1000;
/**
 * The most quotes one run of the action hears. The rest go to the next run. Eight lots of three, each
 * heard at most twice, finish inside the ten minutes an action is given even if every answer is slow.
 */
const QUOTES_A_RUN = 24;
/** A listener that has not answered in this long is not waited for. A quote is under thirty seconds, and is usually heard in two or three. */
const PATIENCE_MS = 30_000;

/** What one run of listenAgainToQuotes did. */
type QuotesHeard = {
  /** The meeting it went through, or null when there was none to go through. */
  meeting: string | null;
  /** Quotes that now have a second hearing, how many of those differ from the printed words at all, and in how many a tab has a word to mark. */
  heard: number;
  differ: number;
  marked: number;
  /** Quotes it tried and has no second hearing for: the listener could not be reached, or wrote nothing. They are tried again next time. */
  noOpinion: number;
  /** Why the first of those has none, in words: what the gateway answered, for one. Null when every quote was heard. */
  why: string | null;
  /** The meeting's line in its public log, as it now reads. */
  said: string | null;
  /** The meetings a later run has been scheduled to go through. */
  next: string[];
};

/**
 * A second opinion on every quote. The words printed on a tab are one speech model's hearing, and a
 * word can be wrong ("department" where the member says "debarment"). So one of the other listeners
 * hears the same seconds: the start of the tab's own clip, up to where the words end and the roll call
 * begins. What it wrote goes back to code (quotes.ts, tabs.ts), which compares the two hearings word by
 * word and keeps every place where they differ, with whether it is one a tab marks. Nothing is decided
 * here, and the printed words stay.
 *
 * A difference has to come back, as with a roll call: a quote the listener heard differently is heard
 * once more, and both hearings are kept. A listener that cannot be reached, or writes nothing, has no
 * opinion: that tab is left as it was, and is heard the next time this runs.
 *
 * A meeting's run schedules this when the meeting is posted. Run by hand with no meetings named, it
 * goes through every meeting that is up, one after another, and hears only the quotes that have no
 * second hearing yet, so it is safe to run again.
 */
export const listenAgainToQuotes = internalAction({
  args: {
    // The meetings to go through, in order. Left out: every meeting that is up and has a quote still to hear.
    meetingKeys: v.optional(v.array(v.string())),
    // Stop after trying this many quotes. For trying it on a few first.
    limit: v.optional(v.number()),
    // The wait between one few quotes and the next, in milliseconds.
    pauseMs: v.optional(v.number()),
    // Which of the other listeners hears them. Left out: the first.
    listener: v.optional(v.string()),
  },
  handler: async (ctx, { meetingKeys, limit, pauseMs = PAUSE_MS, listener = OTHER_LISTENERS[0] }): Promise<QuotesHeard> => {
    if (!OTHER_LISTENERS.some((model) => model === listener)) throw new Error(`"${listener}" is not one of the other listeners: ${OTHER_LISTENERS.join(", ")}.`);
    const waiting = async () => (await ctx.runQuery(internal.tabs.secondHearings, {})).meetings.filter((meeting) => meeting.waiting > 0).map((meeting) => meeting.meeting);
    const queue: string[] = meetingKeys ?? (await waiting());
    const [meetingKey, ...later] = queue;
    if (meetingKey === undefined || (limit !== undefined && limit <= 0)) return { meeting: null, heard: 0, differ: 0, marked: 0, noOpinion: 0, why: null, said: null, next: [] };

    const { trace, quotes } = await ctx.runQuery(internal.tabs.quotesToHear, { meetingKey });
    const todo = quotes.slice(0, Math.min(QUOTES_A_RUN, limit ?? QUOTES_A_RUN));
    type Quote = (typeof quotes)[number];
    type Heard = { tabId: Id<"tabs">; of: Quote["of"]; model: string; listens: string[] };

    // A quote either comes back heard, or with the reason it has no second hearing this time.
    const hearQuote = async (quote: Quote): Promise<Heard | { why: string; unreached?: unknown }> => {
      const blob = await ctx.storage.get(quote.storageId);
      if (!blob) return { why: "The tab's clip is not in storage." };
      const clip = new Uint8Array(await blob.arrayBuffer());
      let audio: string;
      try {
        // The clip is the member's words and then the roll call. Only the words are sent.
        audio = Buffer.from(upTo(clip, indexFrames(clip), quote.untilMs)).toString("base64");
      } catch {
        return { why: "The tab's clip is not audio that can be cut, so there was nothing to send." };
      }
      const listen = async (): Promise<string | { why: string; unreached?: unknown }> => {
        try {
          const body = await hear(audio, "mp3", listener, AbortSignal.timeout(PATIENCE_MS));
          const words = (body.words ?? []).map((word) => ({ w: word.word, s: word.start * 1000, e: word.end * 1000 }));
          // The audio starts a little before the words and ends a little after. What was heard there is left
          // out. A quote is a few hundred letters; a model that runs on and on is kept to two thousand.
          const said = (words.length > 0 ? withinQuote(words, quote.fromMs, quote.toMs) : (body.text ?? "").trim()).slice(0, 2000);
          // A listener that wrote nothing has no opinion.
          return said === "" ? { why: `${listener} wrote nothing for the quote.` } : said;
        } catch (error) {
          // A listener that cannot be reached has no opinion.
          return { why: `${listener} could not be reached. ${error instanceof Error ? error.message : String(error)}`.slice(0, 400), unreached: error };
        }
      };
      const first = await listen();
      if (typeof first !== "string") return first;
      const heard = { tabId: quote.tabId, of: quote.of, model: listener };
      if (!differs(compareHearings(quote.words, first))) return { ...heard, listens: [first] };
      // A difference has to come back, so the same seconds are heard once more.
      const again = await listen();
      return typeof again === "string" ? { ...heard, listens: [first, again] } : again;
    };

    const started = Date.now();
    const heard: Heard[] = [];
    const noOpinion: { why: string; unreached?: unknown }[] = [];
    if (todo.length > 0) {
      await traced(`listen again to ${todo.length} quotes`, { trace, meetingKey }, async () => {
        for (let at = 0; at < todo.length; at += QUOTES_AT_ONCE) {
          if (at > 0 && pauseMs > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));
          for (const one of await Promise.all(todo.slice(at, at + QUOTES_AT_ONCE).map(hearQuote))) {
            if ("why" in one) noOpinion.push(one);
            else heard.push(one);
          }
        }
        // Nothing waits for a listener, so nobody is watching when one cannot be reached. It is said in
        // the logs, and reported once with the rest of the meeting's run.
        const unreached = noOpinion.find((one) => one.unreached !== undefined);
        if (unreached) console.warn(`${meetingKey}: ${noOpinion.length} of ${todo.length} quotes have no second hearing yet. ${unreached.why}`);
        if (unreached && reporting()) Sentry.captureException(unreached.unreached, { extra: { meetingKey, listener, quotes: todo.length, noOpinion: noOpinion.length } });
      });
    }
    const kept = heard.length > 0 ? await ctx.runMutation(internal.tabs.keepSecondHearings, { meetingKey, heard, ms: Date.now() - started }) : { kept: 0, differ: 0, marked: 0, said: null };

    // What comes next: more of this meeting, if some of it was heard and more is waiting, and then the
    // meetings after it. A meeting where nothing could be heard is not gone round again.
    const left = limit === undefined ? undefined : limit - todo.length;
    const next = quotes.length > todo.length && kept.kept > 0 ? queue : later;
    const goOn = next.length > 0 && (left === undefined || left > 0);
    if (goOn) await ctx.scheduler.runAfter(pauseMs, internal.assemblyai.listenAgainToQuotes, { meetingKeys: next, limit: left, pauseMs, listener });
    return { meeting: meetingKey, heard: kept.kept, differ: kept.differ, marked: kept.marked, noOpinion: noOpinion.length, why: noOpinion[0]?.why ?? null, said: kept.said, next: goOn ? next : [] };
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

/** One request to the gateway's transcription endpoint, asking for a timing on every word. `signal` gives up on it. */
async function hear(audio: string, format: string, model: string, signal?: AbortSignal) {
  const response = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${await getServiceToken("ai-gateway")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      input_audio: { data: audio, format },
      response_format: "verbose_json",
      timestamp_granularities: ["word"],
    }),
    signal,
  });
  const raw = await response.text();
  if (!response.ok) throw new Error(`Transcription failed (${response.status}): ${raw.slice(0, 300)}`);
  return JSON.parse(raw) as { text?: string; words?: GatewayWord[]; usage?: { seconds?: number; cost?: number } };
}
