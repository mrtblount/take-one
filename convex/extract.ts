"use node";
// The model steps. A model is only ever asked to propose: to write a headline, to pick out a passage.
// What it returns goes to a mutation that checks it with plain code (checks.ts) before anything is
// kept: a quote must be in the recording word for word, inside a turn that code gave to that member,
// and a headline may not contain a number nobody said or a word about how anyone voted. A model is
// never asked how a member voted. Votes come from the roll call.
//
// Models are reached through the Convex AI Gateway, so there are no provider keys. Each call is a
// span in the meeting's Sentry trace.
import { convexGateway } from "@convex-dev/ai-sdk-provider";
import { generateText, jsonSchema, Output } from "ai";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import type { Brief } from "./billposter";
import { reporting, Sentry, traced } from "./sentry";

/** The model that writes: a fair headline, and the passage that states a member's position. */
export const WRITER = "anthropic/claude-sonnet-5.6";

const RULES = `You help turn one city council vote into a flyer a resident can read in ten seconds.
You are given the agenda's own text for the item and what members said about it before they voted.
Write only what those sources support. Use American spelling.

headline: at most 8 words, in the plain words a neighbour would use. No legal terms, no file numbers,
no full stop, sentence case. It names what the item is about. It does not say who voted how or
whether it passed, and it takes no side.

gist: one sentence of at most 28 words saying what the item does. Use a number only if it appears in
the sources, written the same way.

stage: if the sources make clear this is not the final vote (a first reading, publication, an
amendment), say so in at most 6 words. Otherwise null.

quotes: for each member listed under "Members to quote", choose the one passage of one or two
consecutive sentences, about 10 to 40 words, in which they most clearly state their position on this
item or their reason for it. Prefer the sentence a neighbour would repeat. Copy it exactly as written,
character for character, with nothing left out and nothing added. Never join sentences that are not
next to each other. If a member only handles procedure, thanks people, or states no position, give
null for them.`;

const ANSWER = jsonSchema<{
  headline: string;
  gist: string;
  stage: string | null;
  quotes: { member: string; quote: string | null }[];
}>({
  type: "object",
  properties: {
    headline: { type: "string" },
    gist: { type: "string" },
    stage: { type: ["string", "null"] },
    quotes: {
      type: "array",
      items: {
        type: "object",
        properties: { member: { type: "string" }, quote: { type: ["string", "null"] } },
        required: ["member", "quote"],
        additionalProperties: false,
      },
    },
  },
  required: ["headline", "gist", "stage", "quotes"],
  additionalProperties: false,
});

/** Writes one flyer's headline and picks its quotes. Tries the headline once more if code refuses it. */
export const write = internalAction({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }): Promise<{ kept: number; refused: string | null; tries: number }> => {
    const brief: Brief | null = await ctx.runQuery(internal.billposter.brief, { flyerId });
    // Items passed together keep a headline written by code: there is nothing to summarise and no debate.
    if (!brief || brief.kind === "together") return { kept: 0, refused: null, tries: 0 };
    const read: { text: string | null; why: string; failed?: true } =
      brief.background && brief.background.length >= 400
        ? { text: brief.background, why: "kept" }
        : await ctx.runAction(internal.firecrawl.readItem, { flyerId });
    const background = read.text;
    // The flyer is written all the same, from the agenda and the debate. A refusal is said aloud, so that
    // a whole site of flyers without their documents cannot go unnoticed again.
    if (read.failed) {
      console.warn(`${brief.meetingKey}: a flyer is written without its item's document: ${read.why}`);
      if (reporting()) {
        Sentry.captureMessage(`A flyer was written without its item's document: ${read.why.replace(/\d+ characters/, "N characters")}`, "warning");
        await Sentry.flush(2000);
      }
    }

    const members = [...new Set(brief.turns.map((turn) => turn.member))];
    const material = [
      `Council: ${brief.council}, meeting of ${brief.date}.`,
      `What the vote was on, in the chair's words: "${brief.motionText}"`,
      `Kind of vote: ${brief.motion}.`,
      `Agenda text:\n${brief.items.map((item) => `- ${item.fileNumber ?? "(no number)"}: ${item.title}`).join("\n")}`,
      background ? `From the item's own page:\n${background}` : "",
      brief.turns.length > 0
        ? `What members said before the vote, in order:\n${brief.turns.map((turn) => `[${turn.member}] ${turn.lastName}: ${turn.text}`).join("\n\n")}`
        : "Nobody spoke on this item before the vote.",
      `Members to quote: ${members.join(", ") || "none"}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    let refused: string | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const prompt = refused ? `${material}\n\nYour last headline or gist was refused by a check: ${refused} Write them again.` : material;
      const { output } = await traced(`write flyer (try ${attempt})`, { trace: brief.trace, meetingKey: brief.meetingKey }, () =>
        generateText({
          model: convexGateway(WRITER),
          system: RULES,
          prompt,
          output: Output.object({ schema: ANSWER }),
          maxOutputTokens: 3000,
          temperature: 0,
        }),
      );
      const saved: { kept: number; refused: string | null } = await ctx.runMutation(internal.billposter.saveWords, {
        flyerId,
        headline: output.headline,
        gist: output.gist,
        stage: output.stage,
        quotes: output.quotes.flatMap(({ member, quote }) => (quote ? [{ member, quote }] : [])),
        background: background ?? undefined,
      });
      if (!saved.refused) return { ...saved, tries: attempt };
      refused = saved.refused;
    }
    // Refused twice: the flyer keeps the clerk's own title as its headline, which invents nothing.
    return { kept: 0, refused, tries: 2 };
  },
});

/** Asks the writer for one word, to confirm the gateway serves it. */
export const ping = internalAction({
  args: {},
  handler: async () => {
    const started = Date.now();
    const { text } = await generateText({ model: convexGateway(WRITER), prompt: "Reply with the single word: ready", maxOutputTokens: 20 });
    return { model: WRITER, said: text.trim(), ms: Date.now() - started };
  },
});
