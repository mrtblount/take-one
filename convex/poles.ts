// What the pages read: the street, one meeting on its city's pole, one tab. Each returns exactly the shape in views.ts.
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { clerkAgrees } from "./checks";
import { machines } from "./machines";
import { torn } from "./counts";
import { totalOf } from "./totals";
import { foundFlyer, poleSummary, poleView, rulebook, score, tabPage, waitingMeeting, type FlyerView, type Stage, type TabView } from "./views";

/** Every meeting that is up, newest first. A city has one pole: the pages group these by city. */
export const street = query({
  args: {},
  returns: v.array(poleSummary),
  handler: async (ctx) => {
    const posted = await ctx.db
      .query("meetings")
      .withIndex("by_status_date", (q) => q.eq("status", "posted"))
      .order("desc")
      .take(24);
    // A meeting being put up right now is on the street too, after the finished ones.
    const making = (
      await Promise.all(
        (["listening", "reading", "writing", "cutting"] as const).map((status) =>
          ctx.db
            .query("meetings")
            .withIndex("by_status_date", (q) => q.eq("status", status))
            .order("desc")
            .take(3),
        ),
      )
    ).flat();
    return await Promise.all(
      [...posted, ...making].map(async (meeting) => {
        const city = await ctx.db.get("cities", meeting.cityId);
        return {
          key: meeting.key,
          city: { slug: city?.slug ?? "", name: city?.name ?? "", state: city?.state ?? "" },
          date: meeting.date,
          title: meeting.title,
          durationMs: meeting.durationMs,
          stage: stageOf(meeting),
          flyers: meeting.flyers,
          tabs: meeting.tabs,
          torn: await torn.count(ctx, { namespace: meeting._id }),
          lead: meeting.lead ?? null,
        };
      }),
    );
  },
});

/** One meeting as it hangs on its city's pole: every flyer that passed its checks, with its tabs. */
export const pole = query({
  args: { key: v.string() },
  returns: v.union(poleView, v.null()),
  handler: async (ctx, { key }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    // A meeting nobody has brought a recording for is not on the pole. One that is being read is, and its
    // flyers appear as they are stapled.
    if (!meeting || meeting.status === "waiting" || meeting.status === "failed") return null;
    const city = await ctx.db.get("cities", meeting.cityId);
    if (!city) return null;
    const members = await ctx.db
      .query("members")
      .withIndex("by_city", (q) => q.eq("cityId", city._id))
      .take(60);
    const flyers = await ctx.db
      .query("flyers")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(120);
    const up = flyers.filter((flyer) => flyer.state.kind === "posted" || flyer.state.kind === "flagged");
    const views = await Promise.all(up.map((flyer) => flyerView(ctx, flyer, meeting, members)));
    return {
      city: cityView(city),
      meeting: meetingView(meeting),
      members: members.map((member) => ({ id: member.slug, name: member.name, lastName: member.lastName })),
      flyers: views,
      // Kept off the pole, or taken down from it, each with the reasons.
      held: flyers.flatMap((flyer) => {
        const reasons = flyer.state.kind === "held" ? flyer.state.reasons : flyer.state.kind === "withdrawn" ? [flyer.state.reason] : null;
        return reasons ? [{ id: flyer._id, fileNumber: flyer.items[0]?.fileNumber ?? null, title: flyer.headline, reasons }] : [];
      }),
      takeFirst: tabToTakeFirst(views),
      stage: stageOf(meeting),
      made: await howItWasMade(ctx, meeting),
    };
  },
});

/** The steps of the latest run that put this meeting up, oldest first, with how long each took. */
async function howItWasMade(ctx: QueryCtx, meeting: Doc<"meetings">) {
  const latest = await ctx.db
    .query("runs")
    .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
    .order("desc")
    .take(12);
  const start = latest.findIndex((run) => run.step === "listening");
  return latest
    .slice(0, start + 1)
    .reverse()
    .flatMap((run) => (run.step === "posted" ? [] : [{ step: run.step, ms: run.ms ?? null, detail: run.detail ?? null }]));
}

/** A meeting's stage as the pages know it. Only called for meetings that are up or going up. */
const stageOf = (meeting: Doc<"meetings">): Stage =>
  meeting.status === "waiting" || meeting.status === "failed" ? "listening" : meeting.status;

/** Searches the words on every flyer that is up: its headline, what it does, and the agenda's own titles. */
export const search = query({
  args: { text: v.string() },
  returns: v.array(foundFlyer),
  handler: async (ctx, { text }) => {
    const wanted = text.trim().slice(0, 80);
    if (wanted.length < 2) return [];
    const flyers = await ctx.db
      .query("flyers")
      .withSearchIndex("words", (q) => q.search("searchText", wanted))
      .take(24);
    const up = flyers.filter((flyer) => flyer.state.kind === "posted" || flyer.state.kind === "flagged").slice(0, 10);
    return await Promise.all(
      up.map(async (flyer) => {
        const meeting = await ctx.db.get("meetings", flyer.meetingId);
        const city = meeting ? await ctx.db.get("cities", meeting.cityId) : null;
        return {
          id: flyer._id,
          key: meeting?.key ?? "",
          city: city?.name ?? "",
          date: meeting?.date ?? "",
          headline: flyer.headline,
          outcomeWord: flyer.outcome.word,
          ayes: flyer.outcome.ayes,
          noes: flyer.outcome.noes,
        };
      }),
    );
  },
});

/**
 * The tab to point a newcomer at. Flyers are already in order of how divided the vote was, so this
 * is the first flyer where somebody's own words can be heard: a member on the losing side if one
 * spoke, and of those the one with the most to say.
 */
function tabToTakeFirst(flyers: FlyerView[]): string | null {
  for (const flyer of flyers) {
    const spoken = flyer.tabs.filter((tab) => tab.remark !== null && tab.clipUrl !== null);
    if (spoken.length === 0) continue;
    const losingSide = flyer.outcome.passed ? "no" : "aye";
    const length = (tab: TabView) => (tab.remark ? tab.remark.endMs - tab.remark.startMs : 0);
    const [best] = spoken.sort((a, b) => Number(b.vote === losingSide) - Number(a.vote === losingSide) || length(b) - length(a));
    return best.id;
  }
  return null;
}

/** One tab on its own page, with the flyer and the meeting it came from. */
export const tab = query({
  args: { id: v.string() },
  returns: v.union(tabPage, v.null()),
  handler: async (ctx, { id }) => {
    const tabId = ctx.db.normalizeId("tabs", id);
    const row = tabId ? await ctx.db.get("tabs", tabId) : null;
    if (!row) return null;
    const flyer = await ctx.db.get("flyers", row.flyerId);
    const meeting = await ctx.db.get("meetings", row.meetingId);
    const city = meeting ? await ctx.db.get("cities", meeting.cityId) : null;
    const member = await ctx.db.get("members", row.memberId);
    if (!flyer || !meeting || !city || !member) return null;
    if (flyer.state.kind !== "posted" && flyer.state.kind !== "flagged") return null;
    return {
      tab: await tabView(ctx, row, member, meeting, flyer.voteAtMs),
      flyer: {
        id: flyer._id,
        fileNumber: flyer.items[0]?.fileNumber ?? null,
        headline: flyer.headline,
        gist: flyer.gist,
        paper: flyer.paper,
        outcome: flyer.outcome,
      },
      city: cityView(city),
      meeting: meetingView(meeting),
    };
  },
});

const cityView = (city: Doc<"cities">) => ({
  slug: city.slug,
  name: city.name,
  state: city.state,
  body: city.body,
  seats: city.seats,
});

const meetingView = (meeting: Doc<"meetings">) => ({
  key: meeting.key,
  date: meeting.date,
  title: meeting.title,
  durationMs: meeting.durationMs,
  sourceUrl: meeting.sourceUrl,
  playerUrl: meeting.playerUrl,
});

async function flyerView(
  ctx: QueryCtx,
  flyer: Doc<"flyers">,
  meeting: Doc<"meetings">,
  members: Doc<"members">[],
): Promise<FlyerView> {
  const rows = await ctx.db
    .query("tabs")
    .withIndex("by_flyer", (q) => q.eq("flyerId", flyer._id))
    .take(100);
  const tabs = await Promise.all(
    rows.flatMap((row) => {
      const member = members.find((candidate) => candidate._id === row.memberId);
      return member ? [tabView(ctx, row, member, meeting, flyer.voteAtMs)] : [];
    }),
  );
  const compared = tabs.map((view) => view.checks.matchesClerk).filter((agrees) => agrees !== null);
  return {
    id: flyer._id,
    order: flyer.order,
    kind: flyer.kind,
    fileNumber: flyer.items[0]?.fileNumber ?? null,
    headline: flyer.headline,
    gist: flyer.gist,
    stage: flyer.stage,
    outcome: flyer.outcome,
    paper: flyer.paper,
    voteAtMs: flyer.voteAtMs,
    state: flyer.state.kind === "flagged" ? "flagged" : "posted",
    // A flyer is only shown once the rules let it up, so the first three are true by then.
    checks: {
      tallyAddsUp: true,
      announcedAyes: flyer.announcedAyes,
      everyoneAccountedFor: true,
      matchesClerk: compared.length === 0 ? null : compared.every(Boolean),
    },
    officialTitle: flyer.items[0]?.title ?? flyer.motionText,
    sourceUrl: meeting.sourceUrl,
    together: flyer.kind === "together" ? flyer.items.map(({ fileNumber, title }) => ({ fileNumber, title })) : undefined,
    tabs,
    tornTotal: 0,
  };
}

async function tabView(ctx: QueryCtx, row: Doc<"tabs">, member: Doc<"members">, meeting: Doc<"meetings">, voteAtMs: number): Promise<TabView> {
  const clip = row.clip;
  const remark = row.remark;
  // Word timings are stored against the recording; a page needs them against the clip it plays.
  const remarkOffset = clip?.remarkOffsetMs ?? null;
  const listenAtMs = row.answer?.startMs ?? remark?.startMs ?? voteAtMs;
  return {
    id: row._id,
    memberId: member.slug,
    memberName: member.name,
    lastName: member.lastName,
    order: row.order,
    vote: row.vote,
    state: row.vote === null ? "blank" : "posted",
    blankReason: row.blankReason,
    settledBy: row.settledBy,
    clipUrl: clip && row.vote !== null ? await ctx.storage.getUrl(clip.storageId) : null,
    clipMs: clip?.ms ?? 0,
    remark:
      remark && remarkOffset !== null && row.vote !== null
        ? {
            startMs: remark.startMs,
            endMs: remark.endMs,
            text: remark.text,
            words: remark.words.map((word) => ({
              w: word.w,
              s: word.s - remark.startMs + remarkOffset,
              e: word.e - remark.startMs + remarkOffset,
            })),
          }
        : null,
    answer: row.answer
      ? {
          heard: row.answer.heard,
          calledAs: row.answer.calledAs,
          saidBy: row.answer.saidBy,
          atMs: row.answer.atMs,
          clipOffsetMs: clip?.answerOffsetMs ?? 0,
        }
      : null,
    listenUrl: `${meeting.playerUrl}?entrytime=${Math.max(0, Math.floor(listenAtMs / 1000) - 2)}`,
    clerkVote: row.clerkVote,
    note: row.note ?? null,
    checks: {
      quoteFound: remark ? true : null,
      inOwnTurn: remark ? true : null,
      nameOnRoster: true,
      matchesClerk: clerkAgrees(row.vote, row.clerkVote),
    },
    torn: 0,
  };
}

/** The life of a flyer, read out of the rules that run it (flyers.ts), with how many flyers are in each state now. */
export const rules = query({
  args: {},
  returns: v.union(rulebook, v.null()),
  handler: async (ctx) => {
    const manifest = machines.manifests.find((candidate) => candidate.name === "flyer");
    if (!manifest) return null;
    const sender = new Map(manifest.events.map((event) => [event.type, event.from]));
    return {
      description: manifest.description ?? "",
      states: await Promise.all(
        manifest.states.map(async (state) => ({
          kind: state.kind,
          description: state.description ?? "",
          count: await totalOf(ctx.db, `flyers:${state.kind}`),
        })),
      ),
      transitions: manifest.transitions.map((move) => ({
        from: move.from,
        to: move.to,
        event: move.event,
        // An event nobody sends is one the clock sends: a timer.
        by: sender.get(move.event) === "reader" ? ("reader" as const) : sender.has(move.event) ? ("server" as const) : ("timer" as const),
        description: move.description ?? "",
        whyNot: move.guards.length > 0 ? (manifest.guards[move.guards[0]] ?? null) : null,
      })),
    };
  },
});

/** Meetings seen on a clerk's calendar that have a recording nobody has brought in yet. */
export const waiting = query({
  args: {},
  returns: v.array(waitingMeeting),
  handler: async (ctx) => {
    const meetings = await ctx.db
      .query("meetings")
      .withIndex("by_status_date", (q) => q.eq("status", "waiting"))
      .order("desc")
      .take(40);
    const listed = meetings.filter((meeting) => meeting.playerUrl !== "").slice(0, 12);
    return await Promise.all(
      listed.map(async (meeting) => {
        const city = await ctx.db.get("cities", meeting.cityId);
        return { city: city?.name ?? "", date: meeting.date, title: meeting.title, playerUrl: meeting.playerUrl };
      }),
    );
  },
});

/** How the reader did against the clerks' own records: the locked evaluation once it has run, the development meetings until then. */
export const scorecard = query({
  args: {},
  returns: v.union(score, v.null()),
  handler: async (ctx) => {
    for (const name of ["locked", "development"]) {
      const card = await ctx.db
        .query("scorecards")
        .withIndex("by_name", (q) => q.eq("name", name))
        .unique();
      if (card) return { note: card.note, rows: card.rows };
    }
    return null;
  },
});
