// Setting up what is known before a meeting is read: the council, its members, the meeting and its
// public agenda. Internal: run by the scripts that bring a meeting in, never by a visitor.
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./functions";
import { score, vote } from "./views";

const orNull = v.union(v.string(), v.null());

/** Adds a council and its seated members, or brings an existing one up to date. */
export const saveCity = internalMutation({
  args: {
    slug: v.string(),
    name: v.string(),
    state: v.string(),
    body: v.string(),
    seats: v.number(),
    legistar: orNull,
    members: v.array(v.object({ id: v.string(), name: v.string(), lastName: v.string() })),
  },
  handler: async (ctx, { members, ...city }) => {
    const existing = await ctx.db
      .query("cities")
      .withIndex("by_slug", (q) => q.eq("slug", city.slug))
      .unique();
    const cityId = existing?._id ?? (await ctx.db.insert("cities", city));
    if (existing) await ctx.db.patch("cities", cityId, city);
    for (const member of members) {
      const seated = await ctx.db
        .query("members")
        .withIndex("by_city", (q) => q.eq("cityId", cityId).eq("slug", member.id))
        .unique();
      const fields = { cityId, slug: member.id, name: member.name, lastName: member.lastName };
      if (seated) await ctx.db.patch("members", seated._id, fields);
      else await ctx.db.insert("members", fields);
    }
    return cityId;
  },
});

/** Adds a meeting with its public agenda. A meeting that already exists keeps its status and its flyers. */
export const saveMeeting = internalMutation({
  args: {
    city: v.string(),
    key: v.string(),
    date: v.string(),
    title: v.string(),
    sourceUrl: v.string(),
    playerUrl: v.string(),
    durationMs: v.number(),
    agenda: v.array(
      v.object({
        id: v.string(),
        order: v.number(),
        agendaNumber: orNull,
        fileNumber: orNull,
        title: v.string(),
        matterType: orNull,
      }),
    ),
  },
  handler: async (ctx, { city: slug, agenda, ...meeting }) => {
    const city = await ctx.db
      .query("cities")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();
    if (!city) throw new Error(`No council called ${slug}. Save the city first.`);
    const existing = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", meeting.key))
      .unique();
    const meetingId =
      existing?._id ??
      (await ctx.db.insert("meetings", { ...meeting, cityId: city._id, status: "waiting", flyers: 0, tabs: 0 }));
    if (existing) await ctx.db.patch("meetings", meetingId, meeting);
    // The agenda is replaced whole: it is small, and a clerk can revise it before the meeting.
    const old = await ctx.db
      .query("agendaLines")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meetingId))
      .take(500);
    for (const line of old) await ctx.db.delete("agendaLines", line._id);
    for (const { id, ...line } of agenda) await ctx.db.insert("agendaLines", { meetingId, lineId: id, ...line });
    return meetingId;
  },
});

/** Stores the clerk's own record of the votes, for cities that publish one. The recording is read without it. */
export const saveClerkRows = internalMutation({
  args: {
    key: v.string(),
    rows: v.array(
      v.object({
        rowId: v.string(),
        fileNumber: orNull,
        sequence: v.number(),
        action: v.string(),
        passed: v.union(v.boolean(), v.null()),
        votes: v.array(v.object({ member: v.string(), vote })),
      }),
    ),
  },
  handler: async (ctx, { key, rows }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!meeting) throw new Error(`No meeting ${key}.`);
    const old = await ctx.db
      .query("clerkRows")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(500);
    for (const row of old) await ctx.db.delete("clerkRows", row._id);
    for (const row of rows) await ctx.db.insert("clerkRows", { meetingId: meeting._id, ...row });
    return rows.length;
  },
});

/** One meeting by its key, with where it is in its life. */
export const byKey = internalQuery({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    return await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
  },
});

/** Publishes how the reader did against the clerks' records. `name` says which set of meetings it is. */
export const saveScore = internalMutation({
  args: { name: v.string(), score },
  handler: async (ctx, { name, score: { note, rows } }) => {
    const before = await ctx.db
      .query("scorecards")
      .withIndex("by_name", (q) => q.eq("name", name))
      .unique();
    if (before) await ctx.db.patch("scorecards", before._id, { note, rows });
    else await ctx.db.insert("scorecards", { name, note, rows });
    return null;
  },
});
