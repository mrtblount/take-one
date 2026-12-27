// @vitest-environment edge-runtime
//
// Congress in the database, run against the chambers' own files: House roll call 383 of 2026, Senate
// vote 340 of 2026, the status file of the bill the House voted on, and five people from the public
// list of sitting members. The sites are never asked: where the hourly look is tested, each address
// is answered from one of those files.
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { billUrl, readBill } from "../../convex/rollcall/bill";
import { houseUrl, readHouse } from "../../convex/rollcall/house";
import { readPeople, rosterOf, type Known } from "../../convex/rollcall/people";
import { readSenate, senateListUrl, senateUrl } from "../../convex/rollcall/senate";
import schema from "../../convex/schema";
import bill6504 from "../fixtures/congress/BILLSTATUS-119hr6504.xml?raw";
import house26 from "../fixtures/congress/house-2026-026-cut.xml?raw";
import house383 from "../fixtures/congress/house-2026-383.xml?raw";
import notThere from "../fixtures/congress/house-2026-384-not-there.xml?raw";
import listed from "../fixtures/congress/legislators-current-cut.json";
import senate340 from "../fixtures/congress/senate-2026-340.xml?raw";
import senateList from "../fixtures/congress/senate-list-2026-cut.xml?raw";

const modules = import.meta.glob("../../convex/**/*.ts");
const MEMBERS = "https://unitedstates.github.io/congress-legislators/legislators-current.json";
const HOUSE_383 = houseUrl(2026, 383);
const SENATE_340 = senateUrl(2026, 340);
const BILL = billUrl("119-hr-6504")!;
const people = readPeople(listed);
const fresh = () => convexTest(schema, modules);
type Test = ReturnType<typeof fresh>;

/** Keeps a vote file the way the hourly look does, given who the database knows. */
async function keep(t: Test, chamber: "house" | "senate", file: string, url: string, known: Known[]) {
  const read = (chamber === "house" ? readHouse : readSenate)(file, url)!;
  return await t.mutation(internal.uscongress.keep, { rollCall: read.rollCall, ...rosterOf(known).place(chamber, read.cast) });
}

/** A deployment that knows the five listed members and has kept the two roll calls. */
async function withBothChambers() {
  const t = fresh();
  const known = await t.mutation(internal.uscongress.seat, { people });
  await keep(t, "house", house383, HOUSE_383, known);
  await keep(t, "senate", senate340, SENATE_340, known);
  return t;
}

const count = (t: Test, table: "rollCalls" | "ballots" | "legislators" | "bills") => t.run(async (ctx) => (await ctx.db.query(table).collect()).length);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("keeping a roll call", () => {
  it("writes the roll call, every member's vote, and a row for each member not on the list, in one go", async () => {
    const t = fresh();
    const known = await t.mutation(internal.uscongress.seat, { people });
    expect(await keep(t, "house", house383, HOUSE_383, known)).toEqual({ kept: true, owesBill: true });
    expect(await count(t, "rollCalls")).toBe(1);
    expect(await count(t, "ballots")).toBe(432);
    // Of the five listed members only DeGette votes in this roll call. The other 431 get a row from the vote file.
    expect(await count(t, "legislators")).toBe(5 + 431);
    const ballot = await t.run((ctx) => ctx.db.query("ballots").withIndex("by_who_at", (q) => q.eq("who", "D000197")).unique());
    expect(ballot).toMatchObject({ who: "D000197", state: "CO", chamber: "house", vote: "not-voting", at: Date.parse("2026-12-21T21:41:00Z") });
  });

  it("writes nothing the second time", async () => {
    const t = fresh();
    const known = await t.mutation(internal.uscongress.seat, { people });
    await keep(t, "house", house383, HOUSE_383, known);
    // The same file again, with the same strangers sent again.
    expect(await keep(t, "house", house383, HOUSE_383, known)).toEqual({ kept: false, owesBill: true });
    expect([await count(t, "rollCalls"), await count(t, "ballots"), await count(t, "legislators")]).toEqual([1, 432, 436]);
  });

  it("says a bill is owed until the bill is stored, and stores a bill once", async () => {
    const t = fresh();
    const bill = readBill(bill6504, "119-hr-6504", BILL);
    expect(await t.mutation(internal.uscongress.keepBill, { bill })).toBe("new");
    expect(await t.mutation(internal.uscongress.keepBill, { bill })).toBe("same");
    expect(await count(t, "bills")).toBe(1);
    expect(await keep(t, "house", house383, HOUSE_383, [])).toEqual({ kept: true, owesBill: false });
  });

  it("corrects a stored bill when its file says something new, and only then", async () => {
    const t = fresh();
    const bill = readBill(bill6504, "119-hr-6504", BILL);
    await t.mutation(internal.uscongress.keepBill, { bill });
    const signed = { ...bill, latestAction: { date: "2026-12-23", text: "Became Public Law No: 119-170." } };
    expect(await t.mutation(internal.uscongress.keepBill, { bill: signed })).toBe("changed");
    expect(await t.mutation(internal.uscongress.keepBill, { bill: signed })).toBe("same");
    const stored = await t.run((ctx) => ctx.db.query("bills").collect());
    expect(stored.map((row) => row.latestAction)).toEqual([{ date: "2026-12-23", text: "Became Public Law No: 119-170." }]);
  });
});

describe("a state's pole", () => {
  it("has the newest roll calls of both chambers, newest first, with how the state's members voted", async () => {
    const t = await withBothChambers();
    const pole = await t.query(api.uscongress.pole, { state: "CO" });
    expect(pole.map((rollCall) => rollCall.key)).toEqual(["house-2026-383", "senate-2026-340"]);

    const [house, senate] = pole;
    expect(house).toMatchObject({ question: "On Motion to Suspend the Rules and Concur in the Senate Amendments", passed: false, needs: "two thirds", yeas: 182, nays: 150, present: 0, notVoting: 100, addsUp: true });
    expect(house.said).toBe("The House did not agree to the Senate's changes to the Haiti Economic Lift Program Extension Act. It needed two thirds: 182 to 150.");
    expect(house.ballots.map((ballot) => `${ballot.name}: ${ballot.vote}`)).toEqual([
      "Boebert: yea",
      "Crank: yea",
      "Crow: nay",
      "Diana DeGette: not-voting",
      "Evans (CO): yea",
      "Hurd (CO): yea",
      "Neguse: nay",
      "Pettersen: nay",
    ]);
    // A member on the list comes with how to reach them. One who is not has only what the vote file printed.
    expect(house.ballots[3]).toEqual({
      who: "D000197",
      name: "Diana DeGette",
      lastName: "DeGette",
      party: "D",
      state: "CO",
      chamber: "house",
      district: 1,
      phone: "202-225-4431",
      office: "2111 Rayburn House Office Building Washington DC 20515-0601",
      seated: true,
      vote: "not-voting",
    });
    expect(house.ballots[0]).toEqual({ who: "B000825", name: "Boebert", lastName: "Boebert", party: "R", state: "CO", chamber: "house", district: null, phone: null, office: null, seated: false, vote: "yea" });

    expect(senate.said).toBe(
      "The Senate did not end debate on taking up S. 4784 (An original bill to authorize appropriations for fiscal year 2027 for military activities of the Department of Defense, for military…). It needed three fifths: 56 to 42.",
    );
    // The Senate's file knows Bennet as S330. His ballot carries the id the list of members uses.
    expect(senate.ballots.map((ballot) => [ballot.who, ballot.name, ballot.seated, ballot.vote])).toEqual([
      ["B001267", "Michael F. Bennet", true, "nay"],
      ["S408", "John Hickenlooper", false, "nay"],
    ]);
  });

  it("pages back in time, and takes a state in small letters", async () => {
    const t = await withBothChambers();
    expect((await t.query(api.uscongress.pole, { state: "CO", limit: 1 })).map((rollCall) => rollCall.key)).toEqual(["house-2026-383"]);
    const older = await t.query(api.uscongress.pole, { state: "co", before: Date.parse("2026-12-21T21:41:00Z") });
    expect(older.map((rollCall) => rollCall.key)).toEqual(["senate-2026-340"]);
    expect(older[0].ballots).toHaveLength(2);
    // A limit out of range is brought back into it.
    expect(await t.query(api.uscongress.pole, { state: "CO", limit: 500 })).toHaveLength(2);
    expect(await t.query(api.uscongress.pole, { state: "CO", limit: -3 })).toHaveLength(1);
  });

  it("never ends a page between two roll calls held in the same minute", async () => {
    // As on December 20, 2026, when the Senate printed the same minute for votes 334 and 335.
    const t = await withBothChambers();
    const { rollCall, cast } = readSenate(senate340, SENATE_340)!;
    const twin = { rollCall: { ...rollCall, key: "senate-2026-341", number: 341 }, ...rosterOf(people).place("senate", cast) };
    await t.mutation(internal.uscongress.keep, twin);

    const first = await t.query(api.uscongress.pole, { state: "CO", limit: 2 });
    expect(first.map((each) => each.key)).toEqual(["house-2026-383", "senate-2026-341", "senate-2026-340"]);
    expect(await t.query(api.uscongress.pole, { state: "CO", limit: 2, before: first[2].at })).toEqual([]);
    // The same for one member's record: asking for one vote gives both votes of that minute.
    const record = await t.query(api.uscongress.record, { who: "B001267", limit: 1 });
    expect(record?.ballots.map((ballot) => ballot.rollCall.key)).toEqual(["senate-2026-341", "senate-2026-340"]);
    expect((await t.query(api.uscongress.record, { who: "B001267", limit: 1, before: record!.ballots[1].at }))?.ballots).toEqual([]);
  });

  it("shows the roll calls with nobody under them for a place with no members", async () => {
    const t = await withBothChambers();
    const pole = await t.query(api.uscongress.pole, { state: "ZZ" });
    expect(pole.map((rollCall) => rollCall.ballots)).toEqual([[], []]);
  });

  it("does not cut a state's name down to another state's two letters", async () => {
    const t = await withBothChambers();
    // "Connecticut" starts with CO, which is Colorado.
    const pole = await t.query(api.uscongress.pole, { state: "Connecticut" });
    expect(pole.map((rollCall) => rollCall.ballots)).toEqual([[], []]);
  });

  it("puts Puerto Rico's Resident Commissioner on Puerto Rico's pole, though the House's file prints XX for his state", async () => {
    const t = fresh();
    const known = await t.mutation(internal.uscongress.seat, { people });
    await keep(t, "house", house26, houseUrl(2026, 26), known);
    const [rollCall] = await t.query(api.uscongress.pole, { state: "PR" });
    expect(rollCall.ballots).toEqual([expect.objectContaining({ who: "H001103", name: "Pablo José Hernández", state: "PR", district: 0, vote: "not-voting" })]);
    // The cut file's ten votes do not come to its printed totals, and the roll call says so.
    expect(rollCall.addsUp).toBe(false);
  });
});

describe("one roll call", () => {
  it("comes with every vote, and with its bill once the bill is stored", async () => {
    const t = await withBothChambers();
    const before = await t.query(api.uscongress.rollCall, { key: "house-2026-383" });
    expect(before?.bill).toBeNull();
    expect(before?.ballots).toHaveLength(432);
    expect(before?.rollCall).toMatchObject({ key: "house-2026-383", measure: "H.R. 6504", sourceUrl: HOUSE_383 });

    await t.mutation(internal.uscongress.keepBill, { bill: readBill(bill6504, "119-hr-6504", BILL) });
    const after = await t.query(api.uscongress.rollCall, { key: "house-2026-383" });
    expect(after?.bill).toMatchObject({ key: "119-hr-6504", policyArea: "Foreign Trade and International Finance", subjects: ["Caribbean area", "Haiti", "Tariffs"], summaryAsOf: "2025-12-30" });
    expect(after?.bill).not.toHaveProperty("searchText");
    expect(await t.query(api.uscongress.rollCall, { key: "house-2026-999" })).toBeNull();
  });

  it("can be found through its bill's words", async () => {
    const t = await withBothChambers();
    await t.mutation(internal.uscongress.keepBill, { bill: readBill(bill6504, "119-hr-6504", BILL) });
    const found = await t.run((ctx) => ctx.db.query("bills").withSearchIndex("words", (q) => q.search("searchText", "Haiti")).take(5));
    expect(found.map((bill) => bill.key)).toEqual(["119-hr-6504"]);
  });
});

describe("one member's record", () => {
  it("has the member and their votes, newest first, each with its roll call", async () => {
    const t = await withBothChambers();
    const record = await t.query(api.uscongress.record, { who: "D000197" });
    expect(record?.member).toMatchObject({ who: "D000197", name: "Diana DeGette", chamber: "house", state: "CO", district: 1, seated: true });
    expect(record?.ballots.map((ballot) => [ballot.rollCall.key, ballot.vote])).toEqual([["house-2026-383", "not-voting"]]);
    expect(record?.ballots[0].rollCall.said).toContain("Haiti Economic Lift Program Extension Act");
    expect(await t.query(api.uscongress.record, { who: "D000197", before: Date.parse("2026-12-21T21:41:00Z") })).toMatchObject({ ballots: [] });
    expect(await t.query(api.uscongress.record, { who: "nobody" })).toBeNull();
  });

  it("keeps a senator's record whole when the list of members catches up with them", async () => {
    // The vote arrives first: nobody is on the list yet, so Bennet is known only by the Senate's id.
    const t = fresh();
    await keep(t, "senate", senate340, SENATE_340, []);
    expect(await t.query(api.uscongress.record, { who: "S330" })).toMatchObject({ member: { who: "S330", name: "Michael Bennet", seated: false } });
    expect(await count(t, "legislators")).toBe(100);

    // Then the list has him. The same row takes the list's id and details: no second row for him, or for
    // the two other listed senators who voted. Only the two listed members of the House are new.
    await t.mutation(internal.uscongress.seat, { people });
    expect(await count(t, "legislators")).toBe(100 + 2);
    const record = await t.query(api.uscongress.record, { who: "B001267" });
    expect(record?.member).toMatchObject({ who: "B001267", senateId: "S330", name: "Michael F. Bennet", seated: true, phone: "202-224-5852" });
    expect(record?.ballots.map((ballot) => [ballot.rollCall.key, ballot.vote])).toEqual([["senate-2026-340", "nay"]]);
    expect(await t.query(api.uscongress.record, { who: "S330" })).toBeNull();
    const [onPole] = await t.query(api.uscongress.pole, { state: "CO" });
    expect(onPole.ballots[0]).toMatchObject({ name: "Michael F. Bennet", seated: true, vote: "nay" });
  });
});

describe("the members' table", () => {
  it("counts who is seated for each state and territory", async () => {
    const t = await withBothChambers();
    const states = await t.query(api.uscongress.states, {});
    // Only the five listed members are seated. Everybody made from a vote file is not.
    expect(states).toEqual([
      { state: "CO", senators: 1, representatives: 1 },
      { state: "OH", senators: 1, representatives: 0 },
      { state: "OK", senators: 1, representatives: 0 },
      { state: "PR", senators: 0, representatives: 1 },
    ]);
  });

  it("marks somebody who has left the list as not seated, and keeps their row and their votes", async () => {
    const t = await withBothChambers();
    await t.mutation(internal.uscongress.seat, { people: people.filter((person) => person.who !== "D000197") });
    const record = await t.query(api.uscongress.record, { who: "D000197" });
    expect(record?.member.seated).toBe(false);
    expect(record?.ballots).toHaveLength(1);
    // A file that is not the list changes nobody.
    await t.mutation(internal.uscongress.seat, { people: [] });
    expect((await t.query(api.uscongress.record, { who: "B001267" }))?.member.seated).toBe(true);
  });

  it("says how far each chamber's record goes", async () => {
    const t = await withBothChambers();
    expect(await t.query(api.uscongress.newest, {})).toEqual({
      house: { key: "house-2026-383", date: "2026-12-21", number: 383 },
      senate: { key: "senate-2026-340", date: "2026-12-20", number: 340 },
    });
    expect(await fresh().query(api.uscongress.newest, {})).toEqual({ house: null, senate: null });
  });
});

describe("counting the stored record again", () => {
  it("finds every roll call adding up, and names the bills still owed", async () => {
    const t = await withBothChambers();
    expect(await t.action(internal.uscongress.audit, {})).toEqual({
      rollCalls: { house: 1, senate: 1 },
      ballots: 532,
      kinds: { "house passage": 1, "senate procedure": 1 },
      notAddingUp: [],
      recountDiffers: [],
      billsStored: 0,
      billsOwed: ["119-hr-6504", "119-s-4784"],
      // The five listed members, and everybody else who voted in the two roll calls.
      members: { seated: { house: 2, senate: 3 }, notSeated: { house: 431, senate: 97 } },
    });
    await t.mutation(internal.uscongress.keepBill, { bill: readBill(bill6504, "119-hr-6504", BILL) });
    expect(await t.action(internal.uscongress.audit, {})).toMatchObject({ billsStored: 1, billsOwed: ["119-s-4784"] });
  });

  it("notices a vote changed behind its back", async () => {
    const t = await withBothChambers();
    await t.run(async (ctx) => {
      const ballot = await ctx.db.query("ballots").withIndex("by_who_at", (q) => q.eq("who", "B001267")).unique();
      await ctx.db.patch(ballot!._id, { vote: "yea" });
    });
    expect((await t.action(internal.uscongress.audit, {})).recountDiffers).toEqual(["senate-2026-340"]);
  });
});

// These wait on the real pauses between two requests to one site, so they get more than the usual five
// seconds: on a busy machine the pauses alone can use that up.
describe("the hourly look", { timeout: 30_000 }, () => {
  /** Answers each address from a file, "not found" for anything else, and remembers what was asked. */
  function sites(files: Record<string, string | number>) {
    const asked: string[] = [];
    const agents = new Set<string | null>();
    const gaps: number[] = [];
    const lastAsked = new Map<string, number>();
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      asked.push(url);
      agents.add(new Headers(init?.headers).get("User-Agent"));
      // How long since the same site was last asked, on a clock the test does not set.
      const host = new URL(url).host;
      const before = lastAsked.get(host);
      if (before !== undefined) gaps.push(performance.now() - before);
      lastAsked.set(host, performance.now());
      const answer = files[url];
      if (typeof answer === "number") return Promise.resolve(new Response("Slow down.", { status: answer }));
      return Promise.resolve(answer === undefined ? new Response("Not found.", { status: 404 }) : new Response(answer, { status: 200 }));
    });
    return { asked, agents, gaps };
  }

  /** A deployment on December 27, 2026 whose record stops one roll call short in each chamber. */
  async function oneBehind() {
    // Only the date is set. The clock still runs, so the pauses between requests are real ones.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-27T12:00:00Z"), shouldAdvanceTime: true });
    const t = fresh();
    const house = readHouse(house383, HOUSE_383)!.rollCall;
    const senate = readSenate(senate340, SENATE_340)!.rollCall;
    await t.run(async (ctx) => {
      await ctx.db.insert("rollCalls", { ...house, key: "house-2026-382", number: 382, measure: null, billKey: null });
      await ctx.db.insert("rollCalls", { ...senate, key: "senate-2026-339", number: 339, measure: null, billKey: null });
    });
    return t;
  }

  const world = {
    [MEMBERS]: JSON.stringify(listed),
    [HOUSE_383]: house383,
    [houseUrl(2026, 384)]: notThere,
    [senateListUrl(2026)]: senateList,
    [SENATE_340]: senate340,
    [BILL]: bill6504,
  };
  const watch = (t: Test) => t.run((ctx) => ctx.db.query("congressWatch").first());

  it("reads the members, keeps what each chamber has published since, and brings in the bill", async () => {
    const t = await oneBehind();
    const { asked, agents, gaps } = sites(world);
    expect(await t.mutation(internal.uscongress.hourly, {})).toBe(true);
    await t.finishAllScheduledFunctions(() => {});

    expect(asked).toEqual([
      MEMBERS,
      HOUSE_383,
      BILL,
      // The House has no list: the next number is asked for, and the Clerk's note says it is not there yet.
      houseUrl(2026, 384),
      senateListUrl(2026),
      SENATE_340,
      // The Senate's bill has no file here. The roll call is kept all the same.
      billUrl("119-s-4784"),
    ]);
    expect([...agents]).toEqual(["civic-meeting-reader/0.1"]);
    // Three sites were asked twice. Each time there was a pause of at least 300 ms in between.
    expect(gaps).toHaveLength(3);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(300);
    expect(await t.query(api.uscongress.newest, {})).toMatchObject({ house: { number: 383 }, senate: { number: 340 } });
    expect([await count(t, "ballots"), await count(t, "bills")]).toEqual([532, 1]);
    expect(await watch(t)).toMatchObject({ runs: 1, requests: 7, kept: 2, ballots: 532, bills: 1, billsMissing: 1, stopped: null, busyUntil: 0 });
    expect((await watch(t))?.membersReadAt).toBeGreaterThanOrEqual(Date.parse("2026-12-27T12:00:00Z"));
    expect((await t.query(api.uscongress.pole, { state: "CO" }))[0].ballots[3]).toMatchObject({ name: "Diana DeGette", seated: true });
  });

  it("asks again the next hour only for what is new, and for the bill that was not there", async () => {
    const t = await oneBehind();
    sites(world);
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});

    const { asked } = sites(world);
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    // The members were read today already, and nothing is kept twice.
    expect(asked).toEqual([billUrl("119-s-4784"), houseUrl(2026, 384), senateListUrl(2026)]);
    expect([await count(t, "rollCalls"), await count(t, "ballots")]).toEqual([4, 532]);
    expect(await watch(t)).toMatchObject({ runs: 2, requests: 10, kept: 2, billsMissing: 2 });
  });

  it("reads the members and the bills on recent roll calls again the next day", async () => {
    const t = await oneBehind();
    sites(world);
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});

    // A day and an hour later the bill's file has a new latest action, and a member's office has a new phone.
    vi.setSystemTime(Date.parse("2026-12-28T13:00:00Z"));
    const changed = {
      ...world,
      // The same words are in the bill's list of actions too, so every copy is changed.
      [BILL]: bill6504.replaceAll("On motion that the House suspend the rules and agree to the Senate amendments Failed by the Yeas and Nays: (2/3 required): 182 - 150 (Roll no. 383).", "Motion to reconsider laid on the table."),
      [MEMBERS]: JSON.stringify(listed).replaceAll("202-225-4431", "202-225-0000"),
    };
    const { asked } = sites(changed);
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    expect(asked).toEqual([MEMBERS, BILL, billUrl("119-s-4784"), houseUrl(2026, 384), senateListUrl(2026)]);
    expect((await t.query(api.uscongress.rollCall, { key: "house-2026-383" }))?.bill?.latestAction).toEqual({ date: "2026-12-21", text: "Motion to reconsider laid on the table." });
    expect((await t.query(api.uscongress.record, { who: "D000197" }))?.member.phone).toBe("202-225-0000");
    // No roll call and no vote was written again.
    expect([await count(t, "rollCalls"), await count(t, "ballots"), await count(t, "bills")]).toEqual([4, 532, 1]);
  });

  it("goes on with who it knows when the list of members is not there", async () => {
    const t = await oneBehind();
    const { [MEMBERS]: _gone, ...withoutList } = world;
    sites(withoutList);
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    expect(await watch(t)).toMatchObject({ kept: 2, stopped: null, membersReadAt: 0 });
    // Everybody is known only from the vote files for now.
    expect((await t.query(api.uscongress.pole, { state: "CO" }))[0].ballots[3]).toMatchObject({ who: "D000197", name: "DeGette", seated: false });

    // The next hour the list is back: it is read, and the same people take their details from it.
    const { asked } = sites(world);
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    expect(asked[0]).toBe(MEMBERS);
    expect((await t.query(api.uscongress.pole, { state: "CO" }))[0].ballots[3]).toMatchObject({ who: "D000197", name: "Diana DeGette", seated: true });
    const senate = (await t.query(api.uscongress.pole, { state: "CO" })).find((rollCall) => rollCall.key === "senate-2026-340");
    // His ballot keeps the Senate's id it was written with, and is still joined to him.
    expect(senate?.ballots[0]).toMatchObject({ who: "S330", name: "Michael F. Bennet", seated: true });
    expect((await t.query(api.uscongress.record, { who: "B001267" }))?.ballots.map((ballot) => ballot.rollCall.key)).toEqual(["senate-2026-340"]);
  });

  it("stops the run when a site says to slow down, and picks up the next hour", async () => {
    const t = await oneBehind();
    const { asked } = sites({ ...world, [HOUSE_383]: 429 });
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    // Nothing after the refusal: the Senate is not asked either.
    expect(asked).toEqual([MEMBERS, HOUSE_383]);
    expect(await watch(t)).toMatchObject({ kept: 0, busyUntil: 0, stopped: "clerk.house.gov answered 429 for https://clerk.house.gov/evs/2026/roll383.xml." });
    expect(await count(t, "rollCalls")).toBe(2);

    sites(world);
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    expect(await watch(t)).toMatchObject({ kept: 2, stopped: null });
  });

  it("keeps nothing from a file that is some other roll call", async () => {
    const t = await oneBehind();
    // The Senate's address for vote 340 answers with a different vote.
    sites({ ...world, [SENATE_340]: senate340.replace("<vote_number>340</vote_number>", "<vote_number>341</vote_number>") });
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    expect(await watch(t)).toMatchObject({ kept: 1, stopped: `${SENATE_340} is not roll call 340 of 2026.` });
    expect(await t.query(api.uscongress.newest, {})).toMatchObject({ house: { number: 383 }, senate: { number: 339 } });
  });

  it("lets a House file that makes no sense hold up the House only", async () => {
    const t = await oneBehind();
    const { asked } = sites({ ...world, [HOUSE_383]: house383.replace(/ time-etz="[^"]*"/, "") });
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    // The Senate is still asked, and its roll call kept.
    expect(asked).toEqual([MEMBERS, HOUSE_383, senateListUrl(2026), SENATE_340, billUrl("119-s-4784")]);
    expect(await watch(t)).toMatchObject({ kept: 1, busyUntil: 0, stopped: "A House roll call has no number, date or time." });
    expect(await t.query(api.uscongress.newest, {})).toMatchObject({ house: { number: 382 }, senate: { number: 340 } });

    // When the file is right again, the House carries on from where it was.
    sites(world);
    await t.mutation(internal.uscongress.hourly, {});
    await t.finishAllScheduledFunctions(() => {});
    expect(await t.query(api.uscongress.newest, {})).toMatchObject({ house: { number: 383 }, senate: { number: 340 } });
    expect(await watch(t)).toMatchObject({ kept: 2, stopped: null });
  });

  it("does not start a second look while one is under way", async () => {
    const t = await oneBehind();
    const { asked } = sites(world);
    expect(await t.mutation(internal.uscongress.hourly, {})).toBe(true);
    expect(await t.mutation(internal.uscongress.hourly, {})).toBe(false);
    await t.finishAllScheduledFunctions(() => {});
    expect(asked.filter((url) => url === HOUSE_383)).toHaveLength(1);
    // Once it has finished, the next hour's look may start.
    expect(await t.mutation(internal.uscongress.hourly, {})).toBe(true);
    await t.finishAllScheduledFunctions(() => {});
  });
});
