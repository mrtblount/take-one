import { describe, expect, it } from "vitest";
import { howMany, standAt, type Tried } from "../src/scene/standing";
import { inWords } from "../src/street/street";

const blades = (n: number, height = 34) => Array.from({ length: n }, () => height);
const post = { more: 34, gap: 4 };

describe("how many blades fit", () => {
  it("is all of them when there is just height enough", () => {
    expect(howMany({ blades: blades(3), ...post }, 110)).toBe(3);
  });

  it("keeps a place for the one that says how many more there are", () => {
    // Three would fit in 110, so with four to put up it is two and "and 2 more".
    expect(howMany({ blades: blades(4), ...post }, 110)).toBe(2);
    expect(howMany({ blades: blades(3), ...post }, 109)).toBe(1);
  });

  it("counts a name on two lines as tall as it is", () => {
    expect(howMany({ blades: [34, 54, 34, 34], ...post }, 129)).toBe(1);
    expect(howMany({ blades: [34, 54, 34, 34], ...post }, 130)).toBe(2);
  });

  it("is none when only that one fits, or nothing does", () => {
    expect(howMany({ blades: blades(3), ...post }, 40)).toBe(0);
    expect(howMany({ blades: blades(3), ...post }, -80)).toBe(0);
  });
});

/** A street of up to two poles with so many blades beyond them, about as they measure in a window of 1440. */
const street =
  (beyond: number) =>
  (poles: number): Tried => ({
    stands: [318, 654, 654][poles],
    highest: [198, 472, 640][poles],
    head: 52,
    blades: blades(beyond + 2 - poles),
    ...post,
  });
/** The pocket in a window this tall: its hem, and its tabs, less the street kept clear. */
const pocket = (tall: number, tabs: boolean) => ({
  now: tall - (tabs ? 117 : 66),
  full: tall - 117,
});
/** The foot of the lowest blade that is up. */
function foot(tried: Tried, { room, raise }: { room: number; raise: number }) {
  const up = Math.min(room + 1, tried.blades.length);
  return tried.stands - raise + tried.head + up * 38 - 4;
}

describe("where the signpost stands", () => {
  it("is where it always was when nothing is in its way", () => {
    expect(standAt(2, street(2), pocket(1080, true))).toEqual({ poles: 2, room: 2, raise: 0 });
  });

  it("moves up before it folds anything", () => {
    // Its two blades end at 778 where it always was, and may not go below 744.
    expect(standAt(1, (n) => ({ ...street(2)(n), blades: blades(2) }), pocket(810, false))).toEqual({ poles: 1, room: 2, raise: 34 });
  });

  it("folds the last ones once it is as far up as it goes", () => {
    // Four up end at 854 where it always was, and may not go below 693. A fifth would put it over the pole's sign.
    expect(standAt(1, street(7), pocket(810, true))).toEqual({ poles: 1, room: 3, raise: 161 });
  });

  it("gives a pole a blade instead when there is no room under it", () => {
    expect(standAt(2, street(2), pocket(810, true)).poles).toBe(1);
    expect(standAt(2, street(2), pocket(560, true)).poles).toBe(0);
  });

  it("never brings a pole or takes one away because of what is in the pocket", () => {
    for (let tall = 400; tall < 1200; tall += 7)
      expect(standAt(2, street(5), pocket(tall, false)).poles).toBe(standAt(2, street(5), pocket(tall, true)).poles);
  });

  it("ends above the pocket in every window, and never over the signs above it", () => {
    for (let tall = 420; tall < 1400; tall++)
      for (const beyond of [1, 2, 5, 12])
        for (const tabs of [false, true]) {
          const reach = pocket(tall, tabs);
          const at = standAt(2, street(beyond), reach);
          const tried = street(beyond)(at.poles);
          expect(foot(tried, at)).toBeLessThanOrEqual(reach.now);
          expect(tried.stands - at.raise).toBeGreaterThanOrEqual(tried.highest);
        }
  });
});

describe("names in a sentence", () => {
  it("has an and before the last", () => {
    expect(inWords([])).toBe("");
    expect(inWords(["Other states"])).toBe("Other states");
    expect(inWords(["Twin Peaks", "Indiana’s street", "Other states"])).toBe("Twin Peaks, Indiana’s street and Other states");
  });
});
