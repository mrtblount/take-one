import { describe, expect, it } from "vitest";
import type { FlyerView, TabView } from "../convex/views";
import { exampleFlyer, nextToTake } from "../src/flyer/next";
import { tornFrom, without } from "../src/pocket/back";

/** A tab in as few words as these need: who, how, and whether there is a voice behind it. */
const tab = (id: string, more: Partial<TabView> = {}) =>
  ({ id, state: "posted", vote: "aye", clipUrl: "clip", answer: { heard: "Aye.", atMs: 0 }, remark: null, ...more }) as TabView;
const speaker = (id: string, more: Partial<TabView> = {}) => tab(id, { remark: { startMs: 0, endMs: 9000 } as TabView["remark"], ...more });
const silent = (id: string) => tab(id, { clipUrl: null, answer: null });
const flyer = (id: string, ...tabs: TabView[]) => ({ id, tabs }) as FlyerView;

const POLE = {
  flyers: [flyer("one", tab("1a"), tab("1b")), flyer("two", speaker("2a"), tab("2b"), silent("2c")), flyer("three", silent("3a")), flyer("four", tab("4a"))],
  takeFirst: "2a",
};
const example = (...torn: string[]) => exampleFlyer(POLE, new Set(torn))?.id;

describe("the example on the landing page", () => {
  it("is the lead flyer while there is a voice left on it", () => {
    expect(example()).toBe("two");
    expect(example("2a")).toBe("two");
  });

  it("is the next one down that has a voice left, once the lead is stripped", () => {
    expect(example("2a", "2b")).toBe("four");
  });

  it("starts again at the top of the pole after the last one", () => {
    expect(example("2a", "2b", "4a")).toBe("one");
  });

  it("is the lead flyer as it is when every voice has been torn off", () => {
    expect(example("1a", "1b", "2a", "2b", "4a")).toBe("two");
  });

  it("is nothing on a pole without flyers", () => {
    expect(exampleFlyer({ flyers: [], takeFirst: null }, new Set())).toBeUndefined();
  });
});

describe("the tab to take next", () => {
  const next = (...torn: string[]) => nextToTake(flyer("f", speaker("no", { vote: "no" }), speaker("aye"), tab("quiet"), silent("mute")), new Set(torn), "aye")?.id;

  it("is somebody who voted the other way, then whoever else has a voice, and then nobody", () => {
    expect([next(), next("aye"), next("aye", "no"), next("aye", "no", "quiet")]).toEqual(["aye", "no", "quiet", undefined]);
  });
});

describe("putting tabs back", () => {
  it("finds the ones that came off one flyer", () => {
    expect(tornFrom(["a", "b", "c"], new Set(["c", "x", "a"]))).toEqual(["a", "c"]);
    expect(tornFrom(["a"], new Set())).toEqual([]);
  });

  it("leaves the rest of the pocket as it was, in its order", () => {
    const pocket = [{ id: "x" }, { id: "a" }, { id: "y" }, { id: "b" }];
    expect(without(pocket, ["a", "b", "nowhere"])).toEqual([{ id: "x" }, { id: "y" }]);
    expect(without(pocket, ["x", "a", "y", "b"])).toEqual([]);
    expect(pocket).toHaveLength(4);
  });
});
