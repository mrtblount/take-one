// Congress, copied from the chambers' own files. Every hour this fetches the roll calls the House
// Clerk and the Senate have published since the last look, and keeps each whole: the roll call and
// every member's vote in one transaction. No model is asked anything. A vote is the word printed by
// a member's name, and each roll call is counted against the totals in its own file (`addsUp`).
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { billUrl, houseUrl, newestListed, readBill, readHouse, readPeople, readSenate, rosterOf, said, senateListUrl, senateUrl, seriesToWatch, tally, type Chamber, type Known, type Read } from "./rollcall";
import schema from "./schema";

/** Fetches the roll calls that are missing, oldest first, a bounded number per run, and goes again at once while more remain. */
export const catchUp = internalAction({
  args: { hopsLeft: v.number() },
  handler: async (ctx, { hopsLeft }): Promise<string> => {
    const started = Date.now();
    const web = politely();
    const did = { kept: 0, ballots: 0, bills: 0, billsMissing: 0 };
    const unread: string[] = [];
    let stopped: string | null = null;
    let more = false;
    try {
      const plan = await ctx.runQuery(internal.uscongress.plan, { now: started });
      // Once a day the public list of sitting members is read again, and so are the bills on recent roll calls.
      const roster = rosterOf(plan.daily ? await fetchMembers(ctx, web, plan.people) : plan.people);
      for (const key of plan.bills) await fetchBill(ctx, web, did, key);
      for (const { chamber, year, stored } of plan.series) {
        // The Senate lists its votes. The House does not, so its next number is simply asked for.
        const newest = chamber === "senate" ? (newestListed((await web.get(senateListUrl(year))) ?? "") ?? 0) : Infinity;
        for (let number = stored + 1; number <= newest; number++) {
          if (number > stored + EACH || Date.now() - started > BUDGET) {
            more = true;
            break;
          }
          const read = await fetchRollCall(web, chamber, year, number, unread);
          // Not published yet, or not readable. This chamber waits for the next hour.
          if (!read) break;
          const { owesBill } = await ctx.runMutation(internal.uscongress.keep, { rollCall: read.rollCall, ...roster.place(chamber, read.cast) });
          did.kept++;
          did.ballots += read.cast.length;
          // The first roll call to name a bill brings in the bill's status file.
          if (owesBill && read.rollCall.billKey) await fetchBill(ctx, web, did, read.rollCall.billKey);
        }
      }
    } catch (error) {
      // A site said to slow down or did not answer. The next hour picks up from here.
      stopped = error instanceof Error ? error.message : String(error);
    }
    const hops = more && !stopped && hopsLeft > 0 ? hopsLeft - 1 : null;
    await ctx.runMutation(internal.uscongress.finish, { ...did, requests: web.requests(), ms: Date.now() - started, stopped: stopped ?? unread[0] ?? null, hops });
    return stopped ?? `Kept ${did.kept} roll calls and ${did.bills} bills.`;
  },
});

/** Keeps one roll call with every member's vote in it, all or nothing. One already kept is left exactly as it is. */
export const keep = internalMutation({
  args: {
    rollCall: schema.tables.rollCalls.validator,
    ballots: v.array(v.object({ who: v.string(), state: v.string(), vote: v.string() })),
    strangers: v.array(schema.tables.legislators.validator),
  },
  handler: async (ctx, { rollCall, ballots, strangers }) => {
    const owesBill = rollCall.billKey !== null && (await billOf(ctx, rollCall.billKey)) === null;
    if (await rollCallOf(ctx, rollCall.key)) return { kept: false, owesBill };
    const rollCallId = await ctx.db.insert("rollCalls", rollCall);
    for (const ballot of ballots) await ctx.db.insert("ballots", { ...ballot, rollCallId, chamber: rollCall.chamber, at: rollCall.at });
    // Whoever voted and is not on the list of sitting members gets a row made from the vote file.
    for (const person of strangers) if (!(await personOf(ctx, person.who))) await ctx.db.insert("legislators", person);
    return { kept: true, owesBill };
  },
});

/** The hourly hook (crons.ts). Starts a look unless one is under way, so two runs never ask one site at once. */
export const hourly = internalMutation({
  args: {},
  handler: async (ctx) => {
    const watch = await ctx.db.query("congressWatch").first();
    if (watch && watch.busyUntil > Date.now()) return false;
    await note(ctx, watch, { busyUntil: Date.now() + LEASE });
    await ctx.scheduler.runAfter(0, internal.uscongress.catchUp, { hopsLeft: HOPS });
    return true;
  },
});

// ---- How the look is paced ----

const MEMBERS = "https://unitedstates.github.io/congress-legislators/legislators-current.json";
// The app says who it is, and waits between two requests to one site.
const WHO = { "User-Agent": "civic-meeting-reader/0.1" };
const PAUSE = 350;
// Roll calls per chamber per run, and how long a run may take new work: far inside what an action is allowed.
const EACH = 30;
const BUDGET = 4 * 60 * 1000;
// A run holds the watch this long at most. If it dies, the next hour's look takes over.
const LEASE = 10 * 60 * 1000;
// How many times a look may run again at once. A chain cannot go on for ever.
const HOPS = 40;
const DAY = 24 * 60 * 60 * 1000;
// How many of a chamber's newest roll calls have their bills looked after: read when owed, and read again once a day.
const RECENT = 20;
const NOTHING_YET = { membersReadAt: 0, busyUntil: 0, runs: 0, requests: 0, ms: 0, kept: 0, ballots: 0, bills: 0, billsMissing: 0, lastRunAt: 0, stopped: null as string | null };

type Web = ReturnType<typeof politely>;

/** Fetches text, one request at a time per site with a pause between. null: the site says the file is not there. */
function politely() {
  // A run may follow another at once, so its first request waits as if the last run's had just been made.
  const born = Date.now();
  const last = new Map<string, number>();
  let made = 0;
  return {
    requests: () => made,
    async get(url: string): Promise<string | null> {
      const host = new URL(url).host;
      const wait = (last.get(host) ?? born) + PAUSE - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      made++;
      // A site that does not answer in half a minute ends the run, like one that says to slow down.
      const response = await fetch(url, { headers: WHO, signal: AbortSignal.timeout(30_000) });
      const body = response.status === 404 ? null : await response.text();
      last.set(host, Date.now());
      // Asked to slow down, or the site is in trouble: stop the whole run and let the next hour try.
      if (body !== null && !response.ok) throw new Error(`${host} answered ${response.status} for ${url}.`);
      return body;
    },
  };
}

/** The list of sitting members, read and seated. When the list is not there today, the look goes on with who is known. */
async function fetchMembers(ctx: ActionCtx, web: Web, known: Known[]): Promise<Known[]> {
  const file = await web.get(MEMBERS);
  try {
    return await ctx.runMutation(internal.uscongress.seat, { people: readPeople(JSON.parse(file ?? "null")) });
  } catch (error) {
    console.warn(`The list of members could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return known;
  }
}

/**
 * One roll call from its chamber's site. null when it is not published yet, and also when the file
 * makes no sense or is some other roll call: that is written in `unread`, and it holds up its own
 * chamber only. A site that says to slow down is different: that throws, and ends the run.
 */
async function fetchRollCall(web: Web, chamber: Chamber, year: number, number: number, unread: string[]): Promise<Read | null> {
  const url = chamber === "house" ? houseUrl(year, number) : senateUrl(year, number);
  const file = await web.get(url);
  try {
    // A number that does not exist yet: the Senate answers "not found", the House answers with a short note that is not a roll call.
    const read = file === null ? null : chamber === "house" ? readHouse(file, url) : readSenate(file, url);
    if (read && (read.rollCall.year !== year || read.rollCall.number !== number)) throw new Error(`${url} is not roll call ${number} of ${year}.`);
    return read;
  } catch (error) {
    unread.push(error instanceof Error ? error.message : String(error));
    return null;
  }
}

/** A bill's status file, read and kept. A file that is missing or makes no sense is counted and costs the roll call nothing. */
async function fetchBill(ctx: ActionCtx, web: Web, did: { bills: number; billsMissing: number }, key: string) {
  const url = billUrl(key);
  // A site that says to slow down still stops the run: only "not there" and "not a bill's file" are let pass.
  const file = url ? await web.get(url) : null;
  try {
    if (!url || file === null) throw new Error(`There is no status file for ${key}.`);
    await ctx.runMutation(internal.uscongress.keepBill, { bill: readBill(file, key, url) });
    did.bills++;
  } catch (error) {
    did.billsMissing++;
    console.warn(error instanceof Error ? error.message : String(error));
  }
}

// ---- What the look reads and writes besides roll calls ----

/** What a run needs to know before it starts: where each chamber's record stops, who is known, and which bills to read. */
export const plan = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const watch = await ctx.db.query("congressWatch").first();
    const named = new Set<string>();
    const series = [];
    for (const { chamber, year } of seriesToWatch(now)) {
      const newest = await ctx.db
        .query("rollCalls")
        .withIndex("by_chamber_year_number", (q) => q.eq("chamber", chamber).eq("year", year))
        .order("desc")
        .take(RECENT);
      for (const rollCall of newest) if (rollCall.billKey) named.add(rollCall.billKey);
      series.push({ chamber, year, stored: newest[0]?.number ?? 0 });
    }
    const daily = now - (watch?.membersReadAt ?? 0) > DAY;
    // A bill is owed when a recent roll call names it and its file was not there, or not readable, when the
    // roll call came in. Once a day every bill on a recent roll call is read again: a bill's latest action
    // changes, and its plain summary is often written weeks after the first vote on it.
    const bills = [];
    for (const key of named) if (daily || !(await billOf(ctx, key))) bills.push(key);
    const people = await ctx.db.query("legislators").take(5000);
    return { daily, series, bills, people: people.map(({ who, senateId, state }) => ({ who, senateId, state })) };
  },
});

/**
 * Brings the members' table in line with the public list of sitting members: new members are added,
 * changed details are corrected, and anybody no longer on the list is marked as not seated.
 * Nobody is removed: their votes are still theirs. Returns who is known now.
 */
export const seat = internalMutation({
  args: { people: v.array(schema.tables.legislators.validator) },
  handler: async (ctx, { people }) => {
    const rows = await ctx.db.query("legislators").take(5000);
    const byWho = new Map(rows.map((row) => [row.who, row]));
    const listed = new Set(people.map((person) => person.who));
    for (const person of people) {
      // A senator first met in a vote file is known by the Senate's id. Once the list has them, the same row takes the id the list uses.
      const row = byWho.get(person.who) ?? (person.senateId ? byWho.get(person.senateId) : undefined);
      if (!row) await ctx.db.insert("legislators", person);
      else if (FIELDS.some((name) => row[name] !== person[name])) await ctx.db.patch("legislators", row._id, person);
    }
    // An empty list means the file was not the list. Nobody loses their seat over that.
    const senateIds = new Set(people.map((person) => person.senateId));
    for (const row of people.length > 0 ? rows : []) {
      const stillListed = listed.has(row.who) || (row.senateId !== null && senateIds.has(row.senateId));
      if (row.seated && !stillListed) await ctx.db.patch("legislators", row._id, { seated: false });
    }
    const watch = await ctx.db.query("congressWatch").first();
    if (watch && people.length > 0) await ctx.db.patch("congressWatch", watch._id, { membersReadAt: Date.now() });
    const known = await ctx.db.query("legislators").take(5000);
    return known.map(({ who, senateId, state }) => ({ who, senateId, state }));
  },
});

const FIELDS = ["who", "senateId", "chamber", "name", "lastName", "party", "state", "district", "phone", "office", "site", "termEnds", "seated"] as const;

/** Keeps a bill the first time a roll call names it, and corrects the stored one when its file has changed since. */
export const keepBill = internalMutation({
  args: { bill: schema.tables.bills.validator },
  handler: async (ctx, { bill }) => {
    const stored = await billOf(ctx, bill.key);
    if (!stored) {
      await ctx.db.insert("bills", bill);
      return "new";
    }
    const { _id, _creationTime, ...before } = stored;
    if (same(before, bill)) return "same";
    await ctx.db.replace("bills", _id, bill);
    return "changed";
  },
});

/** True when two stored values are the same all the way down. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const [mine, theirs] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return Object.keys(mine).length === Object.keys(theirs).length && Object.keys(mine).every((key) => same(mine[key], theirs[key]));
}

/** The end of a run: what it did is added to the watch's notebook, and the next run is started when more remains. */
export const finish = internalMutation({
  args: {
    kept: v.number(),
    ballots: v.number(),
    bills: v.number(),
    billsMissing: v.number(),
    requests: v.number(),
    ms: v.number(),
    stopped: v.union(v.string(), v.null()),
    hops: v.union(v.number(), v.null()),
  },
  handler: async (ctx, { stopped, hops, ...did }) => {
    const now = Date.now();
    if (stopped) console.error(`The look at Congress: ${stopped}`);
    const watch = await ctx.db.query("congressWatch").first();
    const before = watch ?? NOTHING_YET;
    await note(ctx, watch, {
      // Going again: the watch is held for the next run. Done, or stopped: it is let go.
      busyUntil: hops === null ? 0 : now + LEASE,
      runs: before.runs + 1,
      requests: before.requests + did.requests,
      ms: before.ms + did.ms,
      kept: before.kept + did.kept,
      ballots: before.ballots + did.ballots,
      bills: before.bills + did.bills,
      billsMissing: before.billsMissing + did.billsMissing,
      lastRunAt: now,
      stopped,
    });
    if (hops !== null) await ctx.scheduler.runAfter(0, internal.uscongress.catchUp, { hopsLeft: hops });
  },
});

/** Writes in the watch's notebook, starting it when this is the first note. */
async function note(ctx: MutationCtx, watch: Doc<"congressWatch"> | null, change: Partial<typeof NOTHING_YET>) {
  if (watch) await ctx.db.patch("congressWatch", watch._id, change);
  else await ctx.db.insert("congressWatch", { ...NOTHING_YET, ...change });
}

// ---- Checking the record that is stored ----

type Recounted = { key: string; chamber: Chamber; kind: string; addsUp: boolean; ballots: number; recounts: boolean; billKey: string | null; billStored: boolean };

/**
 * Counts again, from the stored ballots, a page of roll calls: do each one's ballots still come to its
 * totals, and is the bill it names here? `audit` walks the whole record with this.
 */
export const recount = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }): Promise<{ checked: Recounted[]; next: string | null }> => {
    // Twenty roll calls of the House are under nine thousand ballots: well inside what one query may read.
    const { page, isDone, continueCursor } = await ctx.db.query("rollCalls").paginate({ numItems: 20, cursor });
    const checked = [];
    for (const rollCall of page) {
      const ballots = await ctx.db
        .query("ballots")
        .withIndex("by_rollCall_state", (q) => q.eq("rollCallId", rollCall._id))
        .take(600);
      const counted = tally(ballots.map((ballot) => ballot.vote));
      const matches = counted.other === 0 && counted.yeas === rollCall.yeas && counted.nays === rollCall.nays && counted.present === rollCall.present && counted.notVoting === rollCall.notVoting;
      checked.push({
        key: rollCall.key,
        chamber: rollCall.chamber,
        kind: rollCall.kind,
        addsUp: rollCall.addsUp,
        ballots: ballots.length,
        // A vote by name has no yeas and nays to recount: its names were counted when the file was read.
        recounts: rollCall.kind === "election" || matches,
        billKey: rollCall.billKey,
        billStored: rollCall.billKey !== null && (await billOf(ctx, rollCall.billKey)) !== null,
      });
    }
    return { checked, next: isDone ? null : continueCursor };
  },
});

/** How many members the table has, by chamber, seated and not. */
export const headcount = internalQuery({
  args: {},
  handler: async (ctx) => {
    const members = { seated: { house: 0, senate: 0 }, notSeated: { house: 0, senate: 0 } };
    for (const person of await ctx.db.query("legislators").take(5000)) members[person.seated ? "seated" : "notSeated"][person.chamber]++;
    return members;
  },
});

/** Walks every stored roll call and says what is there and what does not add up. Run by hand: `npx convex run uscongress:audit`. */
export const audit = internalAction({
  args: {},
  handler: async (ctx) => {
    const rollCalls = { house: 0, senate: 0 };
    const kinds: Record<string, number> = {};
    const notAddingUp: string[] = [];
    const recountDiffers: string[] = [];
    const named = new Set<string>();
    const owed = new Set<string>();
    let ballots = 0;
    let cursor: string | null = null;
    do {
      const { checked, next }: { checked: Recounted[]; next: string | null } = await ctx.runQuery(internal.uscongress.recount, { cursor });
      for (const rollCall of checked) {
        rollCalls[rollCall.chamber]++;
        ballots += rollCall.ballots;
        const kind = `${rollCall.chamber} ${rollCall.kind}`;
        kinds[kind] = (kinds[kind] ?? 0) + 1;
        if (!rollCall.addsUp) notAddingUp.push(rollCall.key);
        if (!rollCall.recounts) recountDiffers.push(rollCall.key);
        if (rollCall.billKey) (rollCall.billStored ? named : owed).add(rollCall.billKey);
      }
      cursor = next;
    } while (cursor !== null);
    const members: { seated: { house: number; senate: number }; notSeated: { house: number; senate: number } } = await ctx.runQuery(internal.uscongress.headcount, {});
    return { rollCalls, ballots, kinds, notAddingUp, recountDiffers, billsStored: named.size, billsOwed: [...owed], members };
  },
});

const rollCallOf = (ctx: QueryCtx, key: string) =>
  ctx.db
    .query("rollCalls")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();

const billOf = (ctx: QueryCtx, key: string) =>
  ctx.db
    .query("bills")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();

const personOf = (ctx: QueryCtx, who: string) =>
  ctx.db
    .query("legislators")
    .withIndex("by_who", (q) => q.eq("who", who))
    .unique();

// ---- What the pages read ----

const chamber = v.union(v.literal("house"), v.literal("senate"));
// A roll call as the pages get it: every stored field, and one plain sentence made from them by rule (rollcall/said.ts).
const rollCallView = v.object({ ...schema.tables.rollCalls.validator.fields, said: v.string() });
// One member's vote with who they are.
const ballotView = v.object({
  who: v.string(),
  name: v.string(),
  lastName: v.string(),
  party: v.string(),
  state: v.string(),
  chamber,
  district: v.union(v.number(), v.null()),
  phone: v.union(v.string(), v.null()),
  office: v.union(v.string(), v.null()),
  seated: v.boolean(),
  vote: v.string(),
});
const { searchText: _searchText, ...billFields } = schema.tables.bills.validator.fields;
const billView = v.object(billFields);

// How many more roll calls than asked a member's page may hold, when the last ones share a minute.
const SAME_MINUTE = 4;

/** How many to return: what was asked for, between one and the most allowed. */
const within = (asked: number | undefined, usual: number, most: number) => (asked === undefined || !Number.isFinite(asked) ? usual : Math.min(Math.max(Math.floor(asked), 1), most));

function viewOf(rollCall: Doc<"rollCalls">) {
  const { _id, _creationTime, ...stored } = rollCall;
  return { ...stored, said: said(stored) };
}

/** A ballot with the member's own details. A member the table does not have is shown by their id alone. */
function ballotOf(ballot: Doc<"ballots">, person: Doc<"legislators"> | undefined) {
  return {
    who: ballot.who,
    name: person?.name ?? ballot.who,
    lastName: person?.lastName ?? ballot.who,
    party: person?.party ?? "",
    state: ballot.state,
    chamber: ballot.chamber,
    district: person?.district ?? null,
    phone: person?.phone ?? null,
    office: person?.office ?? null,
    seated: person?.seated ?? false,
    vote: ballot.vote,
  };
}

/** Members by the id their ballots carry. A senator first met in a vote file may have ballots under the Senate's id too. */
function byId(people: Doc<"legislators">[]) {
  const found = new Map<string, Doc<"legislators">>();
  for (const person of people) if (person.senateId) found.set(person.senateId, person);
  for (const person of people) found.set(person.who, person);
  return found;
}

/** A state's pole: the newest roll calls of both chambers, newest first, each with how that state's members voted. */
export const pole = query({
  args: { state: v.string(), before: v.optional(v.number()), limit: v.optional(v.number()) },
  returns: v.array(v.object({ ...rollCallView.fields, ballots: v.array(ballotView) })),
  handler: async (ctx, { state, before, limit }) => {
    // Only a two-letter code is taken. A name cut to two letters would be the wrong place: "Alaska" is not AL.
    const wanted = /^[a-z]{2}$/i.test(state.trim()) ? state.trim().toUpperCase() : "";
    const most = within(limit, 12, 30);
    const page = await ctx.db
      .query("rollCalls")
      .withIndex("by_at", (q) => (before === undefined ? q : q.lt("at", before)))
      .order("desc")
      .take(most);
    // Two roll calls can share a minute. A page never ends between them, so asking for what came
    // `before` the last one skips nothing. A full page may therefore be one or two longer than asked.
    const last = page.length === most ? page[page.length - 1] : undefined;
    const sameMinute = last
      ? await ctx.db
          .query("rollCalls")
          .withIndex("by_at", (q) => q.eq("at", last.at))
          .order("desc")
          .take(10)
      : [];
    const rollCalls = last ? [...page.filter((rollCall) => rollCall.at !== last.at), ...sameMinute] : page;
    // The largest state has 54 members. Members who left during the year are still here, marked as not seated.
    const people = byId(
      await ctx.db
        .query("legislators")
        .withIndex("by_state_chamber", (q) => q.eq("state", wanted))
        .take(200),
    );
    return await Promise.all(
      rollCalls.map(async (rollCall) => {
        const ballots = await ctx.db
          .query("ballots")
          .withIndex("by_rollCall_state", (q) => q.eq("rollCallId", rollCall._id).eq("state", wanted))
          .take(100);
        return { ...viewOf(rollCall), ballots: ballots.map((ballot) => ballotOf(ballot, people.get(ballot.who))) };
      }),
    );
  },
});

/** One roll call with the bill it names, when that is stored, and every member's vote. */
export const rollCall = query({
  args: { key: v.string() },
  returns: v.union(v.object({ rollCall: rollCallView, bill: v.union(billView, v.null()), ballots: v.array(ballotView) }), v.null()),
  handler: async (ctx, { key }) => {
    const found = await rollCallOf(ctx, key);
    if (!found) return null;
    const bill = found.billKey ? await billOf(ctx, found.billKey) : null;
    // The House has at most 441 voting members and delegates, the Senate 100.
    const ballots = await ctx.db
      .query("ballots")
      .withIndex("by_rollCall_state", (q) => q.eq("rollCallId", found._id))
      .take(600);
    const people = byId(await ctx.db.query("legislators").take(5000));
    return {
      rollCall: viewOf(found),
      bill: bill ? billViewOf(bill) : null,
      ballots: ballots.map((ballot) => ballotOf(ballot, people.get(ballot.who))),
    };
  },
});

function billViewOf(bill: Doc<"bills">) {
  const { _id, _creationTime, searchText: _words, ...shown } = bill;
  return shown;
}

/** One member's record: who they are, and their votes newest first, each with its roll call. */
export const record = query({
  args: { who: v.string(), before: v.optional(v.number()), limit: v.optional(v.number()) },
  returns: v.union(
    v.object({
      member: v.object({ ...schema.tables.legislators.validator.fields }),
      ballots: v.array(v.object({ vote: v.string(), at: v.number(), rollCall: rollCallView })),
    }),
    v.null(),
  ),
  handler: async (ctx, { who, before, limit }) => {
    const person = await personOf(ctx, who);
    if (!person) return null;
    const most = within(limit, 20, 50);
    // A senator first met in a vote file has their earliest ballots under the Senate's id.
    const ids = person.senateId && person.senateId !== person.who ? [person.who, person.senateId] : [person.who];
    const pages = await Promise.all(
      ids.map((id) =>
        ctx.db
          .query("ballots")
          .withIndex("by_who_at", (q) => (before === undefined ? q.eq("who", id) : q.eq("who", id).lt("at", before)))
          .order("desc")
          .take(most + SAME_MINUTE),
      ),
    );
    const inOrder = pages.flat().sort((a, b) => b.at - a.at);
    // The Senate sometimes holds two roll calls in one minute. A page never ends between them.
    const upTo = inOrder[most - 1]?.at;
    const newest = inOrder.filter((ballot, index) => index < most || ballot.at === upTo);
    const { _id, _creationTime, ...member } = person;
    const ballots = await Promise.all(
      newest.map(async (ballot) => {
        const found = await ctx.db.get("rollCalls", ballot.rollCallId);
        return found ? [{ vote: ballot.vote, at: ballot.at, rollCall: viewOf(found) }] : [];
      }),
    );
    return { member, ballots: ballots.flat() };
  },
});

/** Every state and territory with how many senators and representatives it has seated now. */
export const states = query({
  args: {},
  returns: v.array(v.object({ state: v.string(), senators: v.number(), representatives: v.number() })),
  handler: async (ctx) => {
    const seats = new Map<string, { state: string; senators: number; representatives: number }>();
    for (const person of await ctx.db.query("legislators").withIndex("by_state_chamber").take(5000)) {
      if (!person.seated) continue;
      const seat = seats.get(person.state) ?? { state: person.state, senators: 0, representatives: 0 };
      if (person.chamber === "senate") seat.senators++;
      else seat.representatives++;
      seats.set(person.state, seat);
    }
    return [...seats.values()];
  },
});

/** The newest roll call stored for each chamber, for a "current through" line. */
export const newest = query({
  args: {},
  returns: v.object({
    house: v.union(v.object({ key: v.string(), date: v.string(), number: v.number() }), v.null()),
    senate: v.union(v.object({ key: v.string(), date: v.string(), number: v.number() }), v.null()),
  }),
  handler: async (ctx) => {
    const last = async (of: Chamber) => {
      const found = await ctx.db
        .query("rollCalls")
        .withIndex("by_chamber_year_number", (q) => q.eq("chamber", of))
        .order("desc")
        .first();
      return found ? { key: found.key, date: found.date, number: found.number } : null;
    };
    return { house: await last("house"), senate: await last("senate") };
  },
});

// ---- For agents (mcp/congress.ts) ----
// The same record, asked the way an agent asks: who sits for a state, one roll call with one state's
// votes and never everybody's, the roll calls on bills that have certain words, and a member found by name.

/** One state's votes in a roll call, each with who the member is. */
async function votesOf(ctx: QueryCtx, rollCall: Doc<"rollCalls">, state: string) {
  const people = byId(
    await ctx.db
      .query("legislators")
      .withIndex("by_state_chamber", (q) => q.eq("state", state))
      .take(200),
  );
  const ballots = await ctx.db
    .query("ballots")
    .withIndex("by_rollCall_state", (q) => q.eq("rollCallId", rollCall._id).eq("state", state))
    .take(100);
  return ballots.map((ballot) => ballotOf(ballot, people.get(ballot.who)));
}

/**
 * A state's members: its senators, then its representatives by district. Somebody whose votes are
 * stored and who is no longer on the list of sitting members comes last. `listUrl`: where that list is.
 */
export const seats = internalQuery({
  args: { state: v.string() },
  returns: v.object({ members: v.array(v.object({ ...schema.tables.legislators.validator.fields })), listUrl: v.string() }),
  handler: async (ctx, { state }) => {
    const rows = await ctx.db
      .query("legislators")
      .withIndex("by_state_chamber", (q) => q.eq("state", state))
      .take(200);
    const order = (person: Doc<"legislators">) => [person.seated ? 0 : 1, person.chamber === "senate" ? 0 : 1, person.district ?? 0];
    rows.sort((a, b) => order(a).map((rank, at) => rank - order(b)[at]).find((gap) => gap !== 0) ?? a.lastName.localeCompare(b.lastName));
    return { members: rows.map(({ _id, _creationTime, ...member }) => member), listUrl: MEMBERS };
  },
});

/** One roll call with the bill it names, and one state's votes in it when a state is given. Never every member's vote. */
export const called = internalQuery({
  args: { key: v.string(), state: v.optional(v.string()) },
  returns: v.union(v.object({ rollCall: rollCallView, bill: v.union(billView, v.null()), ballots: v.array(ballotView) }), v.null()),
  handler: async (ctx, { key, state }) => {
    const found = await rollCallOf(ctx, key);
    if (!found) return null;
    const bill = found.billKey ? await billOf(ctx, found.billKey) : null;
    return { rollCall: viewOf(found), bill: bill ? billViewOf(bill) : null, ballots: state ? await votesOf(ctx, found, state) : [] };
  },
});

/**
 * The roll calls on bills whose names, subjects or official summary have the words, newest first,
 * with one state's votes when a state is given. The search finds a bill with any of the words. When
 * some bills have every word, only those are kept, and `every` says so. A vote on a nominee names no
 * bill, so it is not found here.
 */
export const onBills = internalQuery({
  args: { words: v.string(), state: v.optional(v.string()), before: v.optional(v.number()), limit: v.optional(v.number()) },
  returns: v.object({ every: v.boolean(), rollCalls: v.array(v.object({ ...rollCallView.fields, ballots: v.array(ballotView) })) }),
  handler: async (ctx, { words, state, before, limit }) => {
    const wanted = words.trim().slice(0, 80);
    if (wanted.length < 2) return { every: false, rollCalls: [] };
    const most = within(limit, 12, 30);
    const matching = await ctx.db
      .query("bills")
      .withSearchIndex("words", (q) => q.search("searchText", wanted))
      .take(12);
    const each = wanted.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
    const withEvery = matching.filter((bill) => each.every((word) => bill.searchText.toLowerCase().includes(word)));
    const bills = withEvery.length > 0 ? withEvery : matching;
    const theirs = await Promise.all(
      bills.map((bill) =>
        ctx.db
          .query("rollCalls")
          .withIndex("by_bill_at", (q) => (before === undefined ? q.eq("billKey", bill.key) : q.eq("billKey", bill.key).lt("at", before)))
          .order("desc")
          .take(most + SAME_MINUTE),
      ),
    );
    const inOrder = theirs.flat().sort((a, b) => b.at - a.at);
    // As on a state's pole, a page never ends between two roll calls held in the same minute.
    const upTo = inOrder[most - 1]?.at;
    const page = inOrder.filter((rollCall, index) => index < most || rollCall.at === upTo);
    const rollCalls = await Promise.all(page.map(async (rollCall) => ({ ...viewOf(rollCall), ballots: state ? await votesOf(ctx, rollCall, state) : [] })));
    return { every: withEvery.length > 0, rollCalls };
  },
});

/** The words of a name, without accents or capitals, and without the titles people put in front. */
function wordsOf(name: string): string[] {
  const words = name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .split(/[\s-]+/)
    .filter(Boolean);
  return words.filter((word) => !TITLES.has(word));
}
const TITLES = new Set(["sen", "senator", "rep", "representative", "congressman", "congresswoman", "congressmember", "delegate", "mr", "mrs", "ms", "dr", "the", "hon", "honorable"]);

/**
 * Who a name means among these members. First whoever has exactly that whole name or last name,
 * then whoever's name has every word that was given, then whoever's last name it ends with, since
 * people are often called by a short first name the list does not have ("Mike" for Michael).
 * Empty when nobody fits.
 */
function named(people: Doc<"legislators">[], asked: string): Doc<"legislators">[] {
  const wanted = wordsOf(asked);
  if (wanted.length === 0) return [];
  const whole = wanted.join(" ");
  const ways: ((person: Doc<"legislators">) => boolean)[] = [
    (person) => wordsOf(person.name).join(" ") === whole || wordsOf(person.lastName).join(" ") === whole,
    (person) => {
      const theirs = new Set([...wordsOf(person.name), ...wordsOf(person.lastName)]);
      return wanted.every((word) => theirs.has(word));
    },
    (person) => {
      const last = wordsOf(person.lastName);
      return last.length > 0 && last.length <= wanted.length && last.every((word, at) => wanted[wanted.length - last.length + at] === word);
    },
  ];
  for (const fits of ways) {
    const fitting = people.filter(fits);
    if (fitting.length > 0) return fitting;
  }
  return [];
}

/** "Diana DeGette (D-CO, House, id D000197)": enough to tell two members of one name apart. */
const introduced = (person: Doc<"legislators">) =>
  `${person.name} (${person.party}-${person.state}, ${person.chamber === "house" ? "House" : "Senate"}, id ${person.who})`;

// How many of one member's votes are counted at once. A year in the House is under seven hundred.
const TALLIED = 1500;

/**
 * Who a name or an id means, and how their stored votes add up: all of them, or the newest 1,500
 * when there are more (`capped`). The `record` query takes the id this gives. When a name fits more
 * than one member, or none, says so in a sentence that lists who it could be.
 */
export const who = internalQuery({
  args: { member: v.string(), state: v.optional(v.string()) },
  returns: v.union(
    v.object({ ok: v.literal(false), problem: v.string() }),
    v.object({
      ok: v.literal(true),
      who: v.string(),
      votes: v.number(),
      capped: v.boolean(),
      tally: v.object({ yeas: v.number(), nays: v.number(), present: v.number(), notVoting: v.number(), other: v.number() }),
    }),
  ),
  handler: async (ctx, { member, state }) => {
    const asked = member.trim();
    // An id first: the one the House prints, or the Senate's own.
    const id = asked.toUpperCase();
    const byTheirId =
      (await personOf(ctx, id)) ??
      (await ctx.db
        .query("legislators")
        .withIndex("by_senateId", (q) => q.eq("senateId", id))
        .first());
    let person = byTheirId;
    if (!person) {
      const people = state
        ? await ctx.db
            .query("legislators")
            .withIndex("by_state_chamber", (q) => q.eq("state", state))
            .take(200)
        : await ctx.db.query("legislators").take(5000);
      const fitting = named(people, asked);
      const where = state ? ` from ${state}` : "";
      if (fitting.length === 0) {
        return { ok: false as const, problem: `No member of Congress${where} is called "${asked}" here. Call congress_members with a state for who sits for it, with their ids.` };
      }
      if (fitting.length > 1) {
        const some = fitting.slice(0, 8).map(introduced).join("; ");
        const more = fitting.length > 8 ? `, and ${fitting.length - 8} more` : "";
        return { ok: false as const, problem: `"${asked}" fits ${fitting.length} members${where}: ${some}${more}. Give the id, the whole name, or the state as well.` };
      }
      person = fitting[0];
    }
    // A senator first met in a vote file has their earliest votes under the Senate's id.
    const ids = person.senateId && person.senateId !== person.who ? [person.who, person.senateId] : [person.who];
    const theirs = await Promise.all(
      ids.map((each) =>
        ctx.db
          .query("ballots")
          .withIndex("by_who_at", (q) => q.eq("who", each))
          .order("desc")
          .take(TALLIED),
      ),
    );
    const newest = theirs
      .flat()
      .sort((a, b) => b.at - a.at)
      .slice(0, TALLIED);
    return { ok: true as const, who: person.who, votes: newest.length, capped: theirs.some((page) => page.length === TALLIED), tally: tally(newest.map((ballot) => ballot.vote)) };
  },
});
