import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { disputeInWords, heardAgain, secondOpinions, withUnsure, type SecondListen } from "../convex/hearing";
import { findRollCalls, readMeeting } from "../convex/reader";
import { excerpt } from "./reader/helpers";

// What two other speech models heard over three real roll calls of the Denver meeting of 2026-12-14:
// two amendments the clerk announced as failing with "7 nays", and the vote on the pay-raise bill.
const second = JSON.parse(readFileSync("tests/fixtures/denver-13100-second-listens.json", "utf8")) as SecondListen[];

function opinionsOn(name: string) {
  const { words, roster } = excerpt(name);
  const rollCalls = findRollCalls(words, roster);
  const disputes = secondOpinions(words, roster, rollCalls, second);
  return { disputes, words: withUnsure(words, rollCalls, disputes) };
}

describe("a second opinion on a roll call", () => {
  it("marks the one answer another model heard differently, in each of the two amendment votes", () => {
    const { disputes, words } = opinionsOn("denver-13100-amendments");
    // The first model wrote "Torres? Aye." both times. Another heard "Torres? Nay." both times.
    expect(disputes.map((dispute) => dispute.memberId)).toEqual(["torres", "torres"]);
    expect(disputes.every((dispute) => dispute.heard === "Aye.")).toBe(true);
    expect(disputes.every((dispute) => dispute.others.every((other) => other.heard === "Nay."))).toBe(true);
    const unsure = words.filter((word) => word.unsure);
    expect(unsure.map((word) => word.w)).toEqual(["Aye.", "Aye."]);
  });

  it("leaves every other answer in those roll calls as heard", () => {
    const { words } = opinionsOn("denver-13100-amendments");
    const before = excerpt("denver-13100-amendments").words;
    expect(words).toHaveLength(before.length);
    expect(words.filter((word, at) => word.w !== before[at].w)).toHaveLength(0);
    expect(words.filter((word) => word.unsure)).toHaveLength(2);
  });

  it("does not count a model that is unsure of itself as a second opinion", () => {
    // In the first amendment vote one model wrote "Hines? Nay. Aye." Two answers after one name is
    // no opinion, so Hinds's "Aye" stands.
    const { disputes } = opinionsOn("denver-13100-amendments");
    expect(disputes.some((dispute) => dispute.memberId === "hinds")).toBe(false);
  });

  it("disputes nothing when the models agree", () => {
    const { disputes, words } = opinionsOn("denver-13100-pay-raise");
    expect(disputes).toEqual([]);
    expect(words.some((word) => word.unsure)).toBe(false);
  });

  it("says a dispute in plain words", () => {
    const [dispute] = opinionsOn("denver-13100-amendments").disputes;
    expect(disputeInWords(dispute)).toBe("One speech model wrote “Aye” for this answer. Another wrote “Nay”.");
  });

  it("does not hear the same seconds twice when two stretches overlap", () => {
    // The first amendment vote, cut as two stretches that share the middle fifteen seconds.
    const [whole] = second;
    const middle = whole.startMs + 30_000;
    const halves: SecondListen[] = [
      { startMs: whole.startMs, endMs: middle + 15_000, listens: whole.listens.map((listen) => ({ ...listen, words: listen.words.filter((word) => word.s < middle + 15_000) })) },
      { startMs: middle, endMs: whole.endMs, listens: whole.listens.map((listen) => ({ ...listen, words: listen.words.filter((word) => word.s >= middle) })) },
    ];
    const { words, roster } = excerpt("denver-13100-amendments");
    const rollCalls = findRollCalls(words, roster);
    const once = secondOpinions(words, roster, rollCalls, [whole]);
    const twice = secondOpinions(words, roster, rollCalls, halves);
    expect(twice).toEqual(once);
    expect(once).toHaveLength(1);
  });

  it("has nothing to say when no other model listened", () => {
    const { words, roster } = excerpt("denver-13100-amendments");
    expect(secondOpinions(words, roster, findRollCalls(words, roster), [])).toEqual([]);
  });

  it("keeps a dispute only when a second listen disputes the same answer again", () => {
    // Speech models do not always return the same words for the same seconds.
    const { disputes } = opinionsOn("denver-13100-amendments");
    const fluke = { rollCallAtMs: disputes[0].rollCallAtMs, memberId: "hinds", heard: "Aye.", others: [{ model: "elevenlabs/scribe-v2", heard: "Nay." }] };
    expect(heardAgain([...disputes, fluke], disputes)).toEqual(disputes);
    expect(heardAgain(disputes, [])).toEqual([]);
    // The same member in a different roll call is a different answer.
    expect(heardAgain([disputes[0]], [disputes[1]])).toEqual([]);
  });
});

// What the two other models heard over two late roll calls of the same meeting. In the first, the
// first model wrote "Alvidrez. Gilmore. Gonzalez Gutierrez. Aye.": no answer after two names, with
// "11 ayes" announced and ten heard. One other model heard "Gilmore? Aye."
const late = JSON.parse(readFileSync("tests/fixtures/denver-13100-late-second-listens.json", "utf8")) as SecondListen[];

describe("an answer only another model made out", () => {
  const { words, roster, agenda } = excerpt("denver-13100-late");
  const rollCalls = findRollCalls(words, roster);
  const disputes = secondOpinions(words, roster, rollCalls, late);
  const opinions = { disputes, words: withUnsure(words, rollCalls, disputes) };

  it("is not added: a second hearing can only withdraw confidence", () => {
    // Tried, and taken out the same hour. On the first real run a model dropped the name "Gilmore",
    // so the member called before her inherited her aye, and the count was none the wiser.
    expect(opinions.disputes).toEqual([]);
    expect(opinions.words).toHaveLength(words.length);
    expect(opinions.words.some((word) => word.unsure)).toBe(false);
  });

  it("leaves both members blank, with the time to listen at", () => {
    const reading = readMeeting(opinions.words, roster, agenda);
    const decision = reading.decisions.find((candidate) => candidate.items.some((item) => item.fileNumber === "26-1844"));
    const vote = (memberId: string) => decision?.votes.find((entry) => entry.memberId === memberId);
    expect(vote("gilmore")?.vote).toBeNull();
    expect(vote("alvidrez")?.vote).toBeNull();
    expect(vote("gilmore")?.blankReason).toContain("Listen at 3:43");
  });

  it("gives no say to a model that lost its way in a roll call", () => {
    // Over the 3:43 roll call one model wrote the same three words a hundred times.
    const lost = late[0].listens.find((listen) => listen.model === "openai/whisper-large-v3-turbo");
    expect(lost?.words.filter((word) => word.w === "sorry.").length).toBeGreaterThan(40);
    // Make that model's words claim every answer was "Nay.": still nothing is disputed, because it
    // does not agree with the first model on half of what both made out.
    const lying: SecondListen[] = late.map((stretch) => ({ ...stretch, listens: stretch.listens.filter((listen) => listen.model !== "elevenlabs/scribe-v2").map((listen) => ({ ...listen, words: words.filter((word) => word.s >= stretch.startMs && word.s < stretch.endMs).map((word) => ({ ...word, w: /^aye/i.test(word.w) ? "Nay." : word.w })) })) }));
    expect(secondOpinions(words, roster, rollCalls, lying)).toEqual([]);
  });
});
