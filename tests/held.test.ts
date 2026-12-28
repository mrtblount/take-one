import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HELD_AT_MOST, letGo, startsEarly, whenDrawing } from "../src/street/held";

/** A browser's frames, drawn one at a time by the test, each at the time the test says. */
function frames() {
  let now = 0;
  let asked: Array<{ id: number; look: () => void }> = [];
  let ids = 0;
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("requestAnimationFrame", (look: () => void) => {
    asked.push({ id: ++ids, look });
    return ids;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    asked = asked.filter((frame) => frame.id !== id);
  });
  return {
    /** Draws the next frame, `after` milliseconds on from the one before. Says whether anything was looking. */
    draw(after: number) {
      now += after;
      const looking = asked;
      asked = [];
      looking.forEach(({ look }) => look());
      return looking.length > 0;
    },
  };
}

describe("waiting until the browser is drawing again", () => {
  let browser: ReturnType<typeof frames>;
  beforeEach(() => {
    browser = frames();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lets go in the first frame that follows close on the one before", () => {
    const then = vi.fn();
    whenDrawing(then);
    browser.draw(16);
    expect(then).toHaveBeenCalledTimes(1);
    // And it has done: nothing is looking any more.
    expect(browser.draw(16)).toBe(false);
  });

  it("holds through a long frame, and lets go when two come close together", () => {
    const then = vi.fn();
    whenDrawing(then);
    // The first frame of a pole takes this long to draw.
    browser.draw(240);
    expect(then).not.toHaveBeenCalled();
    browser.draw(110);
    expect(then).not.toHaveBeenCalled();
    browser.draw(17);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("takes a frame at 30 a second for drawing at its own pace", () => {
    const then = vi.fn();
    whenDrawing(then);
    browser.draw(200);
    browser.draw(34);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("lets go after the longest hold, however far apart the frames still are", () => {
    const then = vi.fn();
    whenDrawing(then);
    for (let held = 0; held + 120 <= HELD_AT_MOST; held += 120) {
      browser.draw(120);
      expect(then).not.toHaveBeenCalled();
    }
    browser.draw(120);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("does not let go of what is not on the page yet, and goes on looking for it", () => {
    const then = vi.fn();
    let isThere = false;
    whenDrawing(then, () => isThere);
    for (let frame = 0; frame < 20; frame++) expect(browser.draw(16)).toBe(true);
    expect(then).not.toHaveBeenCalled();
    isThere = true;
    browser.draw(16);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("holds what has just come onto the page through its own long first frame", () => {
    const then = vi.fn();
    let isThere = false;
    whenDrawing(then, () => isThere);
    browser.draw(16);
    isThere = true;
    // The frame that first has it follows a long one: the browser was making the picture.
    browser.draw(180);
    expect(then).not.toHaveBeenCalled();
    browser.draw(16);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("never calls once it is stopped", () => {
    const then = vi.fn();
    const stop = whenDrawing(then);
    stop();
    expect(browser.draw(16)).toBe(false);
    expect(then).not.toHaveBeenCalled();
  });
});

describe("letting go", () => {
  /** An animation in this state, and the record of whether it was played. */
  const animation = (playState: AnimationPlayState) => {
    const played = vi.fn();
    return { played, it: { playState, play: played } as unknown as Animation };
  };

  it("plays what is held, and leaves alone what is running or has run its course", () => {
    const held = animation("paused");
    const running = animation("running");
    const over = animation("finished");
    const idle = animation("idle");
    letGo([held.it, running.it, over.it, idle.it]);
    expect(held.played).toHaveBeenCalledTimes(1);
    // Playing one that is over would run it again.
    expect(over.played).not.toHaveBeenCalled();
    expect(running.played).not.toHaveBeenCalled();
    expect(idle.played).not.toHaveBeenCalled();
  });
});

describe("which browsers start the clock early", () => {
  afterEach(() => vi.unstubAllGlobals());
  const as = (vendor: string) => vi.stubGlobal("navigator", { vendor });

  it("is Safari, and whatever else gives Apple as its vendor", () => {
    as("Apple Computer, Inc.");
    expect(startsEarly()).toBe(true);
  });

  it("is not Chrome, nor Firefox", () => {
    as("Google Inc.");
    expect(startsEarly()).toBe(false);
    as("");
    expect(startsEarly()).toBe(false);
  });
});
