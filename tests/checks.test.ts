import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clerkAgrees, clerkSaysOtherwise, countAddsUp, findQuote, motionBehind, numbersAreSourced, numbersIn, onTheVoteTo, plain, quoteIsPlayable, saysNothingAboutVotes, tally, voteWasTo, type TimedWord, type Vote } from "../convex/checks";

// Fifteen minutes of a real meeting: Denver City Council, 2026-12-14, the debate and roll call on
// Council Bill 26-1762 (raises for the mayor's appointees), as transcribed with word timings.
const { words } = JSON.parse(readFileSync("tests/fixtures/denver-13100-item-26-1762.json", "utf8")) as { words: TimedWord[] };
const at = (h: number, m: number, s: number) => ((h * 60 + m) * 60 + s) * 1000;

// Councilmember Gilmore holds the floor from about 0:52:43 to 0:57:39.
const GILMORE = { from: at(0, 52, 40), to: at(0, 57, 39) };
const HER_WORDS = "it is my vote and I'm in this role to say no to this gross increase of salary.";

describe("the words are there", () => {
  it("finds a quote word for word inside the member's own turn", () => {
    const found = findQuote(words, HER_WORDS, GILMORE.from, GILMORE.to);
    expect(found).not.toBeNull();
    expect(found!.words.map((word) => plain(word.w))).toEqual(HER_WORDS.split(" ").map(plain));
    expect(found!.startMs).toBeGreaterThan(GILMORE.from);
    expect(found!.endMs).toBeLessThan(GILMORE.to);
  });

  it("ignores punctuation and capitals, which carry no sound", () => {
    expect(findQuote(words, HER_WORDS.toUpperCase().replace(/[.']/g, (c) => (c === "." ? "" : c)), GILMORE.from, GILMORE.to)).not.toBeNull();
  });

  it("refuses a quote with one word changed", () => {
    expect(findQuote(words, HER_WORDS.replace("gross", "modest"), GILMORE.from, GILMORE.to)).toBeNull();
  });

  it("refuses a quote with a word left out", () => {
    expect(findQuote(words, HER_WORDS.replace("to say no ", ""), GILMORE.from, GILMORE.to)).toBeNull();
  });

  it("refuses real words given to the wrong member's turn", () => {
    // The same sentence, looked for in the minutes before she spoke.
    expect(findQuote(words, HER_WORDS, at(0, 46, 30), at(0, 52, 30))).toBeNull();
  });

  it("refuses an empty quote", () => {
    expect(findQuote(words, "  ", GILMORE.from, GILMORE.to)).toBeNull();
  });
});

describe("a quote has to be worth playing", () => {
  it("accepts a sentence and refuses a fragment or a speech", () => {
    expect(quoteIsPlayable(0, 6000, 17).ok).toBe(true);
    expect(quoteIsPlayable(0, 900, 3).ok).toBe(false);
    expect(quoteIsPlayable(0, 61_000, 150).ok).toBe(false);
  });
});

describe("the count adds up", () => {
  const votes = (ayes: number, noes: number, blanks = 0, absent = 0): (Vote | null)[] => [
    ...Array<Vote>(ayes).fill("aye"),
    ...Array<Vote>(noes).fill("no"),
    ...Array<null>(blanks).fill(null),
    ...Array<Vote>(absent).fill("absent"),
  ];

  it("passes when the ayes heard equal the ayes announced", () => {
    expect(countAddsUp(votes(8, 5), 13, 8).ok).toBe(true);
  });

  it("allows the announced count to be explained by answers nobody could hear", () => {
    expect(countAddsUp(votes(12, 0, 1), 13, 13).ok).toBe(true);
    expect(countAddsUp(votes(10, 0, 2, 1), 13, 11).ok).toBe(true);
  });

  it("fails when more ayes were heard than the clerk announced", () => {
    const verdict = countAddsUp(votes(9, 4), 13, 8);
    expect(verdict.ok).toBe(false);
    expect(verdict.why).toBe("9 ayes were heard and the clerk announced 8.");
  });

  it("fails when even the unclear answers cannot make the announced count", () => {
    expect(countAddsUp(votes(10, 1, 1, 1), 13, 12).ok).toBe(false);
  });

  it("fails when a seat has no tab", () => {
    expect(countAddsUp(votes(8, 4), 13, 8).ok).toBe(false);
  });

  it("has nothing to compare when no count was announced", () => {
    expect(countAddsUp(votes(8, 5), 13, null).ok).toBe(true);
  });

  it("counts a tally", () => {
    expect(tally(votes(8, 3, 1, 1))).toEqual({ ayes: 8, noes: 3, absent: 1, abstain: 0, blank: 1 });
  });
});

describe("the headline invents nothing", () => {
  const debate = words.map((word) => word.w).join(" ");

  it("reads numbers the way they are written", () => {
    expect(numbersIn("$52,000 for 347 appointees, 74% of voters, Bill 26-1762.")).toEqual(["52000", "347", "74", "26", "1762"]);
  });

  it("accepts a number a member said", () => {
    expect(numbersAreSourced("One raise is $52,000.", [debate]).ok).toBe(true);
  });

  it("refuses a number nobody said", () => {
    const verdict = numbersAreSourced("One raise is $61,500.", [debate]);
    expect(verdict.ok).toBe(false);
    expect(verdict.why).toBe("The number 61500 is not in the agenda or the recording.");
  });

  it("accepts text with no numbers at all", () => {
    expect(numbersAreSourced("Raises for the mayor's appointees", []).ok).toBe(true);
  });
});

describe("the headline does not report the vote", () => {
  it("accepts a description", () => {
    expect(saysNothingAboutVotes("Raises for the mayor's appointees").ok).toBe(true);
    expect(saysNothingAboutVotes("Raises pay for the cabinet and makes later raises automatic every four years.").ok).toBe(true);
  });

  it("refuses a tally, a result or who voted how", () => {
    expect(saysNothingAboutVotes("Council backs raises 8 to 5").ok).toBe(false);
    expect(saysNothingAboutVotes("Raises pass unanimously").ok).toBe(false);
    expect(saysNothingAboutVotes("Gilmore voted against the raises").ok).toBe(false);
  });
});

describe("the clerk agrees", () => {
  it("compares a vote with the clerk's record", () => {
    expect(clerkAgrees("aye", "aye")).toBe(true);
    expect(clerkAgrees("aye", "no")).toBe(false);
  });

  it("treats absent and excused as the same thing, and abstain and recused", () => {
    expect(clerkAgrees("absent", "excused")).toBe(true);
    expect(clerkAgrees("abstain", "recused")).toBe(true);
    expect(clerkAgrees("absent", "abstain")).toBe(false);
  });

  it("says nothing when there is nothing to compare", () => {
    expect(clerkAgrees("aye", null)).toBeNull();
    expect(clerkAgrees(null, "aye")).toBeNull();
  });
});

describe("the clerk agrees about what was decided", () => {
  // Oakland, 2026-12-01, item 5.2: one motion, one roll call, four files. The clerk's record gives
  // all four the same passing vote and a different action each.
  const item52 = [
    { fileNumber: "27-0173", action: "Adopted", passed: true },
    { fileNumber: "27-0174", action: "No Action Taken", passed: true },
    { fileNumber: "27-0175", action: "Adopted", passed: true },
    { fileNumber: "27-0176", action: "Not Adopted", passed: true },
  ];

  it("says which items a passing motion did not adopt", () => {
    expect(clerkSaysOtherwise(true, item52)).toEqual([
      "The clerk's record says “No Action Taken” for File 27-0174.",
      "The clerk's record says “Not Adopted” for File 27-0176.",
    ]);
  });

  it("has nothing to say when the record agrees", () => {
    expect(clerkSaysOtherwise(true, [item52[0], item52[2]])).toEqual([]);
    expect(clerkSaysOtherwise(true, [{ fileNumber: "26-1762", action: "ordered published", passed: null }])).toEqual([]);
    expect(clerkSaysOtherwise(true, [{ fileNumber: "2026-1121", action: "Read, Received and Filed", passed: true }])).toEqual([]);
    // A failed amendment: the record says Fail, and so does the flyer.
    expect(clerkSaysOtherwise(false, [{ fileNumber: "26-1540", action: "amended", passed: false }])).toEqual([]);
  });

  it("says when the record has the vote going the other way", () => {
    expect(clerkSaysOtherwise(true, [{ fileNumber: "26-1540", action: "amended", passed: false }])).toEqual(["The clerk's record says the vote on File 26-1540 failed."]);
    expect(clerkSaysOtherwise(false, [{ fileNumber: null, action: "Adopted", passed: true }])).toEqual(["The clerk's record says the vote on this item passed."]);
  });
});

describe("a flyer whose vote was not on adopting the item", () => {
  it("knows the motion behind its stamp, carried or lost", () => {
    expect(motionBehind("REJECTED")).toBe("reject");
    expect(motionBehind("NOT REJECTED")).toBe("reject");
    expect(motionBehind("DENIED")).toBe("deny");
    expect(motionBehind("CONTINUED")).toBe("continue");
    expect(motionBehind("NOT CONTINUED")).toBe("continue");
    for (const [stamp, verb] of [["SCHEDULED", "schedule"], ["RESCHEDULED", "reschedule"], ["POSTPONED", "postpone"], ["REFERRED", "refer"]]) expect(motionBehind(stamp)).toBe(verb);
    // Every stamp of a vote on the item itself.
    for (const stamp of ["PASSED", "FAILED", "ADOPTED", "AMENDED", "ORDERED PUBLISHED", ""]) expect(motionBehind(stamp), stamp).toBeNull();
  });

  it("says what the vote was in the same words everywhere", () => {
    expect(voteWasTo("reject")).toBe("A vote to reject it");
    expect(onTheVoteTo("continue")).toBe("on the vote to continue");
  });

  it("agrees with a clerk's row that says the same of the item, and with no other", () => {
    const row = (action: string, passed: boolean | null = true) => [{ fileNumber: "26-0069", action, passed }];
    // "To reject the slate" carried: the clerk writes "Not Adopted" with the flag "Pass". That used to
    // take a flyer down, when the flyer said the item passed.
    expect(clerkSaysOtherwise(true, row("Not Adopted"), "REJECTED")).toEqual([]);
    expect(clerkSaysOtherwise(true, row("Not Adopted"), "ADOPTED")).toEqual(["The clerk's record says “Not Adopted” for File 26-0069."]);
    expect(clerkSaysOtherwise(true, row("Adopted"), "REJECTED")).toEqual(["The clerk's record says “Adopted” for File 26-0069."]);
    // A vote that put the item off, in whichever of the clerks' words.
    for (const action of ["Continued", "Rescheduled", "postponed to a date certain"]) expect(clerkSaysOtherwise(true, row(action), "CONTINUED"), action).toEqual([]);
    expect(clerkSaysOtherwise(true, row("Adopted"), "CONTINUED")).toEqual(["The clerk's record says “Adopted” for File 26-0069."]);
    expect(clerkSaysOtherwise(true, row("Not Adopted"), "CONTINUED")).toEqual(["The clerk's record says “Not Adopted” for File 26-0069."]);
    // The motion lost, and the clerk's flag says so too: nothing differs.
    expect(clerkSaysOtherwise(false, row("Not Adopted", false), "NOT REJECTED")).toEqual([]);
    expect(clerkSaysOtherwise(false, row("Not Adopted", true), "NOT REJECTED")).toEqual(["The clerk's record says the vote on File 26-0069 passed."]);
  });
});
