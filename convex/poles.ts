// What the pages read: the street, one meeting on its city's pole, one tab. Each returns exactly the shape in views.ts.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { clerkAgrees, plain } from "./checks";
import { rosterOn, seatedOn } from "./reader";
import { everyMember, seatedAt } from "./seated";
import { internalQuery } from "./functions";
import { machines } from "./machines";
import { torn } from "./counts";
import { totalOf } from "./totals";
import {
  flyerView as flyerShape,
  foundFlyer,
  poleSummary,
  poleView,
  rulebook,
  score,
  tabPage,
  vote,
  waitingMeeting,
  type FlyerView,
  type Stage,
  type TabPage,
  type TabView,
} from "./views";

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
    // How many members were seated on each meeting's day. A meeting's stored count of tabs was made
    // with the council's list as it stood when the meeting was read; the street counts one tab a
    // flyer for each member seated that day.
    const lists = new Map<Id<"cities">, Promise<Doc<"members">[]>>();
    const seatsOn = async (meeting: Doc<"meetings">) => {
      if (!lists.has(meeting.cityId)) lists.set(meeting.cityId, everyMember(ctx.db, meeting.cityId));
      return rosterOn({ members: await (lists.get(meeting.cityId) as Promise<Doc<"members">[]>) }, meeting.date).length;
    };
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
          tabs: meeting.flyers * (await seatsOn(meeting)),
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
    // The members seated on the meeting's own day: they are who the pole lists and whose tabs it shows.
    const members = await seatedAt(ctx.db, meeting);
    const flyers = await ctx.db
      .query("flyers")
      .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
      .take(120);
    const up = flyers.filter((flyer) => flyer.state.kind === "posted" || flyer.state.kind === "flagged");
    const views = await Promise.all(up.map((flyer) => flyerView(ctx, flyer, meeting, members)));
    return {
      city: cityView(city, members.length),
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
    const flyer = row ? await ctx.db.get("flyers", row.flyerId) : null;
    if (!row || !flyer || !isUp(flyer)) return null;
    return await tabPageOf(ctx, row, flyer);
  },
});

/** A flyer that is on the pole: posted, or posted and marked by a reader. */
const isUp = (flyer: Doc<"flyers">) => flyer.state.kind === "posted" || flyer.state.kind === "flagged";

/** A tab with the flyer and the meeting it came from. Null when any of them has gone. */
async function tabPageOf(ctx: QueryCtx, row: Doc<"tabs">, flyer: Doc<"flyers">): Promise<TabPage | null> {
  const meeting = await ctx.db.get("meetings", row.meetingId);
  const city = meeting ? await ctx.db.get("cities", meeting.cityId) : null;
  if (!meeting || !city) return null;
  // A tab made for somebody who was not seated on the meeting's day is not a tab: it was made with
  // the council's list of a later day.
  const seated = await seatedAt(ctx.db, meeting);
  const member = seated.find((candidate) => candidate._id === row.memberId);
  if (!member) return null;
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
    city: cityView(city, seated.length),
    meeting: meetingView(meeting),
  };
}

/** A council as the pages get it. `seats`: for a meeting, the members seated on its day; otherwise the council's seats. */
const cityView = (city: Doc<"cities">, seats: number = city.seats) => ({
  slug: city.slug,
  name: city.name,
  state: city.state,
  body: city.body,
  seats,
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
    ...(row.settledWhy !== undefined ? { settledWhy: row.settledWhy } : {}),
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
            // Which model listened and what it wrote stay in the record. A page gets where it differed, and
            // which of those places are marked. A difference kept before marks were weighed is taken as marked.
            heardAgain: remark.heardAgain
              ? { differences: remark.heardAgain.differences.map((one) => ({ ...one, marked: one.marked !== false })), apart: remark.heardAgain.apart }
              : null,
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

// ---- For agents (mcp.ts) ----
// The same views the pages get, reached the way an agent asks: by words, by a flyer and a member's
// name, by one member across meetings. Built from the functions above, so an agent is never told
// anything a page would not show.


/** "Flor Alvidrez (alvidrez), Kevin Flynn (flynn)": what to offer when a name fits nobody. */
const roster = (members: Doc<"members">[]) => members.map((member) => `${member.name} (${member.slug})`).join(", ");

/**
 * The member somebody means by an id, a last name or a whole name, however it is capitalised or
 * accented, with or without a title in front. Null when nobody fits, or more than one does.
 */
function whichMember(members: Doc<"members">[], wanted: string): Doc<"members"> | null {
  const sought = plain(wanted);
  if (sought === "") return null;
  const ways: ((member: Doc<"members">) => boolean)[] = [
    (member) => [member.slug, member.lastName, member.name].some((name) => plain(name) === sought),
    (member) => plain(member.name).includes(sought),
    (member) => sought.endsWith(plain(member.lastName)),
  ];
  for (const fits of ways) {
    const fitting = members.filter(fits);
    if (fitting.length > 0) return fitting.length === 1 ? fitting[0] : null;
  }
  return null;
}

/** Why a flyer that is not on the pole is not, in a sentence. */
function whyNotUp(flyer: Doc<"flyers">): string {
  const state = flyer.state;
  if (state.kind === "withdrawn") return `That decision was taken down from the pole. ${state.reason} Nothing is claimed about its votes.`;
  if (state.kind === "held") return `That decision is not on the pole, because a check failed. ${state.reasons.join(" ")} Nothing is claimed about its votes.`;
  return "That decision is still being checked and is not on the pole yet.";
}

/** A flyer as it hangs, with its city and its meeting. */
const hungFlyer = v.object({ city: poleView.fields.city, meeting: poleView.fields.meeting, flyer: flyerShape });

/** Flyers that are up and carry the words, each as it hangs on its pole with its tabs. The same search the site runs. */
export const found = internalQuery({
  args: { text: v.string(), limit: v.number() },
  returns: v.array(hungFlyer),
  handler: async (ctx, { text, limit }) => {
    const wanted = text.trim().slice(0, 80);
    if (wanted.length < 2) return [];
    const flyers = await ctx.db
      .query("flyers")
      .withSearchIndex("words", (q) => q.search("searchText", wanted))
      .take(24);
    const up = flyers.filter(isUp).slice(0, Math.max(1, Math.min(limit, 10)));
    const hung = await Promise.all(
      up.map(async (flyer) => {
        const meeting = await ctx.db.get("meetings", flyer.meetingId);
        const city = meeting ? await ctx.db.get("cities", meeting.cityId) : null;
        if (!meeting || !city) return null;
        const members = await seatedAt(ctx.db, meeting);
        return { city: cityView(city, members.length), meeting: meetingView(meeting), flyer: await flyerView(ctx, flyer, meeting, members) };
      }),
    );
    return hung.filter((one) => one !== null);
  },
});

/**
 * One tab as its own page shows it, named by its id, or by its flyer and a member's name. When there
 * is no such tab to show, says why in a sentence.
 */
export const tabFor = internalQuery({
  args: { tab: v.optional(v.string()), flyer: v.optional(v.string()), member: v.optional(v.string()) },
  returns: v.union(
    v.object({ ok: v.literal(false), problem: v.string() }),
    // `together`: the flyer is several items passed on one roll call, so it has no one file or title.
    v.object({ ok: v.literal(true), page: tabPage, flagged: v.boolean(), together: v.boolean(), officialTitle: v.string(), announcedAyes: v.union(v.number(), v.null()) }),
  ),
  handler: async (ctx, { tab: givenTab, flyer: givenFlyer, member: wanted }) => {
    let row: Doc<"tabs"> | null;
    if (givenTab !== undefined) {
      const tabId = ctx.db.normalizeId("tabs", givenTab);
      row = tabId ? await ctx.db.get("tabs", tabId) : null;
      if (!row) return { ok: false as const, problem: `There is no tab with the id "${givenTab}". get_member_votes gives tab ids, or give get_tab a decision id and a member instead.` };
    } else {
      const flyerId = ctx.db.normalizeId("flyers", givenFlyer ?? "");
      const flyer = flyerId ? await ctx.db.get("flyers", flyerId) : null;
      const meeting = flyer ? await ctx.db.get("meetings", flyer.meetingId) : null;
      if (!flyer || !meeting) return { ok: false as const, problem: `There is no decision with the id "${givenFlyer ?? ""}". find_decisions and get_meeting give decision ids.` };
      if (!isUp(flyer)) return { ok: false as const, problem: whyNotUp(flyer) };
      // The members seated on the day of that meeting: a decision has a tab for each of them and nobody else.
      const members = await seatedAt(ctx.db, meeting);
      const member = whichMember(members, wanted ?? "");
      if (!member) return { ok: false as const, problem: `No one member of this council matches "${wanted ?? ""}". Its members are: ${roster(members)}.` };
      const tabs = await ctx.db
        .query("tabs")
        .withIndex("by_flyer", (q) => q.eq("flyerId", flyer._id))
        .take(100);
      row = tabs.find((tab) => tab.memberId === member._id) ?? null;
      if (!row) return { ok: false as const, problem: `${member.name} has no tab on that decision.` };
    }
    const flyer = await ctx.db.get("flyers", row.flyerId);
    if (flyer && !isUp(flyer)) return { ok: false as const, problem: whyNotUp(flyer) };
    const page = flyer ? await tabPageOf(ctx, row, flyer) : null;
    if (!flyer || !page) return { ok: false as const, problem: "That tab's decision is no longer in the record." };
    return {
      ok: true as const,
      page,
      flagged: flyer.state.kind === "flagged",
      together: flyer.kind === "together",
      officialTitle: flyer.items[0]?.title ?? flyer.motionText,
      announcedAyes: flyer.announcedAyes,
    };
  },
});

/** One member's tab on every flyer that is up, across the finished meetings on their council's pole, newest meeting first. */
export const memberTabs = internalQuery({
  args: { city: v.string(), member: v.string(), limit: v.number() },
  returns: v.union(
    v.object({ ok: v.literal(false), problem: v.string() }),
    v.object({
      ok: v.literal(true),
      city: poleView.fields.city,
      member: v.object({ id: v.string(), name: v.string() }),
      meetings: v.number(),
      // Over every tab of theirs that is up, not only the rows returned.
      total: v.number(),
      tally: v.object({ aye: v.number(), no: v.number(), absent: v.number(), abstain: v.number(), excused: v.number(), recused: v.number(), blank: v.number() }),
      rows: v.array(
        v.object({
          key: v.string(),
          date: v.string(),
          flyerId: v.string(),
          headline: v.string(),
          outcome: flyerShape.fields.outcome,
          tabId: v.string(),
          vote: v.union(vote, v.null()),
          blankReason: v.union(v.string(), v.null()),
          said: v.union(v.string(), v.null()),
          clerkVote: v.union(vote, v.null()),
          matchesClerk: v.union(v.boolean(), v.null()),
        }),
      ),
    }),
  ),
  handler: async (ctx, { city: wantedCity, member: wantedMember, limit }) => {
    const cities = await ctx.db.query("cities").take(100);
    // By its id or its name, or by its name with more after it: "Denver, CO", "Denver City Council".
    const called = (fits: (name: string) => boolean) => cities.filter((one) => fits(plain(one.slug)) || fits(plain(one.name)));
    const exact = called((name) => name === plain(wantedCity));
    const [city, another] = exact.length > 0 ? exact : called((name) => plain(wantedCity).startsWith(name));
    if (!city || another) return { ok: false as const, problem: `There is no council for "${wantedCity}" here. The cities are: ${cities.map((one) => `${one.name} (${one.slug})`).join(", ")}.` };
    // Anybody who sat on the council, now or earlier: their votes are on the meetings of their days.
    const members = await everyMember(ctx.db, city._id);
    const member = whichMember(members, wantedMember);
    if (!member) return { ok: false as const, problem: `No one member of the ${city.name} ${city.body} matches "${wantedMember}". Its members are: ${roster(members)}.` };
    const posted = await ctx.db
      .query("meetings")
      .withIndex("by_status_date", (q) => q.eq("status", "posted"))
      .order("desc")
      .take(24);
    // The meetings of the days this member was seated. A tab made for them on any other day (with the
    // council's list of a later day) is not theirs.
    const meetings = posted.filter((meeting) => meeting.cityId === city._id && seatedOn(member, meeting.date));
    const theirs = (
      await Promise.all(
        meetings.map(async (meeting) => {
          const flyers = await ctx.db
            .query("flyers")
            .withIndex("by_meeting", (q) => q.eq("meetingId", meeting._id))
            .take(120);
          return await Promise.all(
            flyers.filter(isUp).map(async (flyer) => {
              const tabs = await ctx.db
                .query("tabs")
                .withIndex("by_flyer", (q) => q.eq("flyerId", flyer._id))
                .take(100);
              return { meeting, flyer, row: tabs.find((tab) => tab.memberId === member._id) };
            }),
          );
        }),
      )
    ).flat();
    const tally = { aye: 0, no: 0, absent: 0, abstain: 0, excused: 0, recused: 0, blank: 0 };
    const rows = [];
    for (const { meeting, flyer, row } of theirs) {
      if (!row) continue;
      tally[row.vote ?? "blank"]++;
      if (rows.length >= Math.max(1, Math.min(limit, 60))) continue;
      // The tab as its page shows it, so the words are only there when the page would print them.
      const view = await tabView(ctx, row, member, meeting, flyer.voteAtMs);
      rows.push({
        key: meeting.key,
        date: meeting.date,
        flyerId: flyer._id,
        headline: flyer.headline,
        outcome: flyer.outcome,
        tabId: view.id,
        vote: view.vote,
        blankReason: view.blankReason,
        said: view.remark?.text ?? null,
        clerkVote: view.clerkVote,
        matchesClerk: view.checks.matchesClerk,
      });
    }
    const total = Object.values(tally).reduce((sum, n) => sum + n, 0);
    return { ok: true as const, city: cityView(city), member: { id: member.slug, name: member.name }, meetings: meetings.length, total, tally, rows };
  },
});
