import { describe, expect, it } from "vitest";
import { placeOfTip } from "../src/tip/place";

const WINDOW = { width: 1440, height: 900 };
const PAPER = { width: 300, height: 160 };
const thing = (left: number, top: number, width = 60, height = 30) => ({ left, top, right: left + width, bottom: top + height });
const isIn = ({ left, top }: { left: number; top: number }, window = WINDOW) =>
  left >= 8 && top >= 8 && left + PAPER.width <= window.width - 8 && top + PAPER.height <= window.height - 8;

describe("a scrap of paper beside what it is about", () => {
  it("goes on the side that was asked for", () => {
    expect(placeOfTip(thing(600, 300), PAPER, WINDOW, "right").left).toBe(672);
    expect(placeOfTip(thing(600, 300), PAPER, WINDOW, "left").left).toBe(288);
  });

  it("goes on the other side by the edge of the window", () => {
    expect(placeOfTip(thing(1300, 300), PAPER, WINDOW, "right").left).toBe(988);
    expect(placeOfTip(thing(100, 300), PAPER, WINDOW, "left").left).toBe(172);
  });

  it("stays in the window at the top and at the foot of it", () => {
    for (const top of [-20, 0, 870, 899]) expect(isIn(placeOfTip(thing(600, top), PAPER, WINDOW, "right"))).toBe(true);
  });

  it("goes under it where a phone has no room beside it, and over it at the foot of the screen", () => {
    const phone = { width: 390, height: 844 };
    expect(placeOfTip(thing(180, 300), PAPER, phone, "right")).toEqual({ left: 82, top: 342 });
    expect(placeOfTip(thing(180, 780), PAPER, phone, "right")).toEqual({ left: 82, top: 608 });
  });
});
