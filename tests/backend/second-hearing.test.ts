// @vitest-environment edge-runtime
//
// The second hearing of quotes, run against fifteen real minutes of a meeting: Denver City Council,
// 2026-12-14, the debate and roll call on Council Bill 26-1762 (the same excerpt as flyer.test.ts).
// The gateway is stood in for: each test says what the second speech model writes for each quote,
// and the stand-in hands it back with word timings, as the gateway does.
import aggregateTest from "@convex-dev/aggregate/test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { register as registerMachines } from "@convex-dev/state-machines/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { cut, indexFrames, join } from "../../convex/mp3";
import schema from "../../convex/schema";
import cities from "../../data/cities.json";
import excerpt from "../fixtures/denver-13100-item-26-1762.json";
import live from "../fixtures/second-hearings-live.json";
import threeSeconds from "../fixtures/denver-13100-rollcall-3s.mp3?inline";

const modules = import.meta.glob("../../convex/**/*.ts");
const words = (excerpt as { words: { w: string; s: number; e: number }[] }).words;
const at = (h: number, m: number, s: number) => ((h * 60 + m) * 60 + s) * 1000;
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const CHUNK = 600_000;
const FRAME_MS = 24;
const SCRIBE = "elevenlabs/scribe-v2";
const WHISPER = "openai/whisper-large-v3-turbo";

// Three real seconds of the recording as MP3, each frame standing alone, for making clips out of.
const audio = Uint8Array.from(atob(threeSeconds.slice(threeSeconds.indexOf(",") + 1)), (letter) => letter.charCodeAt(0));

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
// What each of the two says in their turn, word for word. A second flyer quotes another passage of each.
const SAID = [
  { gilmore: "it is my vote and I'm in this role to say no to this gross increase of salary.", sawyer: "city staff career service members received a 3% increase." },
  { gilmore: "who came in in 2023 and essentially helped bankrupt the city by $250 million.", sawyer: "It mirrors exactly what the voters voted on in 2023" },
];
type Member = "gilmore" | "sawyer";

/** A reader's output for the roll call in the excerpt, with as many decisions as flyers are wanted. */
function reading(decisions: number) {
  let cursor = words.findIndex((word) => word.s >= at(1, 0, 44));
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
    rollCalls: [{ index: 0, kind: "vote", span: { from: first, to: cursor, startMs: words[first].s, endMs: words[cursor - 1].e }, exceptions: [], calls: [], notCalled: [], problems: [] }],
    decisions: Array.from({ length: decisions }, (_, i) => ({
      rollCall: 0, kind: "decision", motion: i === 0 ? "passage" : "amendment", motionText: "roll call on the publication of Council Bill 26-1762.",
      items: [{ lineId: `line-${i}`, fileNumber: `26-176${2 + i}`, how: "file-number" }],
      votes, tally: { ayes, noes: votes.length - ayes, abstain: 0, excused: 0, absent: 0, blank: 0 },
      announcedAyes: 8, announcedNoes: null, result: "passed", resultWords: "has been ordered published",
      floor: { startMs: at(0, 46, 30), endMs: votes[0].nameAtMs },
    })),
    unlinked: [],
  };
}

/** A clip as the cutting room makes one: MP3 frames end to end. It carries a label in front, where a player skips it, so the stand-in gateway can tell whose clip it was sent. */
function clip(label: string, ms: number): Uint8Array {
  const text = new TextEncoder().encode(label);
  const tag = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, text.length, ...text]);
  const three = cut(audio, indexFrames(audio), 0, 2900).bytes;
  return join([tag, ...Array.from({ length: Math.ceil(ms / 2900) }, () => three)]);
}
const labelOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(10, 10 + bytes[9]));

type Quote = { key: string; member: Member; flyer: number; tabId: Id<"tabs">; printed: string; fromMs: number; toMs: number; clipMs: number };

/**
 * A deployment with Denver's council and some posted meetings. Each meeting has the excerpt's words and
 * `flyers` flyers, and on each flyer Gilmore's and Sawyer's tabs print their own words and play a clip.
 * With `longAgo`, the meetings went up before any of this was written: nothing is waiting to hear them.
 */
async function street(keys: string[] = ["denver-13100"], flyers = 1, longAgo = false) {
  const t = convexTest(schema, modules);
  registerMachines(t);
  aggregateTest.register(t, "tornTabs");
  rateLimiterTest.register(t);
  await t.mutation(internal.meetings.saveCity, cities.find((city) => city.slug === "denver")!);
  const quotes: Quote[] = [];
  for (const key of keys) {
    const meetingId: Id<"meetings"> = await t.mutation(internal.meetings.saveMeeting, {
      city: "denver", key, date: "2026-12-14", title: "City Council", durationMs: 13_607_000,
      sourceUrl: "https://denver.legistar.com/", playerUrl: "https://denver.granicus.com/player/clip/20606",
      agenda: Array.from({ length: flyers }, (_, i) => ({ id: `line-${i}`, order: 48 + i, agendaNumber: null, fileNumber: `26-176${2 + i}`, matterType: "Bill", title: "A bill for an ordinance concerning the salaries of appointed Charter officers." })),
    });
    for (let index = Math.floor(words[0].s / CHUNK); index <= Math.floor(words[words.length - 1].s / CHUNK); index++) {
      await t.mutation(internal.transcripts.saveChunk, { meetingKey: key, index, offsetMs: index * CHUNK, text: "", words: words.filter((word) => Math.floor(word.s / CHUNK) === index), model: "test" });
    }
    // The run's own log, as far as the meeting being read.
    await t.mutation(internal.billposter.stage, { meetingId, status: "listening" });
    await t.mutation(internal.billposter.stage, { meetingId, status: "reading" });
    const flyerIds = await t.mutation(internal.billposter.draft, {
      meetingId, json: JSON.stringify(reading(flyers)), turns: Array.from({ length: flyers }, () => TURNS), disputes: [], words: words.length, ms: 0,
    });
    await t.mutation(internal.billposter.stage, { meetingId, status: "writing" });
    for (const [flyer, flyerId] of flyerIds.entries()) {
      const saved = await t.mutation(internal.billposter.saveWords, {
        flyerId, headline: "Raises for the mayor's appointees", gist: "", stage: null,
        quotes: (["gilmore", "sawyer"] as const).map((member) => ({ member, quote: SAID[flyer][member] })),
      });
      expect(saved).toEqual({ kept: 2, refused: null });
      expect(await t.mutation(internal.billposter.check, { flyerId })).toBe("checked");
    }
    await t.mutation(internal.billposter.awaitAudio, { meetingId });

    // The cutting room: a tab with words gets a real clip, the words and then five seconds of roll call.
    const members = await t.run((ctx) => ctx.db.query("members").collect());
    const tabs = await t.run((ctx) => ctx.db.query("tabs").withIndex("by_meeting", (q) => q.eq("meetingId", meetingId)).collect());
    const clips = [];
    for (const plan of await t.query(internal.tabs.clipsToCut, { key })) {
      const tab = tabs.find((candidate) => candidate._id === plan.tabId)!;
      const member = members.find((candidate) => candidate._id === tab.memberId)!.slug as Member;
      const flyer = flyerIds.indexOf(tab.flyerId);
      let bytes: Uint8Array = new TextEncoder().encode("mp3");
      let ms = 2000;
      if (tab.remark && plan.remarkOffsetMs !== null) {
        const toMs = plan.remarkOffsetMs + tab.remark.endMs - tab.remark.startMs;
        ms = toMs + 280 + 5000;
        bytes = clip(`${key}/${member}/${flyer}`, ms);
        quotes.push({ key, member, flyer, tabId: tab._id, printed: tab.remark.text, fromMs: plan.remarkOffsetMs, toMs, clipMs: ms });
      }
      const storageId = await t.run((ctx) => ctx.storage.store(new Blob([bytes.slice().buffer], { type: "audio/mpeg" })));
      clips.push({ tabId: plan.tabId, storageId, ms, answerOffsetMs: plan.answerOffsetMs, remarkOffsetMs: plan.remarkOffsetMs });
    }
    expect(await t.mutation(internal.tabs.attachClips, { clips })).toEqual({ left: 0 });
    expect(await t.mutation(internal.billposter.staple, { meetingId })).toEqual({ posted: flyers, held: 0 });
  }
  expect(quotes).toHaveLength(keys.length * flyers * 2);
  const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  const listening = scheduled.filter((job) => job.name.includes("listenAgainToQuotes"));
  // Posting a meeting schedules the listening, once, for that meeting.
  expect(listening.map((job) => [job.state.kind, job.args])).toEqual(keys.map((key) => ["pending", [{ meetingKeys: [key] }]]));
  if (longAgo) await t.run(async (ctx) => void (await Promise.all(listening.map((job) => ctx.scheduler.cancel(job._id)))));
  const tab = (member: Member, key = keys[0], flyer = 0) => quotes.find((quote) => quote.member === member && quote.key === key && quote.flyer === flyer)!;
  const stored = async (quote: Quote) => (await t.run((ctx) => ctx.db.get(quote.tabId)))!.remark!.heardAgain;
  /** The meeting's public log, as a pole's page is given it. */
  const made = async (key = keys[0]) => (await t.query(api.poles.pole, { key }))!.made;
  return { t, quotes, tab, stored, made };
}

/** What the second speech model writes for a quote: other words, or the status it fails with when it cannot be reached. */
type Says = string | number | ((printed: string) => string);

/**
 * Stands in for the gateway's transcription endpoint. It knows which quote it was sent by the clip's
 * label, and answers with the words it was told to write for that quote (the printed words when told
 * nothing), timed across the quote's own seconds, with a word heard before them and the roll call
 * after, as a real listen to the start of a clip would have.
 */
function gateway(quotes: Quote[]) {
  const asked: { quote: string; model: string; format: string; ms: number; auth: string | null }[] = [];
  const told = new Map<string, Says[]>();
  let now = 0;
  let most = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(input instanceof Request ? input.url : String(input)).toBe("https://ai-gateway.convex.dev/v1/audio/transcriptions");
    const body = JSON.parse(init?.body as string) as { model: string; input_audio: { data: string; format: string }; response_format: string; timestamp_granularities: string[] };
    expect(body).toMatchObject({ response_format: "verbose_json", timestamp_granularities: ["word"] });
    const sent = Uint8Array.from(atob(body.input_audio.data), (letter) => letter.charCodeAt(0));
    const label = labelOf(sent);
    const [key, member, flyer] = label.split("/");
    const quote = quotes.find((one) => one.key === key && one.member === member && one.flyer === Number(flyer))!;
    asked.push({ quote: label, model: body.model, format: body.input_audio.format, ms: indexFrames(sent).frames.length * FRAME_MS, auth: new Headers(init?.headers).get("Authorization") });
    most = Math.max(most, ++now);
    for (let turn = 0; turn < 5; turn++) await Promise.resolve();
    now--;
    const answers = told.get(label) ?? [];
    const says = answers.length > 1 ? answers.shift()! : (answers[0] ?? quote.printed);
    if (typeof says === "number") return new Response(JSON.stringify({ error: { message: "The model is not answering." } }), { status: says });
    const text = typeof says === "function" ? says(quote.printed) : says;
    const heard = text.split(" ").filter(Boolean);
    const each = (quote.toMs - quote.fromMs) / Math.max(1, heard.length);
    const seconds = (ms: number) => Math.round(ms) / 1000;
    const timed = [
      { word: " and", start: 0.01, end: 0.07 },
      ...heard.map((word, i) => ({ word: ` ${word}`, start: seconds(quote.fromMs + i * each), end: seconds(quote.fromMs + (i + 0.9) * each) })),
      { word: " Gilmore?", start: seconds(quote.toMs + 100), end: seconds(quote.toMs + 180) },
      { word: " No.", start: seconds(quote.toMs + 190), end: seconds(quote.toMs + 270) },
    ];
    return new Response(JSON.stringify(heard.length === 0 ? { text: "", words: [] } : { text: timed.map(({ word }) => word.trim()).join(" "), words: timed, usage: { seconds: 10, cost: 0.001 } }), { status: 200 });
  });
  return {
    asked,
    /** The most requests that were under way at one time. */
    atOnce: () => most,
    /** Tells the stand-in what to write for one quote. Several answers are given one a listen, and the last one stays. */
    says: (quote: Quote, ...answers: Says[]) => void told.set(`${quote.key}/${quote.member}/${quote.flyer}`, answers),
  };
}

// The clock is held still, so that the listening a meeting schedules for itself when it is posted waits
// until a test lets it run. What the action says in the logs when a listener cannot be reached is kept
// off the test's own output, and looked at where it matters.
let warned: { mock: { calls: unknown[][] } };
beforeEach(() => {
  vi.useFakeTimers();
  warned = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const once = { pauseMs: 0 };

describe("hearing a quote again", () => {
  it("sends the listener the words of the clip and not the roll call after them", async () => {
    const { t, quotes, tab } = await street();
    const { asked } = gateway(quotes);
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toEqual({
      meeting: "denver-13100", heard: 2, differ: 0, marked: 0, noOpinion: 0, why: null, said: "2 quotes, 0 with a different word", next: [],
    });
    expect(asked).toHaveLength(2);
    for (const request of asked) {
      const quote = quotes.find((one) => request.quote === `${one.key}/${one.member}/${one.flyer}`)!;
      // One of the other listeners, never the model that wrote the printed words.
      expect(request).toMatchObject({ model: SCRIBE, format: "mp3", auth: expect.stringMatching(/^Bearer .+/) });
      // Up to the end of the words and the short tail they were cut with, to within a frame or two. The clip runs five seconds longer.
      expect(request.ms).toBeGreaterThanOrEqual(quote.toMs + 280);
      expect(request.ms).toBeLessThan(quote.toMs + 280 + 3 * FRAME_MS);
      expect(quote.clipMs - request.ms).toBeGreaterThan(4900);
    }
    expect(tab("gilmore").toMs - tab("gilmore").fromMs).toBeGreaterThan(4000);
  });

  it("keeps on the tab which model listened, what it wrote, and that nothing differs", async () => {
    const { t, quotes, tab, stored } = await street();
    gateway(quotes);
    await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once });
    // The word before the quote and the roll call after it were heard too, and are not part of it.
    expect(await stored(tab("gilmore"))).toEqual({ model: SCRIBE, listens: [SAID[0].gilmore], differences: [], apart: false });
    expect(await stored(tab("sawyer"))).toEqual({ model: SCRIBE, listens: [SAID[0].sawyer], differences: [], apart: false });
    const page = await t.query(api.poles.tab, { id: tab("gilmore").tabId });
    expect(page?.tab.remark).toMatchObject({ text: SAID[0].gilmore, heardAgain: { differences: [], apart: false } });
  });

  it("does not count a number the second model spelled out", async () => {
    const { t, quotes, tab, stored } = await street(["denver-13100"], 2);
    const { says } = gateway(quotes);
    says(tab("sawyer"), "City staff, career service members, received a three percent increase.");
    says(tab("gilmore", "denver-13100", 1), "who came in in twenty twenty-three, uh, and essentially helped bankrupt the city by two hundred and fifty million dollars");
    const done = await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once });
    expect(done).toMatchObject({ heard: 4, differ: 0, marked: 0, said: "4 quotes, 0 with a different word" });
    expect(await stored(tab("sawyer"))).toMatchObject({ differences: [], apart: false });
    expect(await stored(tab("gilmore", "denver-13100", 1))).toMatchObject({ differences: [], apart: false });
  });

  it("hears a quote with a difference once more, and keeps the difference that came back", async () => {
    const { t, quotes, tab, stored, made } = await street();
    const { asked, says } = gateway(quotes);
    says(tab("gilmore"), (printed) => printed.replace("gross", "growth"));
    const done = await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once });
    expect(done).toMatchObject({ heard: 2, differ: 1, marked: 1, noOpinion: 0, said: "2 quotes, 1 with a different word" });
    // Sawyer's once, Gilmore's twice.
    expect(asked.map((request) => request.quote).sort()).toEqual(["denver-13100/gilmore/0", "denver-13100/gilmore/0", "denver-13100/sawyer/0"]);
    const heard = SAID[0].gilmore.replace("gross", "growth");
    expect(await stored(tab("gilmore"))).toEqual({ model: SCRIBE, listens: [heard, heard], differences: [{ at: 14, words: 1, heard: "growth", marked: true }], apart: false });
    expect(SAID[0].gilmore.split(" ")[14]).toBe("gross");

    // The printed words stay the first model's, and the page is given where the second differed.
    const page = await t.query(api.poles.tab, { id: tab("gilmore").tabId });
    expect(page?.tab.remark?.text).toBe(SAID[0].gilmore);
    expect(page?.tab.remark?.words.map((word) => word.w).join(" ")).toBe(SAID[0].gilmore);
    expect(page?.tab.remark?.heardAgain).toEqual({ differences: [{ at: 14, words: 1, heard: "growth", marked: true }], apart: false });
    // And the flyer is still up, with every check as it was.
    expect((await t.query(api.poles.pole, { key: "denver-13100" }))?.flyers).toHaveLength(1);
    expect((await made()).at(-1)).toMatchObject({ step: "hearing again", detail: "2 quotes, 1 with a different word", ms: expect.any(Number) });
  });

  it("drops a difference the second model did not write again", async () => {
    const { t, quotes, tab, stored } = await street();
    const { asked, says } = gateway(quotes);
    says(tab("gilmore"), (printed) => printed.replace("gross", "growth"), (printed) => printed);
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toMatchObject({ heard: 2, differ: 0 });
    expect(asked).toHaveLength(3);
    expect(await stored(tab("gilmore"))).toEqual({ model: SCRIBE, listens: [SAID[0].gilmore.replace("gross", "growth"), SAID[0].gilmore], differences: [], apart: false });
  });

  it("keeps a smaller difference without a mark, and does not count it as a different word", async () => {
    const { t, quotes, tab, stored, made } = await street();
    const { asked, says } = gateway(quotes);
    // A "the" that only the second model wrote, and "the" for "a".
    const gilmore = SAID[0].gilmore.replace("of salary", "of the salary");
    const sawyer = SAID[0].sawyer.replace("received a 3%", "received the 3%");
    says(tab("gilmore"), gilmore);
    says(tab("sawyer"), sawyer);
    const done = await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once });
    // Both differ, and neither has a word for a tab to mark.
    expect(done).toMatchObject({ heard: 2, differ: 2, marked: 0, noOpinion: 0, said: "2 quotes, 0 with a different word" });
    // Any difference is heard once more, whatever its size.
    expect(asked).toHaveLength(4);
    expect(await stored(tab("gilmore"))).toEqual({ model: SCRIBE, listens: [gilmore, gilmore], differences: [{ at: 17, words: 0, heard: "the", marked: false }], apart: false });
    expect(await stored(tab("sawyer"))).toEqual({ model: SCRIBE, listens: [sawyer, sawyer], differences: [{ at: 6, words: 1, heard: "the", marked: false }], apart: false });
    // A page is given every difference, each with whether it is marked.
    const page = await t.query(api.poles.tab, { id: tab("sawyer").tabId });
    expect(page?.tab.remark?.heardAgain).toEqual({ differences: [{ at: 6, words: 1, heard: "the", marked: false }], apart: false });
    expect((await made()).at(-1)).toMatchObject({ step: "hearing again", detail: "2 quotes, 0 with a different word" });
    // Whoever looks at where the hearing stands sees both, and that neither is marked.
    const status = await t.query(internal.tabs.secondHearings, { meetingKey: "denver-13100" });
    expect(status).toMatchObject({ quotes: 2, heardAgain: 2, waiting: 0, differ: 2, marked: 0 });
    expect(status.meetings[0].found.map((one) => [one.member, one.differences])).toEqual(
      expect.arrayContaining([
        ["Gilmore", [{ printed: "", heard: "the", marked: false }]],
        ["Sawyer", [{ printed: "a", heard: "the", marked: false }]],
      ]),
    );
  });

  it("marks a word of substance and keeps the small word beside it", async () => {
    const { t, quotes, tab, stored } = await street(["denver-13100"], 2);
    const { says } = gateway(quotes);
    const quote = tab("gilmore", "denver-13100", 1);
    expect(SAID[1].gilmore.split(" ").slice(9, 11)).toEqual(["the", "city"]);
    says(quote, (printed) => printed.replace("bankrupt the city", "bankrupt a county"));
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toMatchObject({ heard: 4, differ: 1, marked: 1, said: "4 quotes, 1 with a different word" });
    expect((await stored(quote))?.differences).toEqual([
      { at: 9, words: 1, heard: "a", marked: false },
      { at: 10, words: 1, heard: "county", marked: true },
    ]);
  });

  it("says once that a passage was heard differently, without pointing at a word", async () => {
    const { t, quotes, tab, stored } = await street();
    const { says } = gateway(quotes);
    says(tab("sawyer"), "Four score and seven years ago our fathers brought forth on this continent a new nation.");
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toMatchObject({ heard: 2, differ: 1, marked: 1 });
    expect(await stored(tab("sawyer"))).toMatchObject({ differences: [], apart: true });
    expect((await t.query(api.poles.tab, { id: tab("sawyer").tabId }))?.tab.remark?.heardAgain).toEqual({ differences: [], apart: true });
  });
});

describe("a listener that has no opinion", () => {
  it("leaves the tab untouched when it cannot be reached, and the quote is heard the next time", async () => {
    const { t, quotes, tab, stored, made } = await street();
    const { asked, says } = gateway(quotes);
    says(tab("gilmore"), 503);
    says(tab("sawyer"), 503);
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toEqual({
      meeting: "denver-13100", heard: 0, differ: 0, marked: 0, noOpinion: 2, said: null, next: [],
      // Whoever runs it is told what the gateway answered.
      why: 'elevenlabs/scribe-v2 could not be reached. Transcription failed (503): {"error":{"message":"The model is not answering."}}',
    });
    // And so are the logs, since nobody is watching when a meeting's own run does this.
    expect(warned.mock.calls).toEqual([[expect.stringContaining("denver-13100: 2 of 2 quotes have no second hearing yet. elevenlabs/scribe-v2 could not be reached. Transcription failed (503)")]]);
    expect(asked).toHaveLength(2);
    expect(await stored(tab("gilmore"))).toBeUndefined();
    expect(await stored(tab("sawyer"))).toBeUndefined();
    expect((await t.query(api.poles.tab, { id: tab("gilmore").tabId }))?.tab.remark?.heardAgain).toBeNull();
    // Nothing was heard, so the log says nothing about it.
    expect((await made()).map((step) => step.step)).toEqual(["listening", "reading", "writing", "cutting"]);

    // Later the listener answers for one of them.
    says(tab("gilmore"), (printed) => printed);
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toMatchObject({ heard: 1, noOpinion: 1, said: "1 of 2 quotes, 0 with a different word" });
    expect(await stored(tab("gilmore"))).toMatchObject({ model: SCRIBE, differences: [] });
    expect(await stored(tab("sawyer"))).toBeUndefined();
    // And then for the other. A quote that has been heard is not sent again.
    says(tab("sawyer"), (printed) => printed);
    asked.length = 0;
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toMatchObject({ heard: 1, noOpinion: 0, said: "2 quotes, 0 with a different word" });
    expect(asked.map((request) => request.quote)).toEqual(["denver-13100/sawyer/0"]);
    expect((await made()).filter((step) => step.step === "hearing again")).toHaveLength(1);
  });

  it("leaves the tab untouched when it wrote nothing, or could not be reached to hear a difference again", async () => {
    const { t, quotes, tab, stored } = await street();
    const { asked, says } = gateway(quotes);
    says(tab("gilmore"), "");
    says(tab("sawyer"), (printed) => printed.replace("3%", "30%"), 429);
    const done = await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once });
    expect(done).toMatchObject({ heard: 0, noOpinion: 2, said: null });
    expect(done.why).toMatch(/^elevenlabs\/scribe-v2 (wrote nothing for the quote\.|could not be reached\. Transcription failed \(429\))/);
    expect(asked).toHaveLength(3);
    expect(await stored(tab("gilmore"))).toBeUndefined();
    // One listen with a difference is not kept: a difference has to come back.
    expect(await stored(tab("sawyer"))).toBeUndefined();
  });

  it("does not ask a model that is not one of the other listeners", async () => {
    const { t, quotes, tab, stored } = await street();
    const { asked } = gateway(quotes);
    await expect(t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], listener: "assemblyai/universal-3-6-pro", ...once })).rejects.toThrow("is not one of the other listeners");
    expect(asked).toHaveLength(0);
    // The other of the two can be asked for by name.
    await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], listener: WHISPER, ...once });
    expect(asked.every((request) => request.model === WHISPER)).toBe(true);
    expect(await stored(tab("gilmore"))).toMatchObject({ model: WHISPER });
  });
});

describe("a meeting's own run", () => {
  it("has its quotes heard again as soon as it is posted", async () => {
    const { t, quotes, tab, stored, made } = await street();
    const { asked, says } = gateway(quotes);
    says(tab("gilmore"), (printed) => printed.replace("gross", "growth"));
    // Posting scheduled the listening. Nothing has been heard until the clock moves.
    expect(asked).toHaveLength(0);
    expect(await stored(tab("gilmore"))).toBeUndefined();
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await stored(tab("gilmore"))).toMatchObject({ differences: [{ at: 14, words: 1, heard: "growth", marked: true }] });
    expect(await stored(tab("sawyer"))).toMatchObject({ differences: [], apart: false });
    expect((await made()).map(({ step, detail }) => [step, detail])).toEqual([
      ["listening", "0"],
      ["reading", "1 roll call, 1 decision"],
      ["writing", null],
      ["cutting", "13"],
      ["hearing again", "2 quotes, 1 with a different word"],
    ]);
  });

  it("is not held up or taken down by a listener that cannot be reached", async () => {
    const { t, quotes, tab, stored } = await street();
    const { says } = gateway(quotes);
    says(tab("gilmore"), 500);
    says(tab("sawyer"), 500);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await stored(tab("gilmore"))).toBeUndefined();
    const pole = await t.query(api.poles.pole, { key: "denver-13100" });
    expect(pole).toMatchObject({ stage: "posted" });
    expect(pole?.flyers).toHaveLength(1);
  });
});

describe("hearing again the quotes that are already up", () => {
  const KEYS = ["denver-13100", "denver-13112"];

  it("goes through every meeting, a few quotes at a time, and only the quotes with no second hearing", async () => {
    const { t, quotes, tab, stored } = await street(KEYS, 2, true);
    const { asked, atOnce, says } = gateway(quotes);
    // One of the eight was heard before, and before marks were weighed: its difference says nothing about its mark.
    const before: NonNullable<Doc<"tabs">["remark"]>["heardAgain"] = { model: SCRIBE, listens: ["as it was heard before"], differences: [{ at: 0, words: 1, heard: "as" }], apart: false };
    await t.run(async (ctx) => {
      const row = (await ctx.db.get(tab("gilmore").tabId))!;
      await ctx.db.patch(row._id, { remark: { ...row.remark!, heardAgain: before } });
    });
    says(tab("sawyer", "denver-13112", 1), (printed) => printed.replace("voters", "motors"));

    expect(await t.query(internal.tabs.secondHearings, {})).toMatchObject({ quotes: 8, heardAgain: 1, waiting: 7, differ: 1, marked: 1 });
    // With no meeting named it takes the meetings that have quotes waiting, the first now and the rest after it.
    const first = await t.action(internal.assemblyai.listenAgainToQuotes, once);
    expect(first.next).toHaveLength(1);
    expect([...KEYS].sort()).toEqual([first.meeting, ...first.next].sort());
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // Seven quotes, and one of them twice because it differed.
    expect(asked).toHaveLength(8);
    expect(asked.some((request) => request.quote === "denver-13100/gilmore/0")).toBe(false);
    expect(atOnce()).toBe(3);
    expect(await stored(tab("gilmore"))).toEqual(before);
    for (const quote of quotes) expect(await stored(quote)).toBeDefined();

    const status = await t.query(internal.tabs.secondHearings, {});
    expect(status).toMatchObject({ quotes: 8, heardAgain: 8, waiting: 0, differ: 2, marked: 2 });
    expect(status.meetings.find((meeting) => meeting.meeting === "denver-13112")).toMatchObject({
      quotes: 4, heardAgain: 4, waiting: 0, differ: 1, marked: 1,
      found: [
        {
          tab: tab("sawyer", "denver-13112", 1).tabId, member: "Sawyer", model: SCRIBE, apart: false, differences: [{ printed: "voters", heard: "motors", marked: true }],
          // Both hearings in full, to read side by side. It was heard twice because it differed.
          printed: SAID[1].sawyer, wrote: [SAID[1].sawyer.replace("voters", "motors"), SAID[1].sawyer.replace("voters", "motors")],
        },
      ],
    });
    expect(await t.query(internal.tabs.secondHearings, { meetingKey: "denver-13100" })).toMatchObject({ quotes: 4, heardAgain: 4, meetings: [{ meeting: "denver-13100" }] });
    for (const key of KEYS) {
      const { made } = (await t.query(api.poles.pole, { key }))!;
      // One in each meeting: the one heard before in the first, the one that differs now in the second.
      expect(made.at(-1)).toMatchObject({ step: "hearing again", detail: "4 quotes, 1 with a different word" });
    }
  });

  it("is safe to run again: nothing is sent and nothing changes", async () => {
    const { t, quotes, stored, made } = await street(KEYS, 2, true);
    const { asked } = gateway(quotes);
    await t.action(internal.assemblyai.listenAgainToQuotes, once);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(asked).toHaveLength(8);
    const kept = await Promise.all(quotes.map(stored));
    const log = await made();

    asked.length = 0;
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, once)).toEqual({ meeting: null, heard: 0, differ: 0, marked: 0, noOpinion: 0, why: null, said: null, next: [] });
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: KEYS, ...once })).toMatchObject({ meeting: "denver-13100", heard: 0, noOpinion: 0 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(asked).toHaveLength(0);
    expect(await Promise.all(quotes.map(stored))).toEqual(kept);
    expect(await made()).toEqual(log);
  });

  it("stops after as many quotes as it is told to try", async () => {
    const { t, quotes } = await street(KEYS, 2, true);
    const { asked } = gateway(quotes);
    const tried = await t.action(internal.assemblyai.listenAgainToQuotes, { limit: 3, ...once });
    expect(tried).toMatchObject({ heard: 3, next: [] });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(asked).toHaveLength(3);
    expect(await t.query(internal.tabs.secondHearings, {})).toMatchObject({ quotes: 8, heardAgain: 3, waiting: 5 });
    // The rest, with a limit that runs over into the next meeting.
    await t.action(internal.assemblyai.listenAgainToQuotes, { limit: 4, ...once });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.query(internal.tabs.secondHearings, {})).toMatchObject({ heardAgain: 7, waiting: 1 });
  });

  it("does not go round a meeting again when nothing in it could be heard", async () => {
    const { t, quotes } = await street(KEYS, 1, true);
    const { asked, says } = gateway(quotes);
    for (const quote of quotes.filter((one) => one.key === "denver-13100")) says(quote, 503);
    await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: KEYS, ...once });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    // Each of the four once: the first meeting's two failed and were left, the second meeting's two were heard.
    expect(asked).toHaveLength(4);
    expect(await t.query(internal.tabs.secondHearings, {})).toMatchObject({ quotes: 4, heardAgain: 2, waiting: 2 });
  });

  it("compares again what was already written, at no cost, and forgets a hearing so it is made afresh", async () => {
    const { t, quotes, tab, stored, made } = await street(["denver-13100"], 1, true);
    const { asked, says } = gateway(quotes);
    says(tab("gilmore"), (printed) => printed.replace("gross", "growth"));
    await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once });
    expect(asked).toHaveLength(3);

    // Nothing has changed in the rules, so nothing changes on the tabs.
    expect(await t.mutation(internal.tabs.compareAgain, { meetingKey: "denver-13100" })).toEqual({ compared: 2, changed: 0, differ: 1, marked: 1, said: "2 quotes, 1 with a different word" });
    // A tab compared under other rules is brought back to what the rules now say, from the words kept on it.
    await t.run(async (ctx) => {
      const row = (await ctx.db.get(tab("gilmore").tabId))!;
      await ctx.db.patch(row._id, { remark: { ...row.remark!, heardAgain: { ...row.remark!.heardAgain!, differences: [], apart: true } } });
    });
    expect(await t.mutation(internal.tabs.compareAgain, { meetingKey: "denver-13100" })).toEqual({ compared: 2, changed: 1, differ: 1, marked: 1, said: "2 quotes, 1 with a different word" });
    expect(await stored(tab("gilmore"))).toMatchObject({ differences: [{ at: 14, words: 1, heard: "growth", marked: true }], apart: false });
    expect(asked).toHaveLength(3);

    // Forgetting one hearing leaves the other, and the log says one is waiting.
    expect(await t.mutation(internal.tabs.forgetSecondHearings, { meetingKey: "denver-13100", tabId: tab("gilmore").tabId })).toEqual({ forgotten: 1, said: "1 of 2 quotes, 0 with a different word" });
    expect(await stored(tab("gilmore"))).toBeUndefined();
    expect(await stored(tab("sawyer"))).toBeDefined();
    expect((await t.run((ctx) => ctx.db.get(tab("gilmore").tabId)))?.remark?.text).toBe(SAID[0].gilmore);
    // Forgetting them all takes the line out of the log, and the next run hears both again.
    expect(await t.mutation(internal.tabs.forgetSecondHearings, { meetingKey: "denver-13100" })).toEqual({ forgotten: 1, said: null });
    expect((await made()).map((step) => step.step)).not.toContain("hearing again");
    asked.length = 0;
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toMatchObject({ heard: 2, differ: 1, marked: 1 });
    expect(asked).toHaveLength(3);
    expect((await made()).filter((step) => step.step === "hearing again")).toHaveLength(1);
  });

  it("weighs the marks of hearings kept before marks were weighed, from what the second model wrote", async () => {
    // Nine quotes on the dev site that ElevenLabs Scribe really heard differently, with what it wrote
    // each time and the differences as they were kept before this: every one of them marked. They are
    // put on the tabs of three meetings here, four quotes to a meeting.
    const KEYS = ["denver-13100", "denver-13112", "denver-13124"];
    const { t, quotes, stored, made } = await street(KEYS, 2, true);
    const { asked } = gateway(quotes);
    expect(live).toHaveLength(9);
    const tabs = live.map((_, i) => quotes[i]);
    expect(tabs.map((quote) => quote.key)).toEqual([...Array.from({ length: 4 }, () => KEYS[0]), ...Array.from({ length: 4 }, () => KEYS[1]), KEYS[2]]);
    await t.run(async (ctx) => {
      for (const [i, one] of live.entries()) {
        const row = (await ctx.db.get(tabs[i].tabId))!;
        const printed = one.printed.split(" ");
        const each = (row.remark!.endMs - row.remark!.startMs) / printed.length;
        const words = printed.map((w, k) => ({ w, s: Math.round(row.remark!.startMs + k * each), e: Math.round(row.remark!.startMs + (k + 0.9) * each) }));
        await ctx.db.patch(row._id, { remark: { ...row.remark!, text: one.printed, words, heardAgain: { model: one.model, listens: one.wrote, differences: one.before, apart: false } } });
      }
    });
    const marks = async () => Promise.all(tabs.map(async (quote) => (await stored(quote))!.differences.map((difference) => difference.marked)));
    const shown = async (i: number) => (await t.query(api.poles.tab, { id: tabs[i].tabId }))!.tab.remark!.heardAgain;

    // Until they are compared again nothing says which differences matter, so a page marks them all.
    expect((await marks()).flat()).toEqual(Array.from({ length: 11 }, () => undefined));
    expect(await t.query(internal.tabs.secondHearings, {})).toMatchObject({ quotes: 12, heardAgain: 9, waiting: 3, differ: 9, marked: 9 });
    expect(await shown(0)).toEqual({ differences: [{ at: 2, words: 1, heard: "a", marked: true }], apart: false });

    expect(await t.mutation(internal.tabs.compareAgain, { meetingKey: KEYS[0] })).toEqual({ compared: 4, changed: 4, differ: 4, marked: 1, said: "4 quotes, 1 with a different word" });
    expect(await t.mutation(internal.tabs.compareAgain, { meetingKey: KEYS[1] })).toEqual({ compared: 4, changed: 4, differ: 4, marked: 1, said: "4 quotes, 1 with a different word" });
    expect(await t.mutation(internal.tabs.compareAgain, { meetingKey: KEYS[2] })).toEqual({ compared: 1, changed: 1, differ: 1, marked: 0, said: "1 of 4 quotes, 0 with a different word" });
    // Nobody was asked to listen: what the model wrote was on the tabs.
    expect(asked).toHaveLength(0);

    const kept = await Promise.all(tabs.map(async (quote) => (await stored(quote))!));
    expect(live.map((one, i) => [one.member, kept[i].differences])).toEqual([
      ["Kashmann", [{ at: 2, words: 1, heard: "a", marked: false }]],
      ["Gonzales-Gutierrez", [{ at: 17, words: 0, heard: "that their", marked: false }]],
      ["Mosley", [{ at: 8, words: 0, heard: "in, you know", marked: false }]],
      ["Hinds", [{ at: 16, words: 0, heard: "us", marked: true }, { at: 28, words: 0, heard: "whatever they're, what-whatever", marked: false }]],
      ["Lewis", [{ at: 8, words: 1, heard: "debarment", marked: true }, { at: 16, words: 1, heard: "debarment", marked: true }]],
      ["Lewis", [{ at: 0, words: 1, heard: "", marked: false }]],
      ["Gonzales-Gutierrez", [{ at: 13, words: 0, heard: "what these", marked: false }]],
      ["Watson", [{ at: 22, words: 0, heard: "to", marked: false }]],
      ["Wang", [{ at: 14, words: 1, heard: "", marked: false }]],
    ]);
    // What the model wrote, and which model, are as they were.
    expect(kept.map(({ model, listens, apart }) => ({ model, listens, apart }))).toEqual(live.map((one) => ({ model: one.model, listens: one.wrote, apart: false })));
    // Two of the nine quotes have a mark now: Hinds's "us" and both of Lewis's "department".
    expect(await t.query(internal.tabs.secondHearings, {})).toMatchObject({ quotes: 12, heardAgain: 9, waiting: 3, differ: 9, marked: 2 });
    expect(await shown(0)).toEqual({ differences: [{ at: 2, words: 1, heard: "a", marked: false }], apart: false });
    expect((await shown(4))?.differences.map(({ at, marked }) => [live[4].printed.split(" ")[at], marked])).toEqual([["department", true], ["department", true]]);
    expect((await made(KEYS[0])).at(-1)).toMatchObject({ step: "hearing again", detail: "4 quotes, 1 with a different word" });

    // And again changes nothing.
    for (const key of KEYS) expect(await t.mutation(internal.tabs.compareAgain, { meetingKey: key })).toMatchObject({ changed: 0 });
    expect(await Promise.all(tabs.map(async (quote) => (await stored(quote))!))).toEqual(kept);
  });

  it("leaves alone a meeting that is still going up, and words that were written again since", async () => {
    const { t, quotes, tab, stored } = await street();
    const { asked } = gateway(quotes);
    const meeting = await t.run((ctx) => ctx.db.query("meetings").first());
    await t.run((ctx) => ctx.db.patch(meeting!._id, { status: "cutting" }));
    expect(await t.action(internal.assemblyai.listenAgainToQuotes, { meetingKeys: ["denver-13100"], ...once })).toMatchObject({ heard: 0, noOpinion: 0 });
    expect(asked).toHaveLength(0);
    await t.run((ctx) => ctx.db.patch(meeting!._id, { status: "posted" }));

    // A hearing of words that are no longer the tab's is not kept against the new ones.
    const row = (await t.run((ctx) => ctx.db.get(tab("gilmore").tabId)))!;
    const kept = await t.mutation(internal.tabs.keepSecondHearings, {
      meetingKey: "denver-13100", ms: 0,
      heard: [{ tabId: row._id, of: { startMs: row.remark!.startMs - 1000, endMs: row.remark!.endMs }, model: SCRIBE, listens: ["some other words entirely"] }],
    });
    expect(kept).toEqual({ kept: 0, differ: 0, marked: 0, said: null });
    expect(await stored(tab("gilmore"))).toBeUndefined();
  });
});
