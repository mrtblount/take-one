// The damage study as a test: the accidents of tests/reader/damage.ts applied to real meetings with
// fixed seeds, the same seeds `npx tsx eval/damage.ts` uses, so a trial here is a trial there.
//
// The whole study takes minutes and is run by hand (eval/README.md, 2026-12-28 04:50). This file keeps
// a small part of it in the test run: the accidents to a block list and to the words that tie a roll
// call to its item, on two Denver meetings. What it holds to is the reader's rule, not a rate: an
// accident may cost rows; it may not put a vote on an item the roll call was not on.

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { accident, DEVELOPMENT, load, study } from "../../eval/damage";
import type { Tally } from "../../eval/damage";
import { KINDS } from "./damage";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const have = (key: string) => ["data/cities.json", `data/transcripts/${key}.words.json`, `data/agenda/${key}.json`, `data/official/${key}.json`].every((file) => existsSync(resolve(root, file)));

/** What an accident can do to a list of numbers, or to the number that says what a roll call is on. */
const LISTS_AND_LEADS = [
  "number in pieces",
  "stray piece after a number",
  "filler in a list",
  "number written twice",
  "two numbers joined",
  "number broken off and said again",
  "list started over",
  "aside inside a list",
  "word between two numbers of a list",
  "number loses a digit",
  "number with a digit heard wrong",
  "file number written another way",
  "result not written",
  "sentence ended early",
  "sentence run on",
];
const sum = (tallies: Tally[], pick: (tally: Tally) => number) => tallies.reduce((total, tally) => total + pick(tally), 0);
const of = (tallies: Tally[], kind: string) => tallies.filter((tally) => tally.kind === kind);

describe("the damage study", () => {
  it("reads the meetings eval/local.ts reads", () => {
    const local = readFileSync(resolve(root, "eval/local.ts"), "utf8");
    const list = local.slice(local.indexOf("const DEVELOPMENT = ["), local.indexOf("];", local.indexOf("const DEVELOPMENT = [")));
    expect(DEVELOPMENT).toEqual([...list.matchAll(/"((?:denver|pittsburgh|oakland)-\d+)"/g)].map((match) => match[1]));
  });

  it("says of every kind of accident where it was seen, and knows the kinds this file names", () => {
    expect(KINDS.every((kind) => kind.seen.length > 0)).toBe(true);
    const known = new Set(KINDS.map((kind) => kind.name));
    expect(LISTS_AND_LEADS.filter((name) => !known.has(name))).toEqual([]);
  });
});

// denver-13025: a block list short enough to stand inside the words that introduce its roll call, after
// sixteen bills read out for introduction and several items called out. denver-13112: items called out
// and postponed one after another, each roll call named by one number.
const studied = ["denver-13025", "denver-13112"];
describe.runIf(studied.every(have))("accidents to a block list and to the words that tie a roll call to its item", () => {
  const TRIALS = 3;
  const results = new Map<string, Tally[]>();
  const tallies = (key: string) => {
    if (!results.has(key)) results.set(key, study(load(key), LISTS_AND_LEADS, TRIALS, null));
    return results.get(key) ?? [];
  };

  for (const key of studied) {
    it(`${key}: no accident states a vote wrongly, puts an item on a roll call that did not have it, or states a bill the clerk has no vote on`, { timeout: 120_000 }, () => {
      const found = tallies(key);
      expect(sum(found, (tally) => tally.accidents)).toBeGreaterThan(30);
      expect(found.flatMap((tally) => tally.examples.map((example) => `${tally.kind}: ${example.what}`))).toEqual([]);
    });
  }

  it("denver-13025: the list is read through numbers run together, written with other dashes, broken off and started over", { timeout: 120_000 }, () => {
    const found = tallies("denver-13025");
    for (const kind of ["two numbers joined", "file number written another way", "number broken off and said again", "list started over", "number written twice"]) {
      expect(sum(of(found, kind), (tally) => tally.accidents)).toBe(TRIALS);
      expect({ kind, rowsLost: sum(of(found, kind), (tally) => tally.rowsLost) }).toEqual({ kind, rowsLost: 0 });
    }
  });
});

// Single accidents of the study that put a vote on an item the roll call was not on, as the reader
// stood on main before this file was written. Each is named by its seed.
const stated: { key: string; kind: string; trial: number; what: string; was: string }[] = [
  {
    key: "denver-13025",
    kind: "word between two numbers of a list",
    trial: 0,
    what: "“also” before 1497,",
    was: "the list could no longer be read, and the block vote was stated on fifteen bills read out for introduction before it",
  },
  {
    key: "denver-13112",
    kind: "number loses a digit",
    trial: 1,
    what: "260502. written as 26050.",
    was: "twelve noes were stated on 26-1708, postponed a minute before, along with 26-0502",
  },
  {
    key: "denver-13100",
    kind: "result not written",
    trial: 2,
    what: "“The motion to take Council Bill 261843 out of order has passed.” not written",
    was: "the motion to take 26-1843 out of order “to after the public hearing and vote on Council Bills 1844 and 1845” was stated on those two bills as well",
  },
  {
    key: "denver-13041",
    kind: "result not written",
    trial: 17,
    what: "“Proclamation 2617-15 has been adopted.” not written",
    was: "the vote on the proclamation was stated on a letter read out under communications as well",
  },
  {
    key: "denver-13049",
    kind: "result not written",
    trial: 23,
    what: "“Proclamation 26-1764 has been adopted.” not written",
    was: "the vote on the proclamation was stated on a letter read out under communications",
  },
];
describe.runIf(stated.every((one) => have(one.key)))("accidents that put a vote on an item the roll call was not on", () => {
  for (const one of stated) {
    it(`${one.key}, ${one.kind}, trial ${one.trial}: no longer (${one.was})`, { timeout: 120_000 }, () => {
      const result = accident(load(one.key), one.kind, one.trial);
      expect(result?.what.join("; ")).toContain(one.what);
      expect({ misplaced: result?.change.misplaced, wrong: result?.change.wrong, notRecorded: result?.change.notRecorded }).toEqual({ misplaced: [], wrong: [], notRecorded: [] });
    });
  }
});

describe.runIf(have("denver-13025"))("known, not fixed", () => {
  it("denver-13025, number with a digit heard wrong, trial 8: a number the list leaves out is stated with the block", { timeout: 120_000 }, () => {
    // "1514, 1515, 1509" with 1515 written "1512": 26-1512 is on the agenda, was postponed earlier in
    // the meeting, and steps out of the agenda's order here, so the list leaves it out. The list is
    // short enough to stand inside the words that introduce the roll call, where its numbers are also
    // read one by one, and that reading has one more item and is taken. Making the list the whole
    // reading closed this and cost thirty decisions on unseen meetings (eval/README.md, 2026-12-28
    // 06:00). When this test fails because 26-1512 is no longer tied, the gap is closed.
    const result = accident(load("denver-13025"), "number with a digit heard wrong", 8);
    expect(result?.what.join("; ")).toContain("1515, written as 1512,");
    expect(result?.change.misplaced).toEqual(["26-1512 at 5:42:24"]);
    expect(result?.change.wrong).toEqual([]);
  });
});
