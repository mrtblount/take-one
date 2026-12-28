// @vitest-environment edge-runtime
//
// The backend's rules, run against fifteen real minutes of a meeting: Denver City Council,
// 2026-12-14, the debate and roll call on Council Bill 26-1762 (raises for the mayor's appointees).
// The roll call here is written out by hand; the reader that finds it has its own tests.
import aggregateTest from "@convex-dev/aggregate/test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { register as registerMachines } from "@convex-dev/state-machines/test";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import schema from "../../convex/schema";
import cities from "../../data/cities.json";
import excerpt from "../fixtures/denver-13100-item-26-1762.json";

const modules = import.meta.glob("../../convex/**/*.ts");
const words = (excerpt as { words: { w: string; s: number; e: number }[] }).words;
const at = (h: number, m: number, s: number) => ((h * 60 + m) * 60 + s) * 1000;
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const KEY = "denver-13100";
const CHUNK = 600_000;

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
const GILMORE_SAID = "it is my vote and I'm in this role to say no to this gross increase of salary.";

/** A reader's output for this one roll call, built from the words themselves. */
function reading(announcedAyes = 8) {
  let cursor = words.findIndex((word) => word.s >= at(1, 0, 44));
  const span = (from: number, to: number) => ({ from, to, startMs: words[from].s, endMs: words[to - 1].e });
  const votes = CALLED.map(([name, memberId], call) => {
    const tokens = name.split(" ").map(plain);
    while (!tokens.every((token, i) => plain(words[cursor + i].w) === token)) cursor++;
    const answer = cursor + tokens.length;
    const vote = plain(words[answer].w) === "aye" ? "aye" : "no";
    const entry = {
      memberId, vote, blankReason: null, call, nameAtMs: words[cursor].s, answerAtMs: words[answer].s,
      answerEndMs: words[answer].e, calledAs: name, heard: words[answer].w, settledBy: "heard", exceptionEvidence: null,
    };
    cursor = answer + 1;
    return entry;
  });
  const first = words.findIndex((word) => word.s === votes[0].nameAtMs);
  const ayes = votes.filter((vote) => vote.vote === "aye").length;
  return {
    rollCalls: [{ index: 0, kind: "vote", span: span(first, cursor), exceptions: [], calls: [], notCalled: [], problems: [] }],
    decisions: [
      {
        rollCall: 0, kind: "decision", motion: "passage", motionText: "roll call on the publication of Council Bill 26-1762.",
        items: [{ lineId: "line-1762", fileNumber: "26-1762", how: "file-number" }],
        votes, tally: { ayes, noes: votes.length - ayes, abstain: 0, excused: 0, absent: 0, blank: 0 },
        announcedAyes, announcedNoes: null, result: "passed", resultWords: "has been ordered published",
        floor: { startMs: at(0, 46, 30), endMs: votes[0].nameAtMs },
      },
    ],
    unlinked: [],
  };
}

/** A deployment with Denver's council, this meeting, the excerpt's words, and one drafted flyer. */
async function drafted(announcedAyes = 8, disputes: { rollCallAtMs: number; member: string; note: string }[] = [], change: (read: ReturnType<typeof reading>) => void = () => {}) {
  const t = convexTest(schema, modules);
  registerMachines(t);
  aggregateTest.register(t, "tornTabs");
  rateLimiterTest.register(t);
  const denver = cities.find((city) => city.slug === "denver")!;
  await t.mutation(internal.meetings.saveCity, denver);
  const meetingId: Id<"meetings"> = await t.mutation(internal.meetings.saveMeeting, {
    city: "denver", key: KEY, date: "2026-12-14", title: "City Council", durationMs: 13_607_000,
    sourceUrl: "https://denver.legistar.com/", playerUrl: "https://denver.granicus.com/player/clip/20606",
    agenda: [{ id: "line-1762", order: 48, agendaNumber: null, fileNumber: "26-1762", matterType: "Bill",
      title: "A bill for an ordinance concerning the salaries of appointed Charter officers, with a one-time adjustment effective January 1, 2027." }],
  });
  for (let index = Math.floor(words[0].s / CHUNK); index <= Math.floor(words[words.length - 1].s / CHUNK); index++) {
    const chunk = words.filter((word) => Math.floor(word.s / CHUNK) === index);
    await t.mutation(internal.transcripts.saveChunk, {
      meetingKey: KEY, index, offsetMs: index * CHUNK, text: "", words: chunk, model: "test",
    });
  }
  const read = reading(announcedAyes);
  change(read);
  const [flyerId] = await t.mutation(internal.billposter.draft, {
    meetingId, json: JSON.stringify(read), turns: [TURNS], disputes, words: words.length, ms: 0,
  });
  const tabs = await t.run((ctx) => ctx.db.query("tabs").withIndex("by_flyer", (q) => q.eq("flyerId", flyerId)).collect());
  const members = await t.run((ctx) => ctx.db.query("members").collect());
  const tabOf = (slug: string) => tabs.find((tab) => tab.memberId === members.find((member) => member.slug === slug)!._id)!;
  const stateOf = async () => (await t.run((ctx) => ctx.db.get(flyerId)))!.state;
  return { t, meetingId, flyerId, tabs, tabOf, stateOf };
}

/** Gives every tab that needs one a clip, as the cutting room would. */
async function cutEveryClip(t: Awaited<ReturnType<typeof drafted>>["t"]) {
  const todo = await t.query(internal.tabs.clipsToCut, { key: KEY });
  const clips = [];
  for (const plan of todo) {
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["mp3"])));
    clips.push({ tabId: plan.tabId, storageId, ms: 2000, answerOffsetMs: plan.answerOffsetMs, remarkOffsetMs: plan.remarkOffsetMs });
  }
  return await t.mutation(internal.tabs.attachClips, { clips });
}

describe("drafting a flyer from a roll call", () => {
  it("makes one tab per seat with the vote that was heard", async () => {
    const { tabs, tabOf, stateOf } = await drafted();
    expect(tabs).toHaveLength(13);
    expect(tabs.filter((tab) => tab.vote === "aye")).toHaveLength(8);
    expect(tabs.filter((tab) => tab.vote === "no")).toHaveLength(5);
    expect(tabOf("gilmore").vote).toBe("no");
    expect(tabOf("gilmore").answer?.calledAs).toBe("Gilmore");
    expect(tabOf("hinds").answer?.calledAs).toBe("Hines");
    expect((await stateOf()).kind).toBe("drafted");
  });
});

describe("a member the clerk called once and not again", () => {
  const WHY = "The clerk called this member and no answer came. The count the clerk announced is complete without them, and the clerk did not call them again in any later roll call of the meeting.";

  it("is stored with the reader's reason and served with it; every other tab is as it always was", async () => {
    // As the reader gives it: Hinds was called, no answer came, and he is absent for the reason given.
    const wasAye = reading().decisions[0].votes.find((vote) => vote.memberId === "hinds")!.vote === "aye";
    const { t, meetingId, flyerId, tabOf } = await drafted(wasAye ? 7 : 8, [], (read) => {
      const [decision] = read.decisions;
      const hinds = decision.votes.find((vote) => vote.memberId === "hinds")!;
      Object.assign(hinds, { vote: "absent", settledBy: "not-called-again", settledWhy: WHY, heard: null, answerAtMs: null, answerEndMs: null });
      if (wasAye) decision.tally.ayes--;
      else decision.tally.noes--;
      decision.tally.absent++;
    });
    expect(tabOf("hinds")).toMatchObject({ vote: "absent", settledBy: "not-called-again", settledWhy: WHY, blankReason: null });
    // The moment to play is the one after the name, as for any answer with no word in it.
    expect(tabOf("hinds").answer).toMatchObject({ heard: "", calledAs: "Hines" });
    expect(tabOf("flynn")).toMatchObject({ settledBy: "heard" });
    expect(tabOf("flynn")).not.toHaveProperty("settledWhy");

    await t.mutation(internal.billposter.check, { flyerId });
    await cutEveryClip(t);
    await t.mutation(internal.billposter.staple, { meetingId });
    const pole = await t.query(api.poles.pole, { key: KEY });
    const tabs = pole!.flyers[0].tabs;
    expect(tabs.find((tab) => tab.lastName === "Hinds")).toMatchObject({ vote: "absent", state: "posted", settledBy: "not-called-again", settledWhy: WHY });
    expect(tabs.find((tab) => tab.lastName === "Hinds")?.clipUrl).not.toBeNull();
    expect(tabs.find((tab) => tab.lastName === "Flynn")).not.toHaveProperty("settledWhy");
  });
});

describe("an answer the speech models heard two ways", () => {
  it("is noted on that member's tab and on no other", async () => {
    const note = "One speech model wrote “Aye” for this answer. Another wrote “Nay”.";
    const rollCallAtMs = reading().rollCalls[0].span.startMs;
    const { tabOf, tabs } = await drafted(8, [{ rollCallAtMs, member: "torres", note }]);
    expect(tabOf("torres").note).toBe(note);
    expect(tabs.filter((tab) => tab.note !== undefined)).toHaveLength(1);
  });
});

describe("what a model writes is checked before it is kept", () => {
  it("keeps a quote that is in the member's own turn, word for word", async () => {
    const { t, flyerId, tabOf } = await drafted();
    const saved = await t.mutation(internal.billposter.saveWords, {
      flyerId, headline: "Raises for the mayor's appointees", gist: "Raises pay for appointed city officers.", stage: null,
      quotes: [{ member: "gilmore", quote: GILMORE_SAID }],
    });
    expect(saved).toEqual({ kept: 1, refused: null });
    const tab = await t.run((ctx) => ctx.db.get(tabOf("gilmore")._id));
    expect(tab?.remark?.text).toBe(GILMORE_SAID);
    expect(tab?.remark?.words).toHaveLength(GILMORE_SAID.split(" ").length);
  });

  it("drops a quote the member did not say", async () => {
    const { t, flyerId, tabOf } = await drafted();
    const saved = await t.mutation(internal.billposter.saveWords, {
      flyerId, headline: "Raises for the mayor's appointees", gist: "", stage: null,
      quotes: [{ member: "gilmore", quote: "I think this is a modest and overdue increase and I support it fully." }],
    });
    expect(saved.kept).toBe(0);
    expect((await t.run((ctx) => ctx.db.get(tabOf("gilmore")._id)))?.remark).toBeNull();
  });

  it("drops real words when they are given to a different member", async () => {
    const { t, flyerId, tabOf } = await drafted();
    const saved = await t.mutation(internal.billposter.saveWords, {
      flyerId, headline: "Raises for the mayor's appointees", gist: "", stage: null,
      quotes: [{ member: "sawyer", quote: GILMORE_SAID }],
    });
    expect(saved.kept).toBe(0);
    expect((await t.run((ctx) => ctx.db.get(tabOf("sawyer")._id)))?.remark).toBeNull();
  });

  it("refuses a headline with a number nobody said, and keeps the clerk's title", async () => {
    const { t, flyerId } = await drafted();
    const saved = await t.mutation(internal.billposter.saveWords, {
      flyerId, headline: "Raises of $61,500 for appointees", gist: "", stage: null, quotes: [],
    });
    expect(saved.refused).toBe("The number 61500 is not in the agenda or the recording.");
    expect((await t.run((ctx) => ctx.db.get(flyerId)))?.headline).toContain("A bill for an ordinance");
  });

  it("refuses a headline that reports the vote", async () => {
    const { t, flyerId } = await drafted();
    const saved = await t.mutation(internal.billposter.saveWords, {
      flyerId, headline: "Council backs raises 8 to 5", gist: "", stage: null, quotes: [],
    });
    expect(saved.refused).toContain("talks about the vote");
  });
});

describe("the rules decide what goes up", () => {
  it("checks a flyer whose count adds up, and holds one whose count does not", async () => {
    const good = await drafted(8);
    expect(await good.t.mutation(internal.billposter.check, { flyerId: good.flyerId })).toBe("checked");

    const bad = await drafted(9);
    expect(await bad.t.mutation(internal.billposter.check, { flyerId: bad.flyerId })).toBe("held");
    expect(await bad.stateOf()).toEqual({
      kind: "held",
      reasons: ["8 ayes were heard, 0 answers were unclear, and the clerk announced 9."],
    });
  });

  it("ends a run whose every flyer was held as an empty pole that says why", async () => {
    const { t, meetingId, flyerId } = await drafted(9);
    await t.mutation(internal.billposter.check, { flyerId });
    expect(await t.mutation(internal.billposter.staple, { meetingId })).toEqual({ posted: 0, held: 1 });
    const pole = await t.query(api.poles.pole, { key: KEY });
    expect(pole?.flyers).toEqual([]);
    // The run is over: the page stops saying the pole is going up.
    expect(pole?.stage).toBe("posted");
    expect(pole?.held).toEqual([expect.objectContaining({ reasons: ["8 ayes were heard, 0 answers were unclear, and the clerk announced 9."] })]);
  });

  it("will not post a flyer until every tab has its audio", async () => {
    const { t, meetingId, flyerId, stateOf } = await drafted();
    await t.mutation(internal.billposter.check, { flyerId });
    expect(await t.mutation(internal.billposter.staple, { meetingId })).toEqual({ posted: 0, held: 0 });
    expect((await stateOf()).kind).toBe("checked");
    expect(await t.query(api.poles.pole, { key: KEY })).toBeNull();

    expect(await cutEveryClip(t)).toEqual({ left: 0 });
    expect(await t.mutation(internal.billposter.staple, { meetingId })).toEqual({ posted: 1, held: 0 });
    expect((await stateOf()).kind).toBe("posted");
  });

  it("serves the posted pole in the shape the pages read, and cues the dissenter who spoke", async () => {
    const { t, meetingId, flyerId, tabOf } = await drafted();
    await t.mutation(internal.billposter.saveWords, {
      flyerId, headline: "Raises for the mayor's appointees", gist: "Raises pay for appointed city officers.", stage: null,
      quotes: [{ member: "gilmore", quote: GILMORE_SAID }],
    });
    await t.mutation(internal.billposter.check, { flyerId });
    await cutEveryClip(t);
    await t.mutation(internal.billposter.staple, { meetingId });

    const pole = await t.query(api.poles.pole, { key: KEY });
    expect(pole?.flyers).toHaveLength(1);
    const [flyer] = pole!.flyers;
    expect(flyer.headline).toBe("Raises for the mayor's appointees");
    expect(flyer.outcome).toMatchObject({ word: "ORDERED PUBLISHED", passed: true, ayes: 8, noes: 5 });
    expect(flyer.paper).toBe("canary");
    expect(flyer.tabs).toHaveLength(13);
    expect(pole!.takeFirst).toBe(tabOf("gilmore")._id);
    const gilmore = flyer.tabs.find((tab) => tab.lastName === "Gilmore")!;
    expect(gilmore.vote).toBe("no");
    expect(gilmore.clipUrl).not.toBeNull();
    // Caption timings are given against the clip, starting just after its lead-in.
    expect(gilmore.remark?.words[0].s).toBe(150);
    expect((await t.query(api.poles.street, {}))[0]).toMatchObject({ key: KEY, flyers: 1, tabs: 13 });
  });

  it("takes a flyer down when a reader flags it and a check no longer passes", async () => {
    const { t, meetingId, flyerId, tabOf, stateOf } = await drafted();
    await t.mutation(internal.billposter.saveWords, {
      flyerId, headline: "Raises for the mayor's appointees", gist: "", stage: null, quotes: [{ member: "gilmore", quote: GILMORE_SAID }],
    });
    await t.mutation(internal.billposter.check, { flyerId });
    await cutEveryClip(t);
    await t.mutation(internal.billposter.staple, { meetingId });

    // Somebody changes the words on a tab behind the rules' back.
    await t.run(async (ctx) => {
      const tab = (await ctx.db.get(tabOf("gilmore")._id))!;
      await ctx.db.patch(tab._id, { remark: { ...tab.remark!, text: tab.remark!.text.replace("gross", "modest") } });
    });
    const flagged = await t.mutation(api.tabs.flag, { flyerId, visitor: "visitor-0001", about: "words", note: "She did not say that." });
    expect(flagged.ok).toBe(true);
    expect((await stateOf()).kind).toBe("flagged");

    await t.mutation(internal.tabs.recheck, { flyerId });
    expect(await stateOf()).toEqual({
      kind: "held",
      reasons: ["The words on Gilmore's tab are not in the recording, in their turn, word for word."],
    });
    expect((await t.query(api.poles.pole, { key: KEY }))?.flyers).toHaveLength(0);
  });
});

describe("the clerk's record on what was decided", () => {
  /** A posted flyer, and the clerk's row for it with the same votes as the tabs. */
  async function postedWithRecord(action: string, passed: boolean | null) {
    const made = await drafted();
    const { t, meetingId, flyerId, tabOf } = made;
    await t.mutation(internal.billposter.check, { flyerId });
    await cutEveryClip(t);
    await t.mutation(internal.billposter.staple, { meetingId });
    await t.mutation(internal.meetings.saveClerkRows, {
      key: KEY,
      rows: [{ rowId: "row-1", fileNumber: "26-1762", sequence: 1, action, passed, votes: CALLED.map(([, member]) => ({ member, vote: tabOf(member).vote! })) }],
    });
    return { ...made, compared: await t.mutation(internal.meetings.compareWithClerk, { key: KEY }) };
  }

  it("leaves a flyer up when the record agrees, and marks every tab as compared", async () => {
    const { t, compared, stateOf } = await postedWithRecord("ordered published", true);
    expect(compared).toEqual({ compared: 13, differ: 0, takenDown: 0 });
    expect((await stateOf()).kind).toBe("posted");
    expect((await t.query(api.poles.pole, { key: KEY }))?.flyers[0].tabs.every((tab) => tab.clerkVote === tab.vote)).toBe(true);
  });

  it("takes a flyer down when the record says the item was not adopted", async () => {
    // A motion can pass without adopting every item put to it, and the recording does not always show which.
    const { t, compared, stateOf } = await postedWithRecord("Not Adopted", true);
    expect(compared).toMatchObject({ takenDown: 1 });
    expect(await stateOf()).toEqual({ kind: "withdrawn", reason: "The clerk's record says “Not Adopted” for File 26-1762." });
    const pole = await t.query(api.poles.pole, { key: KEY });
    expect(pole?.flyers).toHaveLength(0);
    expect(pole?.held).toEqual([expect.objectContaining({ fileNumber: "26-1762", reasons: ["The clerk's record says “Not Adopted” for File 26-1762."] })]);
    expect((await t.query(api.poles.street, {}))[0]).toMatchObject({ key: KEY, flyers: 0, tabs: 0 });
  });

  it("takes a flyer down when the record says the vote went the other way", async () => {
    const { compared, stateOf } = await postedWithRecord("ordered published", false);
    expect(compared).toMatchObject({ takenDown: 1 });
    expect(await stateOf()).toEqual({ kind: "withdrawn", reason: "The clerk's record says the vote on File 26-1762 failed." });
  });
});

describe("tearing a tab", () => {
  it("counts each visitor once per tab, per flyer and per pole", async () => {
    const { t, flyerId, tabOf } = await drafted();
    const tabId = tabOf("gilmore")._id;
    expect(await t.mutation(api.counts.tear, { tabId, visitor: "visitor-0001" })).toBe(true);
    expect(await t.mutation(api.counts.tear, { tabId, visitor: "visitor-0001" })).toBe(false);
    expect(await t.mutation(api.counts.tear, { tabId, visitor: "visitor-0002" })).toBe(true);
    expect(await t.mutation(api.counts.tear, { tabId: tabOf("flynn")._id, visitor: "visitor-0002" })).toBe(true);
    expect(await t.query(api.counts.onPole, { key: KEY })).toEqual({
      total: 3,
      flyers: { [flyerId]: 3 },
      tabs: { [tabId]: 2, [tabOf("flynn")._id]: 1 },
    });
  });

  it("does not count something that is not a browser's visitor id", async () => {
    const { t, tabOf } = await drafted();
    expect(await t.mutation(api.counts.tear, { tabId: tabOf("gilmore")._id, visitor: "x" })).toBe(false);
  });
});
