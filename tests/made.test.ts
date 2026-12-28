import { describe, expect, it } from "vitest";
import type { PoleView, TabPage } from "../convex/views";
import { atHand, hasSheet, howItWasMade } from "../src/going-up/made";
import { checksOf } from "../src/pages/checks";

type Made = PoleView["made"];
const step = (name: string, ms: number | null, detail: string | null = null) => ({ step: name, ms, detail });
// The Denver meeting of 2026-12-21, as its run logged it.
const RUN: Made = [step("listening", 8135, "6"), step("reading", 1974, "10 roll calls, 8 decisions"), step("writing", 13819), step("cutting", 5531, "93")];

describe("the run of a meeting in a line", () => {
  it("says what each step did and how long it took", () => {
    expect(howItWasMade(RUN)).toBe("Heard in 8 seconds. Read in 2. Eight flyers written in 14. 93 clips cut in 6.");
  });

  it("says how many quotes a second speech model heard again, and how many differ", () => {
    expect(howItWasMade([...RUN, step("hearing again", 3900, "9 quotes, 1 with a difference")])).toBe(
      "Heard in 8 seconds. Read in 2. Eight flyers written in 14. 93 clips cut in 6. 9 quotes heard again in 4, 1 with a difference.",
    );
    expect(howItWasMade([step("hearing again", 2100, "1 quote, 0 with a difference")])).toBe("1 quote heard again in 2 seconds, none with a difference.");
  });

  it("says so while some quotes still wait to be heard again", () => {
    expect(howItWasMade([...RUN, step("hearing again", 61_000, "5 of 9 quotes, 2 with a difference")])).toContain("5 of 9 quotes heard again in 1 minute 1 second, 2 with a difference.");
  });

  it("says nothing about a second hearing the log does not put in those words", () => {
    expect(howItWasMade([...RUN, step("hearing again", 3900, "something else")])).toBe(howItWasMade(RUN));
    expect(howItWasMade([...RUN, step("hearing again", 3900)])).toBe(howItWasMade(RUN));
  });

  it("gives a sheet to each step of putting the pole up, and none to what is done once it is up", () => {
    expect([...RUN, step("hearing again", 3900, "9 quotes, 1 with a difference")].filter(hasSheet).map((one) => one.step)).toEqual(["listening", "reading", "writing", "cutting"]);
    expect(atHand(RUN, 3)).toBe("93 clips to cut.");
  });
});

describe("what was checked on a tab that prints a member's words", () => {
  type Remark = NonNullable<TabPage["tab"]["remark"]>;
  const page = (heardAgain: Remark["heardAgain"] | undefined) =>
    ({
      tab: { vote: "no", remark: { startMs: 0, endMs: 9000, text: "", words: [], heardAgain }, checks: { quoteFound: true, inOwnTurn: true, nameOnRoster: true, matchesClerk: null } },
      flyer: { outcome: { ayes: 8, noes: 5, absent: 0, abstain: 0 } },
      city: { seats: 13 },
    }) as unknown as TabPage;
  const second = (heardAgain: Remark["heardAgain"] | undefined) => checksOf(page(heardAgain), "8 ayes")[1];

  it("says a second speech model heard the same words", () => {
    expect(second({ differences: [], apart: false })).toEqual({ text: "A second speech model heard the same words.", passed: true });
  });

  it("says how many places it heard differently, and that neither hearing is picked", () => {
    expect(second({ differences: [{ at: 8, words: 1, heard: "debarment" }], apart: false })).toEqual({
      text: "A second speech model heard these words differently in 1 place.",
      detail: "It is marked above. The words are the first model’s. Take One does not say which is right: the clip is the record.",
      passed: false,
    });
    expect(second({ differences: [{ at: 8, words: 1, heard: "debarment" }, { at: 16, words: 1, heard: "debarment" }], apart: false })).toMatchObject({
      text: "A second speech model heard these words differently in 2 places.",
      detail: expect.stringMatching(/^Each is marked above\./),
      passed: false,
    });
  });

  it("says when the whole passage was heard differently", () => {
    expect(second({ differences: [], apart: true })).toMatchObject({ text: "A second speech model heard this passage differently.", passed: false });
  });

  it("says when no second model has heard the words yet, as on a tab from before this was built", () => {
    expect(second(null)).toEqual({ text: "No second speech model has heard these words yet.", passed: null });
    expect(second(undefined)).toEqual({ text: "No second speech model has heard these words yet.", passed: null });
  });

  it("says nothing about a second hearing on a tab with no words", () => {
    const silent = { ...page(null), tab: { ...page(null).tab, remark: null } } as TabPage;
    expect(checksOf(silent, "8 ayes").map((check) => check.text).join(" ")).not.toContain("second speech model");
  });
});
