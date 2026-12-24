// The model steps. A model is only ever asked to propose: to pick out a passage, to parse a roll call,
// to write a headline. Whatever it returns is checked by plain code in checks.ts before it is used,
// and it is never asked how anyone voted without pointing at the words that say so.
//
// Models are reached through the Convex AI Gateway, so there are no provider keys.
import { convexGateway } from "@convex-dev/ai-sdk-provider";
import { generateText, jsonSchema, Output } from "ai";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";

/** The models this app calls. Named here once so the build log can list them truthfully. */
export const MODELS = {
  // Quick structured reading: parsing a roll call, splitting turns.
  fast: "anthropic/claude-haiku-5.5",
  // Judgement that needs care: choosing the passage that states a member's position, writing a headline.
  careful: "anthropic/claude-sonnet-5.6",
} as const;

/**
 * One structured question to a model. `schema` is a JSON Schema (as a string) that the answer must fit.
 * Returns the parsed answer with what it cost in tokens and time.
 */
export const ask = internalAction({
  args: {
    system: v.string(),
    prompt: v.string(),
    schema: v.string(),
    model: v.optional(v.string()),
    maxOutputTokens: v.optional(v.number()),
  },
  handler: async (_ctx, args) => {
    const model = args.model ?? MODELS.fast;
    const started = Date.now();
    const result = await generateText({
      model: convexGateway(model),
      system: args.system,
      prompt: args.prompt,
      output: Output.object({ schema: jsonSchema(JSON.parse(args.schema)) }),
      maxOutputTokens: args.maxOutputTokens ?? 4000,
      temperature: 0,
    });
    return {
      answer: result.output as unknown,
      model,
      inputTokens: result.usage.inputTokens ?? null,
      outputTokens: result.usage.outputTokens ?? null,
      ms: Date.now() - started,
    };
  },
});
