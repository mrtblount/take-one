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

/** A deployment with Denver's council, this meeting and the excerpt's words, with nothing read yet. */
async function prepared() {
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
  return { t, meetingId };
}

/** The same with one drafted flyer. */
async function drafted(announcedAyes = 8, disputes: { rollCallAtMs: number; member: string; note: string }[] = [], change: (read: ReturnType<typeof reading>) => void = () => {}) {
  const { t, meetingId } = await prepared();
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

describe("a vote that was not on adopting the item", () => {
  type Read = ReturnType<typeof reading>;
  /** The roll call of the excerpt, read as a vote on something else than the bill's passage. */
  const as = (more: Record<string, unknown>) => (read: Read) => Object.assign(read.decisions[0], { resultWords: "Motion passes", ...more });
  const flyerOf = async (made: Awaited<ReturnType<typeof drafted>>) => (await made.t.run((ctx) => ctx.db.get(made.flyerId)))!;

  it("stamps a vote that turned the item down REJECTED, on pink, and says under the gist what the vote was", async () => {
    // "…moved by …, seconded by …, to reject the slate. Motion passes with 8 ayes." The reader has the
    // item's own motion, the word "rejected", and the motion as carried.
    const made = await drafted(8, [], as({ motion: "passage", turnedDown: "rejected" }));
    const flyer = await flyerOf(made);
    expect(flyer.outcome).toMatchObject({ word: "REJECTED", passed: true, ayes: 8, noes: 5 });
    expect(flyer.paper).toBe("pink");
    expect(flyer.stage).toBe("A vote to reject it");
    // The tabs are the members' votes on that motion, as they answered.
    expect(made.tabOf("gilmore").vote).toBe("no");
    // What a model writes for the stage does not replace that line.
    await made.t.mutation(internal.billposter.saveWords, { flyerId: made.flyerId, headline: "Raises for the mayor's appointees", gist: "Raises pay for appointed city officers.", stage: "First of two votes", quotes: [] });
    expect((await flyerOf(made)).stage).toBe("A vote to reject it");
  });

  it("says NOT REJECTED when the motion to reject lost", async () => {
    const flyer = await flyerOf(await drafted(8, [], as({ motion: "passage", turnedDown: "rejected", result: "failed", resultWords: "Motion fails" })));
    expect(flyer.outcome).toMatchObject({ word: "NOT REJECTED", passed: false });
    expect(flyer.paper).toBe("pink");
    expect(flyer.stage).toBe("A vote to reject it");
  });

  it("puts up a roll call that was itself the vote to continue its item, stamped CONTINUED on plain paper", async () => {
    // 9540: "…to continue this item to the next City Council meeting", 5 to 3. A step on the way, and a
    // decision about that item all the same.
    const made = await drafted(8, [], as({ motion: "procedural", putOff: "continued" }));
    const flyer = await flyerOf(made);
    expect(flyer).toMatchObject({ motion: "procedural", paper: "white", stage: "A vote to continue it" });
    expect(flyer.outcome).toMatchObject({ word: "CONTINUED", passed: true, ayes: 8, noes: 5 });
    expect(made.tabs).toHaveLength(13);
    const postponed = await flyerOf(await drafted(8, [], as({ motion: "procedural", putOff: "postponed", resultWords: "has been postponed" })));
    expect(postponed).toMatchObject({ paper: "white", stage: "A vote to postpone it" });
    expect(postponed.outcome.word).toBe("POSTPONED");
  });

  it("leaves off the pole every other vote on procedure, and an item a motion on other items continues in passing", async () => {
    const draftAll = async (change: (read: Read) => void) => {
      const { t, meetingId } = await prepared();
      const read = reading();
      change(read);
      const flyerIds = await t.mutation(internal.billposter.draft, { meetingId, json: JSON.stringify(read), turns: read.decisions.map(() => []), disputes: [], words: words.length, ms: 0 });
      return await Promise.all(flyerIds.map((id) => t.run((ctx) => ctx.db.get(id))));
    };
    // A step with no word for what became of the item: an urgency finding, a hearing opened.
    expect(await draftAll(as({ motion: "procedural" }))).toEqual([]);
    // "…to approve the consent calendar, which also includes continuing item 6.5": the same roll call
    // adopts other items. The continued item is in the reading and has no flyer.
    const flyers = await draftAll((read) => {
      const [adopted] = read.decisions;
      read.decisions.push({ ...adopted, motion: "procedural", putOff: "continued", items: [{ lineId: "line-continued", fileNumber: "26-1700", how: "agenda-number" }] } as Read["decisions"][number]);
    });
    expect(flyers.map((flyer) => [flyer?.outcome.word, flyer?.items.map((item) => item.fileNumber)])).toEqual([["ORDERED PUBLISHED", ["26-1762"]]]);
  });

  it("gives several items rejected or continued in one vote a headline that matches the stamp", async () => {
    const two = (more: Record<string, unknown>) => (read: Read) => Object.assign(read.decisions[0], { resultWords: "Motion passes", kind: "together", items: [read.decisions[0].items[0], { lineId: "line-other", fileNumber: "26-1763", how: "file-number" }], ...more });
    expect((await flyerOf(await drafted(8, [], two({ motion: "passage", turnedDown: "rejected" })))).headline).toBe("2 items rejected in one vote");
    expect((await flyerOf(await drafted(8, [], two({ motion: "procedural", putOff: "continued" })))).headline).toBe("2 items continued in one vote");
    expect((await flyerOf(await drafted(8, [], two({ motion: "procedural", putOff: "continued", result: "failed" })))).headline).toBe("2 items not continued in one vote");
  });
});

describe("what is said of a member's vote on a flyer stamped REJECTED or CONTINUED", () => {
  /** Such a flyer, written, checked, cut and posted. */
  async function posted(more: Record<string, unknown>) {
    const made = await drafted(8, [], (read) => Object.assign(read.decisions[0], { resultWords: "Motion passes", ...more }));
    const { t, meetingId, flyerId } = made;
    await t.mutation(internal.billposter.saveWords, { flyerId, headline: "Raises for the mayor's appointees", gist: "Raises pay for appointed city officers.", stage: null, quotes: [] });
    await t.mutation(internal.billposter.check, { flyerId });
    await cutEveryClip(t);
    await t.mutation(internal.billposter.staple, { meetingId });
    return made;
  }
  /** What an agent is told by one of the council tools. */
  async function told(t: Awaited<ReturnType<typeof posted>>["t"], name: string, args: Record<string, unknown>) {
    process.env.CONVEX_SITE_URL = "https://take-one.example";
    const response = await t.withRequestMetadata({ ip: "203.0.113.240" }).fetch("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const { result } = JSON.parse(await response.text()) as { result: { content: { text: string }[]; structuredContent: any } };
    return { text: result.content[0].text, data: result.structuredContent };
  }

  it("the pole, the tab's share page and the agent's tools all say the vote was to reject it", async () => {
    const { t, flyerId, tabOf } = await posted({ motion: "passage", turnedDown: "rejected" });
    // The pole: the stamp, the paper, and the line under the gist.
    const [flyer] = (await t.query(api.poles.pole, { key: KEY }))!.flyers;
    expect(flyer).toMatchObject({ paper: "pink", stage: "A vote to reject it", outcome: { word: "REJECTED", passed: true, ayes: 8, noes: 5 } });
    // The share page of a tab: an aye is an aye for the motion to reject, and a no is a no to it.
    const page = async (member: string) => await (await t.fetch(`/t/${tabOf(member)._id}`, { method: "GET" })).text();
    expect(await page("sawyer")).toContain("<title>Sawyer: AYE on the vote to reject “Raises for the mayor&#39;s appointees” · Take One</title>");
    expect(await page("gilmore")).toContain("<title>Gilmore: NO on the vote to reject “Raises for the mayor&#39;s appointees” · Take One</title>");
    // An agent asking about the meeting, and about one tab.
    const meeting = await told(t, "get_meeting", { key: KEY });
    expect(meeting.text).toContain("REJECTED: 8 ayes, 5 noes. The clerk announced 8 ayes. The vote was on a motion to reject it: an aye is a vote for that motion, not for the item.");
    expect(meeting.data.decisions[0].result).toMatchObject({ word: "REJECTED", passed: true, motion: "to reject it" });
    const tab = await told(t, "get_tab", { decision: flyerId, member: "Gilmore" });
    expect(tab.text).toContain("Vote: no, on the motion to reject it.");
    expect(tab.data.decision.result.motion).toBe("to reject it");
    const votes = await told(t, "get_member_votes", { city: "denver", member: "Gilmore" });
    expect(votes.text).toContain("(REJECTED, 8 ayes to 5 noes): no, on the motion to reject it");
    expect(votes.data.votes[0]).toMatchObject({ result: "REJECTED", motion: "to reject it", vote: "no" });
  });

  it("says the same of a vote to continue the item", async () => {
    const { t, tabOf } = await posted({ motion: "procedural", putOff: "continued" });
    const [flyer] = (await t.query(api.poles.pole, { key: KEY }))!.flyers;
    expect(flyer).toMatchObject({ paper: "white", stage: "A vote to continue it", outcome: { word: "CONTINUED", passed: true } });
    expect(await (await t.fetch(`/t/${tabOf("sawyer")._id}`, { method: "GET" })).text()).toContain("<title>Sawyer: AYE on the vote to continue “Raises for the mayor&#39;s appointees” · Take One</title>");
    const meeting = await told(t, "get_meeting", { key: KEY });
    expect(meeting.text).toContain("CONTINUED: 8 ayes, 5 noes. The clerk announced 8 ayes. The vote was on a motion to continue it: an aye is a vote for that motion, not for the item.");
  });

  it("says nothing more than before of a vote on the item itself", async () => {
    const { t, tabOf } = await posted({});
    expect(await (await t.fetch(`/t/${tabOf("sawyer")._id}`, { method: "GET" })).text()).toContain("<title>Sawyer: AYE on “Raises for the mayor&#39;s appointees” · Take One</title>");
    const meeting = await told(t, "get_meeting", { key: KEY });
    expect(meeting.text).toContain("8 ayes, 5 noes. The clerk announced 8 ayes.\n");
    expect(meeting.data.decisions[0].result.motion).toBeNull();
  });
});

describe("the clerk's record on a vote that was not on adopting the item", () => {
  /** A posted flyer for such a vote, and the clerk's row for it with the same votes as the tabs. */
  async function postedWithRecord(more: Record<string, unknown>, action: string, passed: boolean | null) {
    const made = await drafted(8, [], (read) => Object.assign(read.decisions[0], { resultWords: "Motion passes", ...more }));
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

  it("leaves REJECTED up against “Not Adopted”, which used to take a flyer down, and compares every tab", async () => {
    // The clerk's flag is "Pass": the motion to reject carried. The flyer says the same.
    const { compared, stateOf } = await postedWithRecord({ motion: "passage", turnedDown: "rejected" }, "Not Adopted", true);
    expect(compared).toEqual({ compared: 13, differ: 0, takenDown: 0 });
    expect((await stateOf()).kind).toBe("posted");
  });

  it("leaves CONTINUED up against “Continued” and against “postponed to a date certain”", async () => {
    for (const action of ["Continued", "postponed to a date certain"]) {
      const { compared, stateOf } = await postedWithRecord({ motion: "procedural", putOff: "continued" }, action, true);
      expect(compared, action).toEqual({ compared: 13, differ: 0, takenDown: 0 });
      expect((await stateOf()).kind, action).toBe("posted");
    }
  });

  it("takes REJECTED down when the record says the item was adopted", async () => {
    // The pairing gives a rejection no row of another kind. The record's row for that file is held
    // against the flyer all the same: the two disagree about what became of the item.
    const { compared, stateOf } = await postedWithRecord({ motion: "passage", turnedDown: "rejected" }, "Adopted", true);
    expect(compared).toMatchObject({ takenDown: 1 });
    expect(await stateOf()).toEqual({ kind: "withdrawn", reason: "The clerk's record says “Adopted” for File 26-1762." });
  });

  it("takes CONTINUED down when the record says the vote went the other way", async () => {
    const { compared, stateOf } = await postedWithRecord({ motion: "procedural", putOff: "continued" }, "Continued", false);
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
