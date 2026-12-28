// What the MCP tests ask about. A small street: two councils and three meetings, put up the way the
// app puts a meeting up (the same internal functions, in the same order), so the tools are asked
// about real rows. And Congress, kept from the chambers' own files the way the hourly look keeps it.
//
// Denver, 14 December: the vote on the raises as it was heard, with one answer left blank and one that
// the clerk's record has differently, and three items passed on one roll call.
// Denver, 7 December: a bill that failed, and one the clerk's record says was not adopted (taken down).
// Pittsburgh, 9 December: still going up. One flyer is posted and the meeting is not finished.
// Congress: House roll call 383 and Senate vote 340 of 2026 with every member's vote, the status file
// of the bill the House voted on, and five people from the public list of sitting members.
import actionCacheTest from "@convex-dev/action-cache/test";
import aggregateTest from "@convex-dev/aggregate/test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { register as registerMachines } from "@convex-dev/state-machines/test";
import { convexTest, type TestConvex } from "convex-test";
import { internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { billUrl, readBill } from "../../convex/rollcall/bill";
import { houseUrl, readHouse } from "../../convex/rollcall/house";
import { readPeople, rosterOf } from "../../convex/rollcall/people";
import { readSenate, senateUrl } from "../../convex/rollcall/senate";
import schema from "../../convex/schema";
import cities from "../../data/cities.json";
import bill6504 from "../fixtures/congress/BILLSTATUS-119hr6504.xml?raw";
import house383 from "../fixtures/congress/house-2026-383.xml?raw";
import listed from "../fixtures/congress/legislators-current-cut.json";
import senate340 from "../fixtures/congress/senate-2026-340.xml?raw";
import excerpt from "../fixtures/denver-13100-item-26-1762.json";

const modules = import.meta.glob("../../convex/**/*.ts");
const words = (excerpt as { words: { w: string; s: number; e: number }[] }).words;
const at = (h: number, m: number, s: number) => ((h * 60 + m) * 60 + s) * 1000;
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const CHUNK = 600_000;

export const SITE = "https://take-one.test";
export const GILMORE_SAID = "it is my vote and I'm in this role to say no to this gross increase of salary.";
export const BLANK_WHY = "The answer could not be made out.";
export const HEARD_TWO_WAYS = "One speech model wrote “Aye” for this answer. Another wrote “Nay”.";
export const PAVING =
  "A resolution approving a proposed Agreement between the City and County of Denver and Acme Paving, Inc. to resurface arterial streets in Council Districts 3, 7 and 9, and to rebuild curb ramps along the way.";

// The clerk's roll call, as the transcript spells each name, with the member it is.
const CALLED: [string, string][] = [
  ["Flynn", "flynn"], ["Hines", "hinds"], ["Cashman", "kashmann"], ["Torres", "torres"], ["Avitrez", "alvidrez"],
  ["Gilmore", "gilmore"], ["Gonzalez Gutierrez", "gonzales-gutierrez"], ["Lewis", "lewis"], ["Mejia", "mejia"],
  ["Sandoval", "sandoval"], ["Sawyer", "sawyer"], ["Watson", "watson"], ["Romero Campbell", "romero-campbell"],
];
// Who held the floor, from the chair's cues in the transcript.
const TURNS = [
  { member: "sawyer", startMs: at(0, 48, 58), endMs: at(0, 52, 40) },
  { member: "gilmore", startMs: at(0, 52, 43), endMs: at(0, 57, 36) },
];

type Heard = ReturnType<typeof rollCall>["votes"][number];

/** The roll call in the excerpt, read off the words themselves: each name the clerk calls, and the answer after it. */
function rollCall() {
  let cursor = words.findIndex((word) => word.s >= at(1, 0, 44));
  const votes = CALLED.map(([name, memberId], call) => {
    const tokens = name.split(" ").map(plain);
    while (!tokens.every((token, i) => plain(words[cursor + i].w) === token)) cursor++;
    const answer = cursor + tokens.length;
    const entry = {
      memberId, vote: (plain(words[answer].w) === "aye" ? "aye" : "no") as "aye" | "no" | null, blankReason: null as string | null, call,
      nameAtMs: words[cursor].s, answerAtMs: words[answer].s, answerEndMs: words[answer].e, calledAs: name, heard: words[answer].w,
      settledBy: "heard" as "heard" | null, exceptionEvidence: null,
    };
    cursor = answer + 1;
    return entry;
  });
  const first = words.findIndex((word) => word.s === votes[0].nameAtMs);
  return { votes, span: { from: first, to: cursor, startMs: words[first].s, endMs: words[cursor - 1].e } };
}

/** One decision of a reading: a vote on these agenda lines, with these answers. */
function decision(votes: Heard[], lines: [string, string][], over: Record<string, unknown> = {}) {
  const ayes = votes.filter((vote) => vote.vote === "aye").length;
  const noes = votes.filter((vote) => vote.vote === "no").length;
  return {
    rollCall: 0, kind: "decision", motion: "passage", motionText: "roll call on the bill.",
    items: lines.map(([lineId, fileNumber]) => ({ lineId, fileNumber, how: "file-number" })),
    votes, tally: { ayes, noes, abstain: 0, excused: 0, absent: 0, blank: votes.length - ayes - noes },
    announcedAyes: null, announcedNoes: null, result: ayes > noes ? "passed" : "failed", resultWords: null,
    floor: { startMs: at(0, 46, 30), endMs: votes[0].nameAtMs },
    ...over,
  };
}

type T = TestConvex<typeof schema>;

/** Adds a meeting with its agenda, and the excerpt's words when its flyers quote anybody. */
async function meeting(t: T, city: string, key: string, date: string, agenda: [string, string, string][], heard: boolean) {
  const meetingId: Id<"meetings"> = await t.mutation(internal.meetings.saveMeeting, {
    city, key, date, title: "City Council", durationMs: 13_607_000,
    sourceUrl: `https://${city}.legistar.com/MeetingDetail.aspx?LEGID=${key.split("-")[1]}`, playerUrl: `https://${city}.granicus.com/player/clip/20606`,
    agenda: agenda.map(([id, fileNumber, title], order) => ({ id, order, agendaNumber: null, fileNumber, title, matterType: "Bill" })),
  });
  if (heard) {
    for (let index = Math.floor(words[0].s / CHUNK); index <= Math.floor(words[words.length - 1].s / CHUNK); index++) {
      const chunk = words.filter((word) => Math.floor(word.s / CHUNK) === index);
      await t.mutation(internal.transcripts.saveChunk, { meetingKey: key, index, offsetMs: index * CHUNK, text: "", words: chunk, model: "test" });
    }
  }
  return meetingId;
}

/** Drafts a meeting's flyers from a reading. Returns their ids in the order they hang. */
async function draft(t: T, meetingId: Id<"meetings">, span: ReturnType<typeof rollCall>["span"], decisions: unknown[], disputes: { rollCallAtMs: number; member: string; note: string }[] = []) {
  const reading = { rollCalls: [{ index: 0, kind: "vote", span, exceptions: [], calls: [], notCalled: [], problems: [] }], decisions, unlinked: [] };
  return await t.mutation(internal.billposter.draft, {
    meetingId, json: JSON.stringify(reading), turns: decisions.map((_, index) => (index === 0 ? TURNS : [])), disputes, words: words.length, ms: 0,
  });
}

/** Gives every tab that needs one a clip, as the cutting room would. A flyer goes up when its last clip arrives. */
async function cutEveryClip(t: T, key: string) {
  const todo = await t.query(internal.tabs.clipsToCut, { key });
  const clips = [];
  for (const plan of todo) {
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["mp3"])));
    clips.push({ tabId: plan.tabId, storageId, ms: 12_340, answerOffsetMs: plan.answerOffsetMs, remarkOffsetMs: plan.remarkOffsetMs });
  }
  return await t.mutation(internal.tabs.attachClips, { clips });
}

export const HOUSE_383 = houseUrl(2026, 383);
export const SENATE_340 = senateUrl(2026, 340);
export const BILL_6504 = billUrl("119-hr-6504")!;
/** The two vote files as read, for a test that needs to know who is in them. */
export const inTheFiles = { house: readHouse(house383, HOUSE_383)!, senate: readSenate(senate340, SENATE_340)! };

/** Keeps the two roll calls, the listed members and the House bill, the way the hourly look does. */
async function congress(t: T) {
  const known = await t.mutation(internal.uscongress.seat, { people: readPeople(listed) });
  for (const chamber of ["house", "senate"] as const) {
    const { rollCall, cast } = inTheFiles[chamber];
    await t.mutation(internal.uscongress.keep, { rollCall, ...rosterOf(known).place(chamber, cast) });
  }
  await t.mutation(internal.uscongress.keepBill, { bill: readBill(bill6504, "119-hr-6504", BILL_6504) });
}

/** The street and the Congress record the tests ask about. */
export async function seeded() {
  const t = convexTest(schema, modules);
  registerMachines(t);
  aggregateTest.register(t, "tornTabs");
  rateLimiterTest.register(t);
  actionCacheTest.register(t);
  for (const slug of ["denver", "pittsburgh"]) await t.mutation(internal.meetings.saveCity, cities.find((city) => city.slug === slug)!);
  const roll = rollCall();
  const tabOf = async (flyerId: Id<"flyers">, slug: string) =>
    await t.run(async (ctx) => {
      const members = await ctx.db.query("members").collect();
      const tabs = await ctx.db.query("tabs").withIndex("by_flyer", (q) => q.eq("flyerId", flyerId)).collect();
      return tabs.find((tab) => tab.memberId === members.find((member) => member.slug === slug)!._id)!;
    });

  // Denver, 14 December. Torres's answer is left blank, and the three consent items share the roll call.
  const december14 = await meeting(t, "denver", "denver-13100", "2026-12-14", [
    ["line-1762", "26-1762", "A bill for an ordinance concerning the salaries of appointed Charter officers, with a one-time adjustment effective January 1, 2027."],
    ["line-1801", "26-1801", PAVING],
    ["line-1802", "26-1802", "A resolution approving a proposed Second Amendatory Agreement for library roof repairs."],
    ["line-1803", "26-1803", "A resolution approving the purchase of snow removal equipment."],
  ], true);
  const asHeard = roll.votes.map((vote) => (vote.memberId === "torres" ? { ...vote, vote: null, blankReason: BLANK_WHY, settledBy: null } : vote));
  const [raises, consent] = await draft(t, december14, roll.span, [
    decision(asHeard, [["line-1762", "26-1762"]], { announcedAyes: 8, resultWords: "has been ordered published" }),
    decision(roll.votes.map((vote) => ({ ...vote, vote: "aye" as const })), [["line-1801", "26-1801"], ["line-1802", "26-1802"], ["line-1803", "26-1803"]], { kind: "together", announcedAyes: 13, resultWords: "have been adopted" }),
  ], [{ rollCallAtMs: roll.span.startMs, member: "watson", note: HEARD_TWO_WAYS }]);
  await t.mutation(internal.billposter.saveWords, {
    flyerId: raises, headline: "Raises for the mayor's appointees", gist: "Raises pay for appointed city officers.", stage: "First reading",
    quotes: [{ member: "gilmore", quote: GILMORE_SAID }],
  });
  for (const flyerId of [raises, consent]) await t.mutation(internal.billposter.check, { flyerId });
  await cutEveryClip(t, "denver-13100");
  await t.mutation(internal.billposter.staple, { meetingId: december14 });
  // The clerk's own record of the raises: the same as the tabs, except that it has Flynn absent, and has a vote for Torres.
  const clerkHas = (slug: string, vote: string | null) => (slug === "flynn" ? "absent" : slug === "torres" ? "aye" : vote) as "aye" | "no" | "absent";
  await t.mutation(internal.meetings.saveClerkRows, {
    key: "denver-13100",
    rows: [{ rowId: "row-1", fileNumber: "26-1762", sequence: 1, action: "ordered published", passed: true, votes: asHeard.map((vote) => ({ member: vote.memberId, vote: clerkHas(vote.memberId, vote.vote) })) }],
  });
  const compared = await t.mutation(internal.meetings.compareWithClerk, { key: "denver-13100" });

  // Denver, 7 December. The zoning bill fails 5 to 8. The clerk's record says the fee bill was not adopted, so it comes down.
  const december7 = await meeting(t, "denver", "denver-13112", "2026-12-07", [
    ["line-1699", "26-1699", "A bill for an ordinance amending the zoning code to allow accessory dwelling units."],
    ["line-1700", "26-1700", "A bill for an ordinance setting permit fees for sidewalk cafes."],
  ], false);
  const turned = roll.votes.map((vote) => ({ ...vote, vote: vote.vote === "aye" ? ("no" as const) : ("aye" as const) }));
  const [zoning, fees] = await draft(t, december7, roll.span, [
    decision(turned, [["line-1699", "26-1699"]], { resultWords: "the bill fails" }),
    decision(roll.votes.map((vote) => ({ ...vote, vote: "aye" as const })), [["line-1700", "26-1700"]], { resultWords: "has been ordered published" }),
  ]);
  for (const flyerId of [zoning, fees]) await t.mutation(internal.billposter.check, { flyerId });
  await cutEveryClip(t, "denver-13112");
  await t.mutation(internal.billposter.staple, { meetingId: december7 });
  await t.mutation(internal.meetings.saveClerkRows, {
    key: "denver-13112",
    rows: [{ rowId: "row-2", fileNumber: "26-1700", sequence: 1, action: "Not Adopted", passed: true, votes: roll.votes.map((vote) => ({ member: vote.memberId, vote: "aye" as const })) }],
  });
  await t.mutation(internal.meetings.compareWithClerk, { key: "denver-13112" });

  // Pittsburgh, 9 December: its one flyer has its audio and is up, and the run has not finished.
  const pittsburgh = cities.find((city) => city.slug === "pittsburgh")!;
  const december9 = await meeting(t, "pittsburgh", "pittsburgh-12187", "2026-12-09", [["line-2210", "2026-2210", "Resolution providing for a contract to repair the Davis Avenue bridge."]], false);
  const theirs = pittsburgh.members.map((member, call) => ({ ...roll.votes[call], memberId: member.id, calledAs: member.lastName, vote: member.id === "coghill" ? ("no" as const) : ("aye" as const) }));
  const [bridge] = await draft(t, december9, roll.span, [decision(theirs, [["line-2210", "2026-2210"]], { resultWords: "the resolution passes" })]);
  await t.mutation(internal.billposter.check, { flyerId: bridge });
  await t.mutation(internal.billposter.awaitAudio, { meetingId: december9 });
  await cutEveryClip(t, "pittsburgh-12187");

  await congress(t);
  return { t, compared, raises, consent, zoning, fees, bridge, tabOf };
}
