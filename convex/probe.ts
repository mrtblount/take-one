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
