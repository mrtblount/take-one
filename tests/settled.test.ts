// What a slip and a tab's page say about how a vote was settled, when no answer settled it. The
// component that prints it (src/tear/Settled.tsx) prints exactly these words and nothing else.
import { describe, expect, it } from "vitest";
import type { TabView } from "../convex/views";
import { notCalledAgain, settledByCount, settledWords } from "../src/flyer/votes";

type Settling = Pick<TabView, "settledBy" | "vote" | "note" | "lastName">;
const tab = (more: Partial<Settling>): Settling => ({ lastName: "Gilmore", vote: "absent", settledBy: "heard", note: null, ...more });

describe("a member the clerk called once and not again", () => {
  const SENTENCE = "The clerk called Gilmore and no answer came. The count the clerk announced is complete without them, and the clerk did not call them again in that meeting.";

  it("has its reason in one plain sentence, with the member's name", () => {
    expect(notCalledAgain("Gilmore")).toBe(SENTENCE);
    expect(notCalledAgain("Romero Campbell")).toContain("The clerk called Romero Campbell and no answer came.");
  });

  it("is what the slip and the tab's page say", () => {
    expect(settledWords(tab({ settledBy: "not-called-again" }))).toBe(SENTENCE);
    // The count the clerk read out is not part of this sentence.
    expect(settledWords(tab({ settledBy: "not-called-again" }), "11 ayes")).toBe(SENTENCE);
  });
});

describe("every other tab", () => {
  it("says what it said before", () => {
    // Heard, said by the clerk for them, or not called: nothing is added.
    for (const settledBy of ["heard", "exception", "not-called", null] as const) expect(settledWords(tab({ settledBy })), String(settledBy)).toBeNull();
    // An answer the speech models heard two ways: the note, and nothing else.
    const note = "One speech model wrote “Aye” for this answer. Another wrote “Nay”.";
    expect(settledWords(tab({ settledBy: "heard", note }))).toBe(note);
    // A blank tab says nothing here; its reason is printed elsewhere.
    expect(settledWords(tab({ settledBy: null, vote: null }))).toBeNull();
  });

  it("settled by the count is worded as before", () => {
    expect(settledByCount("aye", "12 ayes")).toBe("The clerk announced 12 ayes, and only an aye makes that count.");
    expect(settledByCount("no", null)).toBe("Only a nay makes the count the clerk announced.");
    expect(settledWords(tab({ settledBy: "count", vote: "aye" }), "12 ayes")).toBe("That answer was not clear. The clerk announced 12 ayes, and only an aye makes that count.");
    const note = "One speech model wrote “Aye” for this answer. Another wrote “Nay”.";
    expect(settledWords(tab({ settledBy: "count", vote: "no", note }), null)).toBe(`${note} Only a nay makes the count the clerk announced.`);
  });
});
