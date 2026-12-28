import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINGER, NEXT, REST, STRAY, WARM, onePaper, paperFor, watchPointer } from "../src/tip/rest";

const at = (clientX: number, clientY: number) => ({ clientX, clientY });

describe("a pointer that moved, and a page that moved under it", () => {
  it("has not moved when something lands under it where it lies", () => {
    const pointer = watchPointer();
    pointer.moved(at(600, 300));
    pointer.moved(at(640, 320));
    // The page changes. The browser says the pointer has come onto whatever is there now.
    expect(pointer.came(at(640, 320))).toBe(false);
    // Safari then says it moved, to where it already was.
    expect(pointer.moved(at(640, 320))).toBe(false);
  });

  it("has moved as soon as it is anywhere else, by however little", () => {
    const pointer = watchPointer();
    pointer.moved(at(640, 320));
    expect(pointer.came(at(640, 320))).toBe(false);
    expect(pointer.moved(at(641, 320))).toBe(true);
    expect(pointer.moved(at(641, 320))).toBe(false);
    expect(pointer.moved(at(641, 318))).toBe(true);
  });

  it("came by moving when it comes onto a thing from somewhere else", () => {
    const pointer = watchPointer();
    pointer.moved(at(100, 100));
    // The browser tells of coming onto a thing first, and of the move that brought it there after.
    const onto = at(180, 140);
    expect(pointer.came(onto)).toBe(true);
    expect(pointer.moved(onto)).toBe(true);
    expect(pointer.at()).toEqual({ x: 180, y: 140 });
  });

  it("is not taken to have moved the first time it is seen", () => {
    const fresh = watchPointer();
    expect(fresh.at()).toBeNull();
    expect(fresh.moved(at(50, 60))).toBe(false);
    const other = watchPointer();
    // A page that opens under a pointer: it is on something, and nobody put it there.
    expect(other.came(at(50, 60))).toBe(false);
    expect(other.moved(at(50, 60))).toBe(false);
    expect(other.moved(at(53, 62))).toBe(true);
  });

  it("says the same of one event however often it is asked", () => {
    const pointer = watchPointer();
    pointer.moved(at(10, 10));
    const move = at(30, 10);
    expect(pointer.moved(move)).toBe(true);
    expect(pointer.moved(move)).toBe(true);
    expect(pointer.moved(at(30, 10))).toBe(false);
  });
});

describe("one thing's paper", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A thing, and everything that was done to its paper. `point` is a pointer that moved, and is on it there. */
  const thing = ({ warm = false, still = true } = {}) => {
    const told = { warm, still, ups: 0, downs: 0 };
    const paper = paperFor({ up: () => told.ups++, down: () => told.downs++, warm: () => told.warm });
    const point = (x: number, y = 100) => paper.pointed({ x, y }, () => told.still);
    return { paper, told, point, isUp: () => told.ups > told.downs };
  };
  const pass = (ms: number) => vi.advanceTimersByTime(ms);

  it("comes up once the pointer has lain still for a quarter of a second, and not before", () => {
    const { point, isUp } = thing();
    point(200, 100);
    pass(REST - 1);
    expect(isUp()).toBe(false);
    pass(1);
    expect(isUp()).toBe(true);
    expect(REST).toBeGreaterThanOrEqual(200);
    expect(REST).toBeLessThanOrEqual(350);
  });

  it("does not come up for a pointer on its way across, however slowly it crosses", () => {
    const { paper, told, point } = thing();
    // A wide sign crossed at a crawl: 600 px in nearly five seconds, on the thing nineteen times as long as REST.
    for (let x = 0; x <= 600; x += 2) {
      point(x);
      pass(16);
    }
    paper.left();
    pass(1000);
    expect(told.ups).toBe(0);
  });

  it("comes up a quarter of a second after the pointer stops, wherever on the thing that is", () => {
    const { point, isUp } = thing();
    for (let x = 0; x <= 60; x += 12) {
      point(x);
      pass(16);
    }
    pass(REST - 17);
    expect(isUp()).toBe(false);
    pass(1);
    expect(isUp()).toBe(true);
  });

  it("takes a hand that trembles to be lying still", () => {
    const { point, isUp } = thing();
    point(200, 100);
    pass(100);
    point(200 + STRAY, 100);
    pass(100);
    point(198, 102);
    pass(REST - 200);
    expect(isUp()).toBe(true);
  });

  it("gives up waiting when the pointer leaves", () => {
    const { paper, told, point } = thing();
    point(200, 100);
    pass(REST - 50);
    paper.left();
    pass(1000);
    expect(told.ups).toBe(0);
  });

  it("stays down if the thing is no longer under the pointer when the wait ends", () => {
    const { told, point } = thing({ still: false });
    point(200, 100);
    pass(REST * 2);
    expect(told.ups).toBe(0);
    // Pointed at again, where it is now, it comes up.
    told.still = true;
    point(230, 100);
    pass(REST);
    expect(told.ups).toBe(1);
  });

  it("goes soon after the pointer has left, and not at once", () => {
    const { paper, point, isUp } = thing();
    point(200, 100);
    pass(REST);
    paper.left();
    pass(LINGER - 1);
    expect(isUp()).toBe(true);
    pass(1);
    expect(isUp()).toBe(false);
    expect(LINGER).toBeLessThanOrEqual(200);
  });

  it("stays while the pointer is on the paper itself, or back on the thing", () => {
    const { paper, point, isUp } = thing();
    point(200, 100);
    pass(REST);
    paper.left();
    pass(LINGER - 20);
    paper.onPaper();
    pass(5000);
    expect(isUp()).toBe(true);
    paper.left();
    pass(LINGER - 20);
    point(205, 100);
    pass(5000);
    expect(isUp()).toBe(true);
    paper.left();
    pass(LINGER);
    expect(isUp()).toBe(false);
  });

  it("comes sooner beside a paper that is up, but still not for a pointer on its way across", () => {
    const beside = thing({ warm: true });
    beside.point(200, 100);
    pass(NEXT - 1);
    expect(beside.isUp()).toBe(false);
    pass(1);
    expect(beside.isUp()).toBe(true);
    expect(NEXT).toBeLessThan(REST);

    const crossed = thing({ warm: true });
    for (let x = 0; x <= 300; x += 10) {
      crossed.point(x);
      pass(15);
    }
    crossed.paper.left();
    pass(1000);
    expect(crossed.told.ups).toBe(0);
  });

  it("is up at once for the keyboard, and down at once when the keyboard leaves", () => {
    const { paper, isUp } = thing();
    paper.focused();
    expect(isUp()).toBe(true);
    paper.blurred();
    expect(isUp()).toBe(false);
  });

  it("is not taken from the keyboard by a pointer passing over it", () => {
    const { paper, point, isUp } = thing();
    paper.focused();
    point(200, 100);
    paper.left();
    pass(5000);
    expect(isUp()).toBe(true);
  });

  it("comes down at Escape, and stays down until the pointer has been away", () => {
    const { paper, told, point, isUp } = thing();
    point(200, 100);
    pass(REST);
    paper.putDown();
    expect(isUp()).toBe(false);
    point(230, 100);
    pass(5000);
    expect(isUp()).toBe(false);
    paper.left();
    point(230, 100);
    pass(REST);
    expect(isUp()).toBe(true);
    expect(told.ups).toBe(2);
  });

  it("comes back for the keyboard after Escape", () => {
    const { paper, isUp } = thing();
    paper.focused();
    paper.putDown();
    expect(isUp()).toBe(false);
    paper.blurred();
    paper.focused();
    expect(isUp()).toBe(true);
  });

  it("comes down when another thing's goes up, and asks for nothing after the thing is gone", () => {
    const { paper, told, point, isUp } = thing();
    point(200, 100);
    pass(REST);
    paper.taken();
    expect(isUp()).toBe(false);
    paper.left();
    point(200, 100);
    paper.stop();
    pass(5000);
    expect(told.ups).toBe(1);
    expect(told.downs).toBe(1);
  });
});

describe("the one paper that is up", () => {
  it("takes down the one before it", () => {
    const papers = onePaper(() => 0);
    const taken: string[] = [];
    const first = () => taken.push("first");
    const second = () => taken.push("second");
    papers.put(first);
    papers.put(second);
    expect(taken).toEqual(["first"]);
    papers.clear();
    expect(taken).toEqual(["first", "second"]);
  });

  it("is warm while one is up, and for a moment after the last came down", () => {
    let now = 1000;
    const papers = onePaper(() => now);
    expect(papers.warm()).toBe(false);
    const down = () => {};
    papers.put(down);
    now += 60_000;
    expect(papers.warm()).toBe(true);
    papers.gone(down);
    now += WARM - 1;
    expect(papers.warm()).toBe(true);
    now += 1;
    expect(papers.warm()).toBe(false);
  });

  it("is not told it is cold by a paper that was already replaced", () => {
    const papers = onePaper(() => 0);
    const first = () => {};
    const second = () => {};
    papers.put(first);
    papers.put(second);
    papers.gone(first);
    expect(papers.warm()).toBe(true);
  });
});
