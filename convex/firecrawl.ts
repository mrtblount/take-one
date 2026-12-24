// Firecrawl reads the page a clerk publishes for an agenda item (the bill's own summary, its staff
// report), so a flyer can say what the item does in plain words. What it reads becomes one of the
// sources the "invents nothing" check allows a headline's numbers to come from.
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

/** Reads one item's own page as text. Returns null when there is no page or it cannot be read. */
export const readItem = internalAction({
  args: { flyerId: v.id("flyers") },
  handler: async (ctx, { flyerId }): Promise<string | null> => {
    const where: { client: string; fileNumber: string } | null = await ctx.runQuery(internal.firecrawl.whereToLook, { flyerId });
    if (!where) return null;
    try {
      const found = await fetch(
        `${CLERK}/${where.client}/matters?$filter=${encodeURIComponent(`MatterFile eq '${where.fileNumber}'`)}&$top=1`,
        { headers: { "User-Agent": WHO, Accept: "application/json" } },
      );
      const [matter] = (await found.json()) as { MatterId: number; MatterGuid: string }[];
      if (!matter) return null;
      const page = `https://${where.client}.legistar.com/LegislationDetail.aspx?ID=${matter.MatterId}&GUID=${matter.MatterGuid}`;
      const response = await fetch(SCRAPE, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(env.FIRECRAWL_API_KEY ? { Authorization: `Bearer ${env.FIRECRAWL_API_KEY}` } : {}),
        },
        body: JSON.stringify({ url: page, formats: ["markdown"], onlyMainContent: true }),
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { data?: { markdown?: string } };
      return body.data?.markdown?.replace(/\n{3,}/g, "\n\n").slice(0, MOST) ?? null;
    } catch {
      // Background is a help, not a requirement: the flyer is still written from the agenda and the debate.
      return null;
    }
  },
});
