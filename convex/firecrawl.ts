// Firecrawl reads what a clerk attaches to an agenda item (the staff report, the presentation, the
// fact sheet), so a flyer can say what the item does in plain words. What it reads becomes one of
// the sources the "invents nothing" check allows a headline's numbers to come from.
//
// It reads a document written before the vote, and nothing about the outcome: the clerk's API names
// the item's attachments, and Firecrawl turns one of them (a PDF or a Word file) into text.
//
// It needs FIRECRAWL_API_KEY. Firecrawl answers a call without a key from a laptop, and answers 429
// to the same call from Convex's addresses, which every app on Convex shares. Until 2026-12-28 this
// file said "works without a key at low volume", returned nothing whenever a step failed, and no
// flyer on the live site ever had a word of background. So now it says why it read nothing, and what
// it does read is kept: a meeting read again does not ask for the same document twice.
import { ActionCache } from "@convex-dev/action-cache";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { env, internalAction, internalQuery } from "./_generated/server";

const SCRAPE = "https://api.firecrawl.dev/v2/scrape";
const CLERK = "https://webapi.legistar.com/v1";
/** The clerk's records API refuses a client that does not say what it is. */
const WHO = { "User-Agent": "civic-meeting-reader/0.1", Accept: "application/json" };
const MOST = 6000;
/** Attachments that explain an item, as opposed to the legal text of it. */
const EXPLAINS = /presentation|summary|report|request|memo|fact sheet|overview|briefing/i;
/** A real document runs to hundreds of words. Anything shorter is an error page that answered 200. */
const SHORTEST = 400;

/**
 * What reading an item's attachment came to: the text, or why there is none. `failed` marks a step that was
 * refused or broke (and may work the next time), as against there being nothing to read.
 */
export type Read = { text: string | null; why: string; failed?: true };

/** One document as text, through Firecrawl, with the status it answered. PDFs and Word files come back as text. */
async function scrape(url: string): Promise<{ text: string | null; status: number }> {
  const response = await fetch(SCRAPE, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(env.FIRECRAWL_API_KEY ? { Authorization: `Bearer ${env.FIRECRAWL_API_KEY}` } : {}),
    },
    body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true }),
  });
  if (!response.ok) return { text: null, status: response.status };
  const body = (await response.json()) as { data?: { markdown?: string } };
  return { text: body.data?.markdown?.replace(/\n{3,}/g, "\n\n").trim() || null, status: response.status };
}

/** Which of an item's attachments to read: the first one whose name says it explains the item, or else the first. */
export function choose<T extends { name: string }>(attachments: T[]): T | undefined {
  return attachments.find((attachment) => EXPLAINS.test(attachment.name)) ?? attachments[0];
}

/** Which matter a flyer's first item is, in which clerk's records. */
export const whereToLook = internalQuery({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }) => {
    const row = await ctx.db.get("flyers", flyerId);
    const meeting = row ? await ctx.db.get("meetings", row.meetingId) : null;
    const city = meeting ? await ctx.db.get("cities", meeting.cityId) : null;
    const fileNumber = row?.items[0]?.fileNumber ?? null;
    return city?.legistar && fileNumber ? { client: city.legistar, fileNumber } : null;
  },
});

/**
 * Reads the attachment that best explains one matter. It returns when the answer will not change (the text,
 * or that the clerk lists nothing to read) and throws when a step failed in a way that may pass: the cache
 * below keeps what is returned and never what is thrown, so a refusal is asked again the next time.
 */
export const readAttachment = internalAction({
  args: { client: v.string(), fileNumber: v.string() },
  handler: async (_ctx, { client, fileNumber }): Promise<Read> => {
    const found = await fetch(`${CLERK}/${client}/matters?$filter=${encodeURIComponent(`MatterFile eq '${fileNumber}'`)}&$top=1`, { headers: WHO });
    if (!found.ok) throw new ConvexError(`the clerk's API answered ${found.status} for the matter`);
    const [matter] = (await found.json()) as { MatterId: number }[];
    if (!matter) return { text: null, why: "the clerk's API has no matter with that file number" };

    const listed = await fetch(`${CLERK}/${client}/matters/${matter.MatterId}/attachments`, { headers: WHO });
    if (!listed.ok) throw new ConvexError(`the clerk's API answered ${listed.status} for the attachments`);
    const attachments = ((await listed.json()) as { MatterAttachmentName: string | null; MatterAttachmentHyperlink: string | null }[]).flatMap((one) =>
      one.MatterAttachmentHyperlink ? [{ name: (one.MatterAttachmentName ?? "").replace(/_/g, " ").trim() || "attachment", url: one.MatterAttachmentHyperlink }] : [],
    );
    const chosen = choose(attachments);
    if (!chosen) return { text: null, why: "the clerk lists no attachment for the item" };

    const document = await scrape(chosen.url);
    if (!document.text) throw new ConvexError(`Firecrawl answered ${document.status} for the attachment`);
    if (document.text.length < SHORTEST) throw new ConvexError(`the attachment came back as ${document.text.length} characters, too few to be the document`);
    return { text: `From the attachment “${chosen.name}”:\n${document.text}`.slice(0, MOST), why: "read" };
  },
});

/** What was read of each matter, kept with no end date: a document attached before a vote does not change after it. */
const kept = new ActionCache(components.actionCache, { action: internal.firecrawl.readAttachment, name: "attachment-1" });

/**
 * The background for one flyer: the attachment that best explains its item, from the cache or read now.
 * Background is a help and not a requirement, so nothing here stops a flyer. But it always says what came
 * of it, because a help that silently never arrives is a fault.
 */
export const readItem = internalAction({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }): Promise<Read> => {
    const where: { client: string; fileNumber: string } | null = await ctx.runQuery(internal.firecrawl.whereToLook, { flyerId });
    if (!where) return { text: null, why: "the item has no file number, or its city has no clerk's API" };
    try {
      return await kept.fetch(ctx, where);
    } catch (error) {
      // A step said why in a ConvexError; anything else (the network, a page that is not JSON) is told as it came.
      const why = error instanceof ConvexError ? String(error.data) : error instanceof Error ? error.message : String(error);
      return { text: null, why: why.slice(0, 200), failed: true };
    }
  },
});
