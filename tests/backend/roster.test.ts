// A council's members on the day of a meeting, in the app: who the reader is handed, who gets a tab,
// how many seats the count is held against, and what the pages and the agents' tools list.
//
// A made-up council of four seats. Boone's last day is 10 March 2031 and Castro's first is 2 June
// 2031, so between them a seat stands empty.
import aggregateTest from "@convex-dev/aggregate/test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { register as registerMachines } from "@convex-dev/state-machines/test";
import { convexTest, type TestConvex } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { failedChecks } from "../../convex/flyers";
import schema from "../../convex/schema";

const modules = import.meta.glob("../../convex/**/*.ts");
type T = TestConvex<typeof schema>;

const person = (id: string, days: { from?: string; until?: string } = {}) => ({ id, name: `Robin ${id[0].toUpperCase()}${id.slice(1)}`, lastName: `${id[0].toUpperCase()}${id.slice(1)}`, ...days });
const harbor = (members: ReturnType<typeof person>[]) => ({ slug: "harbor", name: "Harbor City", state: "ME", body: "City Council", seats: 4, legistar: null, members });
const withDays = harbor([person("abel"), person("boone", { until: "2031-03-10" }), person("castro", { from: "2031-06-02" }), person("dunn")]);
const withoutDays = harbor([person("abel"), person("boone"), person("castro"), person("dunn")]);

function fresh(): T {
  const t = convexTest(schema, modules);
  registerMachines(t);
  aggregateTest.register(t, "tornTabs");
  rateLimiterTest.register(t);
  return t;
}

/** A meeting with one bill on its agenda. */
async function meeting(t: T, key: string, date: string): Promise<Id<"meetings">> {
  return await t.mutation(internal.meetings.saveMeeting, {
    city: "harbor",
    key,
    date,
    title: "City Council",
    durationMs: 3_600_000,
    sourceUrl: `https://harbor.test/meeting/${key}`,
    playerUrl: `https://harbor.test/recording/${key}`,
    agenda: [{ id: "line-1", order: 0, agendaNumber: null, fileNumber: "31-0001", title: "A bill for an ordinance setting fees for the municipal boat launch.", matterType: "Bill" }],
  });
}

/** One roll call on the bill, answered "aye" by each of `voters`, drafted, checked, given its audio and put up. */
async function putUp(t: T, meetingId: Id<"meetings">, key: string, voters: string[]): Promise<Id<"flyers">> {
  const span = { from: 0, to: 20, startMs: 60_000, endMs: 80_000 };
  const votes = voters.map((memberId, call) => ({
    memberId,
    vote: "aye",
    blankReason: null,
    call,
    nameAtMs: 60_000 + call * 2000,
    answerAtMs: 61_000 + call * 2000,
    answerEndMs: 61_500 + call * 2000,
    calledAs: memberId,
    heard: "Aye.",
    settledBy: "heard",
    exceptionEvidence: null,
  }));
  const decision = {
    rollCall: 0,
    kind: "decision",
    motion: "passage",
    motionText: "roll call on the bill.",
    items: [{ lineId: "line-1", fileNumber: "31-0001", how: "file-number" }],
    votes,
    tally: { ayes: votes.length, noes: 0, abstain: 0, excused: 0, absent: 0, blank: 0 },
    announcedAyes: null,
    announcedNoes: null,
    result: "passed",
    resultWords: "the bill passes",
    floor: { startMs: 30_000, endMs: 60_000 },
  };
  const reading = { rollCalls: [{ index: 0, kind: "vote", span, exceptions: [], calls: [], notCalled: [], problems: [] }], decisions: [decision], unlinked: [] };
  const [flyerId] = await t.mutation(internal.billposter.draft, { meetingId, json: JSON.stringify(reading), turns: [[]], disputes: [], words: 0, ms: 0 });
  await t.mutation(internal.billposter.check, { flyerId });
  const clips = [];
  for (const plan of await t.query(internal.tabs.clipsToCut, { key })) {
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["mp3"])));
    clips.push({ tabId: plan.tabId, storageId, ms: 12_340, answerOffsetMs: plan.answerOffsetMs, remarkOffsetMs: plan.remarkOffsetMs });
  }
  await t.mutation(internal.tabs.attachClips, { clips });
  await t.mutation(internal.billposter.staple, { meetingId });
  return flyerId;
}

/** Whose tabs a flyer has stored, by member id. */
const storedTabs = async (t: T, flyerId: Id<"flyers">) =>
  await t.run(async (ctx) => {
    const members = await ctx.db.query("members").collect();
    const tabs = await ctx.db
      .query("tabs")
      .withIndex("by_flyer", (q) => q.eq("flyerId", flyerId))
      .collect();
    return tabs.map((tab) => ({ id: tab._id, member: members.find((member) => member._id === tab.memberId)?.slug ?? "", vote: tab.vote })).sort((a, b) => a.member.localeCompare(b.member));
  });

describe("a council saved with the days its members were seated", () => {
  it("keeps the first and last day on each member, and takes off a day the list no longer gives", async () => {
    const t = fresh();
    await t.mutation(internal.meetings.saveCity, withDays);
    const days = async () => (await t.run((ctx) => ctx.db.query("members").collect())).map(({ slug, from, until }) => ({ slug, from, until })).sort((a, b) => a.slug.localeCompare(b.slug));
    expect(await days()).toEqual([
      { slug: "abel", from: undefined, until: undefined },
      { slug: "boone", from: undefined, until: "2031-03-10" },
      { slug: "castro", from: "2031-06-02", until: undefined },
      { slug: "dunn", from: undefined, until: undefined },
    ]);
    // The list is corrected: Boone is still seated after all.
    await t.mutation(internal.meetings.saveCity, harbor([person("abel"), person("boone"), person("castro", { from: "2031-06-02" }), person("dunn")]));
    expect((await days())[1]).toEqual({ slug: "boone", from: undefined, until: undefined });
    expect(await days()).toHaveLength(4);
  });
});

describe("a meeting on a day when a seat stood empty", () => {
  it("hands the reader the members seated that day, makes a tab for each of them and nobody else, and counts their seats", async () => {
    const t = fresh();
    await t.mutation(internal.meetings.saveCity, withDays);
    const meetingId = await meeting(t, "harbor-april", "2031-04-07");

    // The pipeline's material: the roster the reader is handed.
    const material = await t.query(internal.billposter.material, { meetingId });
    expect(material.roster.map((member) => member.id)).toEqual(["abel", "dunn"]);

    const flyerId = await putUp(t, meetingId, "harbor-april", ["abel", "dunn"]);
    expect((await storedTabs(t, flyerId)).map((tab) => tab.member)).toEqual(["abel", "dunn"]);

    // Two tabs for two members seated: the count adds up, though the council has four seats.
    const flyer = await t.run((ctx) => ctx.db.get("flyers", flyerId));
    expect(flyer?.state.kind).toBe("posted");
    expect(await t.run(async (ctx) => await failedChecks(ctx.db, (await ctx.db.get("flyers", flyerId))!))).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get("meetings", meetingId)))?.tabs).toBe(2);

    // The pole lists the members of that day and counts that day's seats.
    const pole = await t.query(api.poles.pole, { key: "harbor-april" });
    expect(pole?.members.map((member) => member.id)).toEqual(["abel", "dunn"]);
    expect(pole?.city.seats).toBe(2);
    expect(pole?.flyers[0].tabs.map((tab) => tab.memberId)).toEqual(["abel", "dunn"]);
    const street = await t.query(api.poles.street, {});
    expect(street.find((one) => one.key === "harbor-april")?.tabs).toBe(2);
  });

  it("has the member who left on the meetings of their days, and the one who came later on the meetings of theirs", async () => {
    const t = fresh();
    await t.mutation(internal.meetings.saveCity, withDays);
    const february = await meeting(t, "harbor-february", "2031-02-03");
    expect((await t.query(internal.billposter.material, { meetingId: february })).roster.map((member) => member.id)).toEqual(["abel", "boone", "dunn"]);
    const juneId = await meeting(t, "harbor-june", "2031-06-09");
    expect((await t.query(internal.billposter.material, { meetingId: juneId })).roster.map((member) => member.id)).toEqual(["abel", "castro", "dunn"]);
    await putUp(t, february, "harbor-february", ["abel", "boone", "dunn"]);
    await putUp(t, juneId, "harbor-june", ["abel", "castro", "dunn"]);

    expect((await t.query(api.poles.pole, { key: "harbor-february" }))?.members.map((member) => member.id)).toEqual(["abel", "boone", "dunn"]);
    expect((await t.query(api.poles.pole, { key: "harbor-june" }))?.members.map((member) => member.id)).toEqual(["abel", "castro", "dunn"]);

    // A member who has left is still found by name, with the votes of the days they were seated.
    const boone = await t.query(internal.poles.memberTabs, { city: "harbor", member: "Boone", limit: 10 });
    expect(boone.ok && { meetings: boone.meetings, total: boone.total, keys: boone.rows.map((row) => row.key) }).toEqual({ meetings: 1, total: 1, keys: ["harbor-february"] });
    const castro = await t.query(internal.poles.memberTabs, { city: "harbor", member: "castro", limit: 10 });
    expect(castro.ok && castro.rows.map((row) => row.key)).toEqual(["harbor-june"]);
    const abel = await t.query(internal.poles.memberTabs, { city: "harbor", member: "abel", limit: 10 });
    expect(abel.ok && abel.rows.map((row) => row.key).sort()).toEqual(["harbor-february", "harbor-june"]);
  });
});

describe("a meeting stored before members carried their days", () => {
  // Read with the council's list as it stood then: all four as if seated all along. Two of them were
  // not seated on the day, and each got a blank tab.
  async function storedWithTodaysList() {
    const t = fresh();
    await t.mutation(internal.meetings.saveCity, withoutDays);
    const meetingId = await meeting(t, "harbor-april", "2031-04-07");
    const flyerId = await putUp(t, meetingId, "harbor-april", ["abel", "dunn"]);
    return { t, meetingId, flyerId };
  }

  it("shows what it showed, as long as the list has no days", async () => {
    const { t, meetingId, flyerId } = await storedWithTodaysList();
    expect((await storedTabs(t, flyerId)).map((tab) => [tab.member, tab.vote])).toEqual([
      ["abel", "aye"],
      ["boone", null],
      ["castro", null],
      ["dunn", "aye"],
    ]);
    const pole = await t.query(api.poles.pole, { key: "harbor-april" });
    expect(pole?.members.map((member) => member.id)).toEqual(["abel", "boone", "castro", "dunn"]);
    expect(pole?.city.seats).toBe(4);
    expect(pole?.flyers[0].tabs).toHaveLength(4);
    expect((await t.run((ctx) => ctx.db.get("meetings", meetingId)))?.tabs).toBe(4);
    expect((await t.query(api.poles.street, {})).find((one) => one.key === "harbor-april")?.tabs).toBe(4);
  });

  it("stays valid once the list has days, and no longer shows the tabs of members who were not seated that day", async () => {
    const { t, flyerId } = await storedWithTodaysList();
    const before = await storedTabs(t, flyerId);
    await t.mutation(internal.meetings.saveCity, withDays);

    // Nothing stored was touched: the four tabs are still there.
    expect(await storedTabs(t, flyerId)).toEqual(before);

    // The pole lists the two members of that day, shows their two tabs, and counts two seats.
    const pole = await t.query(api.poles.pole, { key: "harbor-april" });
    expect(pole?.members.map((member) => member.id)).toEqual(["abel", "dunn"]);
    expect(pole?.city.seats).toBe(2);
    expect(pole?.flyers[0].tabs.map((tab) => [tab.memberId, tab.vote])).toEqual([
      ["abel", "aye"],
      ["dunn", "aye"],
    ]);
    expect((await t.query(api.poles.street, {})).find((one) => one.key === "harbor-april")?.tabs).toBe(2);

    // The flyer still passes its checks: two tabs for two members seated.
    expect(await t.run(async (ctx) => await failedChecks(ctx.db, (await ctx.db.get("flyers", flyerId))!))).toEqual([]);

    // A tab that was made for a member not seated that day has no page, by its id or by the member's name.
    const boonesTab = before.find((tab) => tab.member === "boone")!.id;
    expect(await t.query(api.poles.tab, { id: boonesTab })).toBeNull();
    const byName = await t.query(internal.poles.tabFor, { flyer: flyerId, member: "boone" });
    expect(byName.ok).toBe(false);
    expect(!byName.ok && byName.problem).toContain('No one member of this council matches "boone". Its members are: Robin Abel (abel), Robin Dunn (dunn).');
    // A tab of a member who was seated is as it was.
    const abelsTab = before.find((tab) => tab.member === "abel")!.id;
    expect((await t.query(api.poles.tab, { id: abelsTab }))?.city.seats).toBe(2);
    // And across meetings, the member who was not seated has no vote from that day.
    const castro = await t.query(internal.poles.memberTabs, { city: "harbor", member: "castro", limit: 10 });
    expect(castro.ok && { meetings: castro.meetings, total: castro.total }).toEqual({ meetings: 0, total: 0 });
  });
});
