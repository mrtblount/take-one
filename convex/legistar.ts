// The clerk's public record, where a city publishes one through the Legistar Web API
// (https://webapi.legistar.com/Help). Read-only, no key. The app says what it is in its User-Agent.
//
// Two uses. Every night it looks at each council's calendar and lists new meetings as waiting for a
// recording. And for a meeting being brought in, it reads the public agenda: titles and file numbers,
// nothing about votes. (The votes a clerk records are the answer key. They are loaded separately,
// after the recording has been read without them.)
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";

const API = "https://webapi.legistar.com/v1";
const WHO = { "User-Agent": "civic-meeting-reader/0.1", Accept: "application/json" };
const DAY = 24 * 60 * 60 * 1000;

type ClerkEvent = {
  EventId: number;
  EventDate: string;
  EventBodyName: string;
  EventInSiteURL: string | null;
  EventMedia: string | null;
};

/** Councils whose clerk publishes a record. */
export const councils = internalQuery({
  args: {},
  handler: async (ctx) => {
    const cities = await ctx.db.query("cities").take(100);
    return cities.flatMap((city) => (city.legistar ? [{ slug: city.slug, client: city.legistar, body: city.body }] : []));
  },
});

/** The nightly look: new full-council meetings from the last three weeks are listed as waiting for a recording. */
export const lookForMeetings = internalAction({
  args: {},
  handler: async (ctx): Promise<number> => {
    const cities: { slug: string; client: string; body: string }[] = await ctx.runQuery(internal.legistar.councils, {});
    const since = new Date(Date.now() - 21 * DAY).toISOString().slice(0, 10);
    let found = 0;
    let failed = false;
    for (const city of cities) {
      try {
        const filter = encodeURIComponent(`EventDate ge datetime'${since}'`);
        const response = await fetch(`${API}/${city.client}/events?$filter=${filter}&$orderby=EventDate desc&$top=100`, { headers: WHO });
        const events = (await response.json()) as ClerkEvent[];
        const meetings = events
          // The full council, not its committees.
          .filter((event) => event.EventBodyName.includes(city.body) && !/committee/i.test(event.EventBodyName))
          .map((event) => ({
            key: `${city.client}-${event.EventId}`,
            date: event.EventDate.slice(0, 10),
            title: event.EventBodyName.replace(/^\*\s*/, ""),
            sourceUrl: event.EventInSiteURL ?? `https://${city.client}.legistar.com/Calendar.aspx`,
            // A link for a person to open. The app does not fetch from the video host, whose robots.txt asks robots to stay out.
            playerUrl: event.EventMedia ? `https://${city.client}.granicus.com/player/clip/${event.EventMedia}` : "",
          }));
        found += await ctx.runMutation(internal.legistar.note, { city: city.slug, meetings });
      } catch {
        failed = true;
      }
    }
    await ctx.scheduler.runAfter(0, internal.corrections.checkIn, { status: failed ? "error" : "ok", found });
    return found;
  },
});

/** Lists meetings the app has not seen before as waiting. Returns how many were new. */
export const note = internalMutation({
  args: {
    city: v.string(),
    meetings: v.array(v.object({ key: v.string(), date: v.string(), title: v.string(), sourceUrl: v.string(), playerUrl: v.string() })),
  },
  handler: async (ctx, { city: slug, meetings }) => {
    const city = await ctx.db
      .query("cities")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();
    if (!city) return 0;
    let added = 0;
    for (const meeting of meetings) {
      const known = await ctx.db
        .query("meetings")
        .withIndex("by_key", (q) => q.eq("key", meeting.key))
        .unique();
      if (known) continue;
      await ctx.db.insert("meetings", { ...meeting, cityId: city._id, durationMs: 0, status: "waiting", flyers: 0, tabs: 0 });
      added++;
    }
    return added;
  },
});
