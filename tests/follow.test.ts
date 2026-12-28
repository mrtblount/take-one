import { describe, expect, it } from "vitest";
import { glide, keepInSight, more, movedByHand, tooTight } from "../src/tear/follow";

/** Ten lines of words in a card with room for four of them. */
const LINE = 28;
const sheet = (at = 0) => ({ at, shows: 4 * LINE, long: 10 * LINE });
const word = (line: number) => ({ top: line * LINE + 2, bottom: line * LINE + 26 });
/** In sight, and not under the torn edge at the foot, unless that is the end of the sheet and there is none. */
const isSeen = (line: number, at: number, { shows, long }: { shows: number; long: number } = sheet()) =>
  word(line).top >= at && word(line).bottom <= at + shows - (at < long - shows ? 11 : 0);

describe("words that keep up with the voice", () => {
  it("stay where they are while the word is in sight, with the next line under it", () => {
    for (const line of [0, 1]) expect(keepInSight(word(line), sheet())).toBe(0);
  });

  it("go up before the word reaches the edge", () => {
    const at = keepInSight(word(3), sheet());
    expect(at).toBeGreaterThan(0);
    expect(isSeen(3, at)).toBe(true);
    expect(isSeen(4, at)).toBe(true);
  });

  it("keep every word in sight from the first line to the last, and stop at the end", () => {
    let at = 0;
    for (let line = 0; line < 10; line++) {
      const next = keepInSight(word(line), sheet(at));
      expect(next).toBeGreaterThanOrEqual(at);
      expect(isSeen(line, next)).toBe(true);
      at = next;
    }
    expect(at).toBe(6 * LINE);
  });

  it("go back to the top when the clip is played again", () => {
    expect(keepInSight(word(0), sheet(6 * LINE))).toBe(0);
  });

  it("have the next line in sight before it is spoken, in the lowest card there is", () => {
    const low = { shows: 76, long: 10 * LINE };
    let at = 0;
    for (let line = 0; line < 9; line++) {
      at = keepInSight(word(line), { ...low, at });
      expect(isSeen(line, at, low)).toBe(true);
      expect(isSeen(line + 1, at, low)).toBe(true);
    }
  });

  it("put the word in the middle where there is room for hardly more than its own line", () => {
    const at = keepInSight(word(5), { at: 0, shows: 40, long: 10 * LINE });
    expect(word(5).top - at).toBe(8);
    expect(at + 40 - word(5).bottom).toBe(8);
  });

  it("do not move on a sheet that fits", () => {
    expect(keepInSight(word(3), { at: 0, shows: 280, long: 280 })).toBe(0);
  });

  it("glide, never past where they are going, and arrive", () => {
    let at = 0;
    for (let frame = 0; frame < 60; frame++) {
      const next = glide(at, 56, 16);
      expect(next).toBeGreaterThanOrEqual(at);
      expect(next).toBeLessThanOrEqual(56);
      at = next;
    }
    expect(at).toBe(56);
    expect(glide(56, 0, 1000)).toBe(0);
  });
});

describe("a sheet that is moved by hand", () => {
  it("is known by not being where it was put", () => {
    expect(movedByHand(40, sheet(40))).toBe(false);
    // A browser may keep whole pixels only.
    expect(movedByHand(40.6, sheet(40))).toBe(false);
    expect(movedByHand(40, sheet(60))).toBe(true);
    expect(movedByHand(40, sheet(10))).toBe(true);
  });

  it("is not one that the browser moved because it became shorter", () => {
    expect(movedByHand(168, { at: 100, shows: 4 * LINE, long: 100 + 4 * LINE })).toBe(false);
  });
});

describe("what a card that is too long shows of it", () => {
  it("has a torn edge only where there is more", () => {
    expect(more(sheet(0))).toEqual({ above: false, below: true });
    expect(more(sheet(50))).toEqual({ above: true, below: true });
    expect(more(sheet(6 * LINE))).toEqual({ above: true, below: false });
    expect(more({ at: 0, shows: 280, long: 280 })).toEqual({ above: false, below: false });
  });

  it("moves all of the card once the words have next to no room, but not for words that are short", () => {
    expect(tooTight({ at: 0, shows: 80, long: 280 }, 76)).toBe(false);
    expect(tooTight({ at: 0, shows: 40, long: 280 }, 76)).toBe(true);
    expect(tooTight({ at: 0, shows: 42, long: 42 }, 76)).toBe(false);
  });
});
