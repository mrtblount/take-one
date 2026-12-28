// Firecrawl reads what a clerk attaches to an agenda item (the staff presentation, the bill request,
// the fact sheet), so a flyer can say what the item does in plain words. What it reads becomes one of
// the sources the "invents nothing" check allows a headline's numbers to come from.
//
// It reads the documents written before the vote, and nothing about the outcome: the item page's
// status and history are thrown away, and only one attachment's text is kept.
//
// Works without a key at low volume; with FIRECRAWL_API_KEY set it uses the account's own limits.
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction, internalQuery } from "./_generated/server";

const SCRAPE = "https://api.firecrawl.dev/v2/scrape";
const CLERK = "https://webapi.legistar.com/v1";
/** The clerk's records API refuses a client that does not say what it is. */
const WHO = "civic-meeting-reader/0.1";
const MOST = 6000;
/** Attachments that explain an item, as opposed to the legal text of it. */
const EXPLAINS = /presentation|summary|staff report|request|memo|fact sheet|overview|briefing/i;

/** What reading an item's attachment came to: the text, or why there is none. */
export type Read = { text: string | null; why: string };

/** One page or document as text, through Firecrawl, with the status it answered. PDFs come back as text too. */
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

/** Where an item's page is: the clerk's records API gives each matter a public address. */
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
 * Reads the attachment that best explains an item. When there is nothing to read, or a step fails, it says
 * which: background is a help and not a requirement, but a help that silently never arrives is a fault.
 */
export const readItem = internalAction({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }): Promise<Read> => {
    const where: { client: string; fileNumber: string } | null = await ctx.runQuery(internal.firecrawl.whereToLook, { flyerId });
    if (!where) return { text: null, why: "the item has no file number, or its city has no clerk's API" };
    try {
      const found = await fetch(
        `${CLERK}/${where.client}/matters?$filter=${encodeURIComponent(`MatterFile eq '${where.fileNumber}'`)}&$top=1`,
        { headers: { "User-Agent": WHO, Accept: "application/json" } },
      );
      if (!found.ok) return { text: null, why: `the clerk's API answered ${found.status}` };
      const [matter] = (await found.json()) as { MatterId: number }[];
      if (!matter) return { text: null, why: "the clerk's API has no matter with that file number" };
      // The clerk's site forwards this address to the item's public page, which lists its attachments.
      const page = await scrape(`https://${where.client}.legistar.com/gateway.aspx?m=l&id=/matter.aspx?key=${matter.MatterId}`);
      if (!page.text) return { text: null, why: `Firecrawl answered ${page.status} for the item's page` };
      const attachments = [...page.text.matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+View\.ashx\?M=F[^)\s]*)\)/g)].map(([, name, url]) => ({
        name: name.replace(/\\/g, "").replace(/_/g, " "),
        url,
      }));
      const chosen = attachments.find((attachment) => EXPLAINS.test(attachment.name)) ?? attachments[0];
      if (!chosen) return { text: null, why: "the item's page lists no attachment" };
      const document = await scrape(chosen.url);
      if (!document.text) return { text: null, why: `Firecrawl answered ${document.status} for the attachment` };
      // A real document runs to hundreds of words. Anything shorter is an error page, not background.
      if (document.text.length < 400) return { text: null, why: "the attachment came back as fewer than 400 characters" };
      return { text: `From the attachment “${chosen.name}”:\n${document.text}`.slice(0, MOST), why: "read" };
    } catch (error) {
      return { text: null, why: `a step threw: ${String(error).slice(0, 160)}` };
    }
  },
});
