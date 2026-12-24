// Developer probes, run by hand with `npx convex run probe:<name>`.
// They check that the Convex AI Gateway answers from this deployment: a language model,
// text-to-speech and transcription. Internal on purpose: nothing here is callable from a browser.
import { v } from "convex/values";
import {
  generateSpeech,
  transcribe,
  generateText,
} from "ai";
import { convexGateway } from "@convex-dev/ai-sdk-provider";
import { getServiceToken } from "convex/server";
import { internalAction } from "./_generated/server";

/** One short completion. Returns the text, the token counts and how long it took. */
export const llm = internalAction({
  args: { model: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    const model = args.model ?? "anthropic/claude-haiku-4.5";
    const started = Date.now();
    const result = await generateText({
      model: convexGateway(model),
      prompt: "Reply with the single word: ready",
      maxOutputTokens: 20,
    });
    return {
      model,
      text: result.text,
      inputTokens: result.usage.inputTokens ?? null,
      outputTokens: result.usage.outputTokens ?? null,
      ms: Date.now() - started,
    };
  },
});

/** Speaks one sentence, stores the audio and returns where it went. */
export const speak = internalAction({
  args: { text: v.string(), model: v.optional(v.string()), voice: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const model = args.model ?? "hexgrad/kokoro-82m";
    const started = Date.now();
    const { audio } = await generateSpeech({
      model: convexGateway.speechModel(model),
      text: args.text,
      voice: args.voice ?? "af_heart",
    });
    // Copy into a plain ArrayBuffer-backed array: Blob does not accept a view over a shared buffer.
    const bytes = new Uint8Array(audio.uint8Array);
    const storageId = await ctx.storage.store(new Blob([bytes], { type: audio.mediaType }));
    return {
      model,
      storageId,
      bytes: audio.uint8Array.byteLength,
      mediaType: audio.mediaType,
      url: await ctx.storage.getUrl(storageId),
      ms: Date.now() - started,
    };
  },
});

/** Transcribes a stored audio file and returns the text, any timed segments and the reported cost. */
export const hear = internalAction({
  args: { storageId: v.id("_storage"), model: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const model = args.model ?? "openai/whisper-large-v3-turbo";
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new Error("No such stored file");
    const started = Date.now();
    const result = await transcribe({
      model: convexGateway.transcriptionModel(model),
      audio: await blob.arrayBuffer(),
    });
    const meta = result.providerMetadata as { convexGateway?: { cost?: number } } | undefined;
    return {
      model,
      text: result.text,
      segments: result.segments.slice(0, 12),
      segmentCount: result.segments.length,
      durationInSeconds: result.durationInSeconds ?? null,
      language: result.language ?? null,
      cost: meta?.convexGateway?.cost ?? null,
      ms: Date.now() - started,
    };
  },
});

/**
 * Transcribes a stored file with a raw request to the gateway, so every field the provider returns
 * can be seen (word timings, speaker labels). `extra` is merged into the request body as JSON.
 */
export const hearRaw = internalAction({
  args: { storageId: v.id("_storage"), model: v.string(), format: v.string(), extra: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new Error("No such stored file");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const started = Date.now();
    const response = await fetch("https://ai-gateway.convex.dev/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await getServiceToken("ai-gateway")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...(args.extra ? JSON.parse(args.extra) : {}),
        model: args.model,
        input_audio: { data: btoa(binary), format: args.format },
      }),
    });
    const text = await response.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return { status: response.status, raw: text.slice(0, 600), ms: Date.now() - started };
    }
    return {
      status: response.status,
      ms: Date.now() - started,
      keys: Object.keys(body),
      text: typeof body.text === "string" ? body.text.slice(0, 300) : null,
      words: Array.isArray(body.words) ? (body.words as unknown[]).slice(0, 12) : null,
      wordCount: Array.isArray(body.words) ? (body.words as unknown[]).length : 0,
      segments: Array.isArray(body.segments) ? (body.segments as unknown[]).slice(0, 4) : null,
      utterances: Array.isArray(body.utterances) ? (body.utterances as unknown[]).slice(0, 3) : null,
      usage: body.usage ?? null,
      error: body.error ?? null,
    };
  },
});
