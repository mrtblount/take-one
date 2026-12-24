import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { disputeInWords, secondOpinions, type SecondListen } from "../convex/hearing";
import { findRollCalls } from "../convex/reader";
import { excerpt } from "./reader/helpers";

// What two other speech models heard over three real roll calls of the Denver meeting of 2026-12-14:
// two amendments the clerk announced as failing with "7 nays", and the vote on the pay-raise bill.
const second = JSON.parse(readFileSync("tests/fixtures/denver-13100-second-listens.json", "utf8")) as SecondListen[];

function opinionsOn(name: string) {
  const { words, roster } = excerpt(name);
  return secondOpinions(words, roster, findRollCalls(words, roster), second);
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
    expect(disputeInWords(dispute)).toBe("One speech model heard “Aye” here and another heard “Nay”.");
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
    expect(twice.disputes).toEqual(once.disputes);
  });

  it("has nothing to say when no other model listened", () => {
    const { words, roster } = excerpt("denver-13100-amendments");
    const alone = secondOpinions(words, roster, findRollCalls(words, roster), []);
    expect(alone.disputes).toEqual([]);
  });
});
