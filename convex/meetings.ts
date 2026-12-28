// Setting up what is known before a meeting is read: the council, its members, the meeting and its
// public agenda. Internal: run by the scripts that bring a meeting in, never by a visitor.
import { v } from "convex/values";
import { clerkAgrees, clerkSaysOtherwise, motionBehind } from "./checks";
import { flyer as flyerRules } from "./flyers";
import { internalMutation, internalQuery } from "./functions";
import { matchClerkRows, type Reading } from "./reader";
import { everyMember, seatedAt } from "./seated";
import { score, vote } from "./views";

const orNull = v.union(v.string(), v.null());

/**
 * Adds a council and its members, or brings an existing one up to date. The members are everyone who
 * sat on it, each with the first and last day seated where the list gives them; a day the list no
 * longer gives is taken off the stored member.
 */
export const saveCity = internalMutation({
  args: {
    slug: v.string(),
    name: v.string(),
    state: v.string(),
    body: v.string(),
    seats: v.number(),
    legistar: orNull,
    members: v.array(v.object({ id: v.string(), name: v.string(), lastName: v.string(), from: v.optional(v.string()), until: v.optional(v.string()) })),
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
      const fields = { cityId, slug: member.id, name: member.name, lastName: member.lastName, from: member.from, until: member.until };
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

/**
 * Compares each tab with the clerk's own record, once that record has been brought in. The recording
 * was read without it. A difference is kept on the tab, so the page can show both.
 */
export const compareWithClerk = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    const stored = meeting
      ? await ctx.db
          .query("readings")
          .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
          .unique()
      : null;
    if (!meeting || !stored) return { compared: 0, differ: 0, takenDown: 0 };
    const reading = JSON.parse(stored.json) as Reading;
    const rows = await ctx.db
      .query("clerkRows")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(500);
    // Looked up by id, to find whose tab each stored tab is.
    const members = await everyMember(ctx.db, meeting.cityId);
    // The same pairing rule the evaluation uses (reader/match.ts), over the same decisions in the same order.
    const pairing = matchClerkRows(
      rows.map((row) => ({
        rowId: row.rowId,
        fileNumber: row.fileNumber,
        sequence: row.sequence,
        passed: row.passed,
        votes: row.votes.map(({ member, vote }) => ({ memberId: member, vote })),
        // The clerk's action decides which rows a vote that puts an item off may be paired with.
        action: row.action,
      })),
      reading.decisions.map((decision) => ({
        atMs: reading.rollCalls[decision.rollCall].span.startMs,
        kind: decision.kind,
        motion: decision.motion,
        ...(decision.putOff ? { putOff: decision.putOff } : {}),
        ...(decision.turnedDown ? { turnedDown: decision.turnedDown } : {}),
        fileNumbers: decision.items.flatMap((item) => (item.fileNumber ? [item.fileNumber] : [])),
        lineIds: decision.items.map((item) => item.lineId),
        result: decision.result,
        votes: decision.votes.map(({ memberId, vote }) => ({ memberId, vote })),
      })),
    );
    const flyers = await ctx.db
      .query("flyers")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(120);
    let compared = 0;
    let differ = 0;
    let takenDown = 0;
    for (const flyer of flyers) {
      // Items passed together have a row each in the clerk's record, all paired with the one decision.
      const paired = rows.filter((_, position) => pairing.rows[position] === flyer.decision);
      // A flyer that says its item was continued or rejected is paired only with a row that says so.
      // When the record has no such row and has another for that file, paired with nothing, the two
      // disagree about what became of the item, and that row is the one to hold against the flyer.
      const files = new Set(flyer.items.flatMap((item) => (item.fileNumber ? [item.fileNumber] : [])));
      const theirRows =
        paired.length > 0 || motionBehind(flyer.outcome.word) === null
          ? paired
          : rows.filter((row, position) => pairing.rows[position] === null && row.fileNumber !== null && files.has(row.fileNumber));
      if (theirRows.length === 0) continue;
      // What was decided. A flyer that says an item passed when the clerk's record says it was not
      // adopted (or the other way round) comes down: code cannot tell which of them is right.
      const otherwise = clerkSaysOtherwise(flyer.outcome.passed, theirRows, flyer.outcome.word);
      if (otherwise.length > 0 && (flyer.state.kind === "posted" || flyer.state.kind === "flagged")) {
        await flyerRules.send(ctx, flyer._id, { type: "CONTRADICTED", reason: otherwise.join(" ") });
        takenDown++;
        continue;
      }
      const tabs = await ctx.db
        .query("tabs")
        .withIndex("by_flyer", (q) => q.eq("flyerId", flyer._id))
        .take(100);
      for (const tab of tabs) {
        const slug = members.find((member) => member._id === tab.memberId)?.slug;
        const theirs = theirRows.flatMap((row) => row.votes.filter((entry) => entry.member === slug).map((entry) => entry.vote));
        if (theirs.length === 0) continue;
        // Where any of the clerk's rows differs from the tab, that one is kept, so the difference shows.
        const clerkVote = theirs.find((theirVote) => clerkAgrees(tab.vote, theirVote) === false) ?? theirs[0];
        await ctx.db.patch("tabs", tab._id, { clerkVote });
        compared++;
        if (clerkAgrees(tab.vote, clerkVote) === false) differ++;
      }
    }
    if (takenDown > 0) {
      // The street counts what is on the pole now.
      const up = await ctx.db
        .query("flyers")
        .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
        .take(120);
      const standing = up.filter((flyer) => flyer.state.kind === "posted" || flyer.state.kind === "flagged");
      const lead = standing.find((flyer) => flyer.kind === "decision");
      await ctx.db.patch("meetings", meeting._id, {
        flyers: standing.length,
        // Every flyer has one tab for each member seated on the meeting's day.
        tabs: standing.length * (await seatedAt(ctx.db, meeting)).length,
        lead: lead ? { headline: lead.headline, outcomeWord: lead.outcome.word, ayes: lead.outcome.ayes, noes: lead.outcome.noes } : undefined,
      });
    }
    return { compared, differ, takenDown };
  },
});
