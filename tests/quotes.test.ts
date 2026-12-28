import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cameBack, compareHearings, differs, secondHearing, type Compared } from "../convex/quotes";

/** The printed words of a quote against what a second model wrote for the same seconds. */
const compare = (printed: string, heard: string) => compareHearings(printed.split(" "), heard);
const SAME: Compared = { differences: [], apart: false };

// Printed on a tab of the Denver meeting of 2026-12-14. On the recording the member says "debarment".
const LEWIS = "So I just had one question regarding the department because I don't really love removing the department as an option for repeat or bad faith actors";
const GILMORE = "it is my vote and I'm in this role to say no to this gross increase of salary.";

describe("two hearings of the same words", () => {
  it("finds no difference when the second model wrote the same words", () => {
    expect(compare(GILMORE, GILMORE)).toEqual(SAME);
  });

  it("does not count letter case, punctuation or accents", () => {
    expect(compare(GILMORE, "It is my vote, and I'm in this role to say “no” to this gross increase of salary!")).toEqual(SAME);
    expect(compare("Councilmember Mejía, the workers' rights", "council member Mejia: the workers rights")).toEqual(SAME);
    expect(compare("this is— it's an honor, and it's a really— it's a beautiful way", "This is... it's an honor. And it's a really, it's a beautiful way.")).toEqual(SAME);
  });

  it("does not count where the spaces and hyphens fall", () => {
    expect(compare("the council member said everyone can come", "The councilmember said every one can come.")).toEqual(SAME);
    expect(compare("small and medium-sized contractors including minority-owned and women-owned businesses", "small and medium sized contractors, including minority owned and women owned businesses")).toEqual(SAME);
    expect(compare("a non-profit cannot do that anymore", "A nonprofit can not do that any more.")).toEqual(SAME);
    expect(compare("Council Bill 26-1762 has been ordered published", "Council Bill 261762 has been ordered published.")).toEqual(SAME);
    expect(compare("Council Bill 261762 has been ordered published", "Council Bill 26 -1762 has been ordered published.")).toEqual(SAME);
  });

  it("takes a number in digits and the same number in words as the same", () => {
    expect(compare("7 nays. 7 nays.", "Seven nays. Seven nays.")).toEqual(SAME);
    expect(compare("our flag is 100 years old", "Our flag is a hundred years old.")).toEqual(SAME);
    expect(compare("our flag is 100 years old", "Our flag is one hundred years old.")).toEqual(SAME);
    expect(compare("Fortune 500 wages in Council District 9", "Fortune five hundred wages in Council District Nine")).toEqual(SAME);
    expect(compare("it cost 1,309 to repair 305 of them", "It cost one thousand three hundred and nine to repair three hundred five of them.")).toEqual(SAME);
    expect(compare("two thousand and twenty six was hard", "2026 was hard.")).toEqual(SAME);
    expect(compare("nineteen hundred people and 2,500 more", "1900 people and twenty-five hundred more")).toEqual(SAME);
  });

  it("takes a dollar or percent sign as the word", () => {
    expect(compare("get that $50 million to start paying down", "get that fifty million dollars to start paying down")).toEqual(SAME);
    expect(compare("get that $50 million to start paying down", "get that 50 million dollars to start paying down")).toEqual(SAME);
    expect(compare("$1.5 million over 3 years", "one point five million dollars over three years")).toEqual(SAME);
    expect(compare("it is 10% of the $86 budget", "It is ten percent of the 86 dollar budget.")).toEqual(SAME);
    expect(compare("it is 10% of the budget", "It is 10 per cent of the budget.")).toEqual(SAME);
    expect(compare("one dollar", "$1")).toEqual(SAME);
  });

  it("takes first and 1st, and a time of day said aloud, as the same", () => {
    expect(compare("on the 1st of January and the 21st of March", "on the first of January and the twenty-first of March")).toEqual(SAME);
    expect(compare("the 5th district at 5:30", "the fifth district at five thirty")).toEqual(SAME);
    expect(compare("we start at 4:00 sharp", "We start at four o'clock sharp.")).toEqual(SAME);
    expect(compare("a 20-second delay", "a twenty-second delay")).toEqual(SAME);
  });

  it("takes one word spelled two ways as the same", () => {
    expect(compare("it's okay for a contractor to lie", "It's OK for a contractor to lie.")).toEqual(SAME);
    expect(compare("alright, we are gonna vote because we wanna be done", "All right, we are going to vote 'cause we want to be done.")).toEqual(SAME);
    expect(compare("thank you, Mr. President, and so on, etc.", "Thank you, Mister President, and so on, et cetera.")).toEqual(SAME);
  });

  it("takes a contraction and its long form as the same", () => {
    expect(compare(GILMORE, "It is my vote and I am in this role to say no to this gross increase of salary.")).toEqual(SAME);
    expect(compare("we're failing the workers and we don't step up", "We are failing the workers, and we do not step up.")).toEqual(SAME);
    expect(compare("it's been hard and it's not over, so let's go", "It has been hard and it is not over, so let us go.")).toEqual(SAME);
    expect(compare("I can't and I won't and they'd agree", "I cannot and I will not and they would agree.")).toEqual(SAME);
  });

  it("does not count a filler, a word said twice, a word broken off, or a model's own note", () => {
    expect(compare("Um, after a lot of consideration, um, I have decided", "After a lot of, uh, consideration, I have decided.")).toEqual(SAME);
    expect(compare("and hoping Hoping that we, we maybe need to revisit", "And hoping that we maybe need to revisit.")).toEqual(SAME);
    expect(compare("Council members, I think this is right", "C-council members, I- I think th-this is wh- right.")).toEqual(SAME);
    expect(compare("Sorry about that. What happened?", "Oh, sorry about that. [laughs] What happened? (applause)")).toEqual(SAME);
  });

  it("does not count what the second model heard before the first word or after the last", () => {
    expect(compare(GILMORE, "and so, it is my vote and I'm in this role to say no to this gross increase of salary. Thank you. Gilmore? No.")).toEqual(SAME);
    expect(compare("7 nays. Council Bill 261540 has not been amended.", "Seven nays. Seven nays. Council Bill 26-1540 has not been amended. Uh, there is a-")).toEqual(SAME);
  });

  it("holds for three speech models over the same real seconds", () => {
    // The Denver meeting of 2026-12-14, as the first model wrote it and as two others did.
    const { words: transcript } = JSON.parse(readFileSync("data/transcripts/denver-13100.words.json", "utf8")) as { words: { w: string; s: number }[] };
    const second = JSON.parse(readFileSync("tests/fixtures/denver-13100-second-listens.json", "utf8")) as { startMs: number; endMs: number; listens: { model: string; words: { w: string }[] }[] }[];
    const stretch = second[2];
    const first = transcript.filter((word) => word.s >= stretch.startMs && word.s < stretch.endMs).map((word) => word.w);
    const sentence = first.slice(0, first.indexOf("26-1762.") + 1);
    expect(sentence.join(" ")).toBe("Seeing no other council members in the queue, Madam Secretary, roll call on the publication of Council Bill 26-1762.");
    const closing = first.slice(first.indexOf("Secretary,", sentence.length) - 1, first.lastIndexOf("ayes.") + 1);
    expect(closing.join(" ")).toBe("Madam Secretary, close the voting and announce the results. 8 ayes. 8 ayes.");
    expect(stretch.listens.map((listen) => listen.model)).toEqual(["elevenlabs/scribe-v2", "openai/whisper-large-v3-turbo"]);
    for (const listen of stretch.listens) {
      const heard = listen.words.map((word) => word.w).join(" ");
      // "Council Bill 26 -1762", "Eight ayes. Eight ayes.", and a whole roll call either side.
      expect(compareHearings(sentence, heard)).toEqual(SAME);
      expect(compareHearings(closing, heard)).toEqual(SAME);
    }
  });
});

describe("a word the second model heard differently", () => {
  it("is one difference, at that word, with what the second model wrote", () => {
    expect(compare(GILMORE, GILMORE.replace("gross", "growth"))).toEqual({ differences: [{ at: 14, words: 1, heard: "growth" }], apart: false });
  });

  it("finds both places on the tab that prints “department” where the member says “debarment”", () => {
    const heard = "So I just had one question regarding the debarment, because I don't really love removing the debarment as an option for repeat or bad-faith actors.";
    const { differences, apart } = compare(LEWIS, heard);
    expect(apart).toBe(false);
    expect(differences).toEqual([
      { at: 8, words: 1, heard: "debarment" },
      { at: 16, words: 1, heard: "debarment" },
    ]);
    expect(differences.map(({ at }) => LEWIS.split(" ")[at])).toEqual(["department", "department"]);
  });

  it("does not let one different word throw the rest off", () => {
    // The second model dropped a word early, added one in the middle and changed one near the end.
    const heard = "So I had one question regarding the department because I really don't really love removing the department as an option for repeat or bad face actors";
    expect(compare(LEWIS, heard)).toEqual({
      differences: [
        { at: 2, words: 1, heard: "" },
        { at: 11, words: 0, heard: "really" },
        { at: 24, words: 1, heard: "face" },
      ],
      apart: false,
    });
  });

  it("counts two words that sound alike, and a name spelled another way", () => {
    expect(compare("I think that the council's budget is fine", "I think that the counsel's budget is fine.").differences).toEqual([{ at: 4, words: 1, heard: "counsel's" }]);
    expect(compare("thank you, Councilmember Alvidrez, for that", "Thank you, Council Member Alvarez, for that.").differences).toEqual([{ at: 3, words: 1, heard: "Alvarez" }]);
    expect(compare("We'll see what happens", "Well, see what happens.").differences).toEqual([{ at: 0, words: 1, heard: "Well" }]);
    expect(compare("to pay down PERS obligations", "to pay down purse obligations").differences).toEqual([{ at: 3, words: 1, heard: "purse" }]);
  });

  it("counts a number that is another number", () => {
    expect(compare("there were 15 people and 50 cars", "There were fifty people and fifteen cars.").differences).toEqual([
      { at: 2, words: 1, heard: "fifty" },
      { at: 5, words: 1, heard: "fifteen" },
    ]);
    // The whole written number is the place, with everything the second model wrote for it.
    expect(compare("get that $50 million to start", "get that 15 million dollars to start").differences).toEqual([{ at: 2, words: 2, heard: "15 million dollars" }]);
    expect(compare("$1.5 million over 3 years", "15 million dollars over three years").differences).toEqual([{ at: 0, words: 2, heard: "15 million dollars" }]);
    expect(compare("it rose 1.5 points in a year", "It rose 15 points in a year.").differences).toEqual([{ at: 2, words: 1, heard: "15" }]);
    expect(compare("the items 20, 5 and 7 all failed", "The items 205 and 7 all failed.").differences).toEqual([{ at: 2, words: 2, heard: "205" }]);
    expect(compare("there were twenty five people in the room", "There were 205 people in the room.").differences).toEqual([{ at: 2, words: 2, heard: "205" }]);
  });

  it("says when the second model wrote nothing for a printed word", () => {
    expect(compare("I do not support this bill", "I do support this bill.").differences).toEqual([{ at: 2, words: 1, heard: "" }]);
  });

  it("says when the second model heard a word between two printed words", () => {
    expect(compare("I support this bill tonight", "I support this gross bill tonight.").differences).toEqual([{ at: 3, words: 0, heard: "gross" }]);
  });

  it("covers the whole written word when part of it differs", () => {
    expect(compare("I move to re-refer this item", "I move to refer this item.").differences).toEqual([{ at: 3, words: 1, heard: "refer" }]);
    expect(compare("Vice President Romero-Campbell? Nay.", "Vice President Rosemary Campbell? Nay.").differences).toEqual([{ at: 2, words: 1, heard: "Rosemary Campbell" }]);
  });
});

describe("a passage the second model heard differently", () => {
  it("is said once, with no word pointed at, when more than a third of the words differ", () => {
    expect(compare(GILMORE, "Four score and seven years ago our fathers brought forth on this continent a new nation.")).toEqual({ differences: [], apart: true });
    // Six of fifteen words.
    expect(compare("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen", "one two three four five six seven eight nine red blue green black white grey")).toEqual({ differences: [], apart: true });
  });

  it("still points at the words when a third of them differ, or fewer", () => {
    // Five of fifteen words.
    const third = compare("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen", "one two three four five six seven eight nine ten red blue green black white");
    expect(third.apart).toBe(false);
    expect(third.differences).toEqual([{ at: 10, words: 5, heard: "red blue green black white" }]);
  });

  it("is far apart when the second model wrote nothing at all", () => {
    expect(compare(GILMORE, "")).toEqual({ differences: [], apart: true });
    expect(compare(GILMORE, "[silence]")).toEqual({ differences: [], apart: true });
  });
});

describe("a difference has to come back", () => {
  const printed = LEWIS.split(" ");
  const once = LEWIS.replace("department", "debarment");
  const both = LEWIS.replaceAll("department", "debarment");

  it("keeps a difference the second model wrote both times", () => {
    expect(secondHearing(printed, [both, both]).differences).toEqual([
      { at: 8, words: 1, heard: "debarment" },
      { at: 16, words: 1, heard: "debarment" },
    ]);
  });

  it("drops a difference the second model did not write again", () => {
    expect(secondHearing(printed, [both, once]).differences).toEqual([{ at: 8, words: 1, heard: "debarment" }]);
    expect(secondHearing(printed, [both, LEWIS])).toEqual(SAME);
  });

  it("keeps the first listen's words where the second listen differed in another way", () => {
    expect(secondHearing(printed, [once, LEWIS.replace("department", "apartment")]).differences).toEqual([{ at: 8, words: 1, heard: "debarment" }]);
  });

  it("takes one listen as it is", () => {
    expect(secondHearing(printed, [LEWIS])).toEqual(SAME);
    expect(secondHearing(printed, [once]).differences).toHaveLength(1);
  });

  it("calls the hearings far apart only when both listens were", () => {
    const other = "Four score and seven years ago our fathers brought forth on this continent a new nation.";
    const far: Compared = { differences: [], apart: true };
    expect(secondHearing(printed, [other, other])).toEqual(far);
    expect(secondHearing(printed, [other, LEWIS])).toEqual(SAME);
    expect(secondHearing(printed, [other, once]).differences).toEqual([{ at: 8, words: 1, heard: "debarment" }]);
    expect(cameBack({ differences: [{ at: 8, words: 1, heard: "debarment" }], apart: false }, far)).toEqual({ differences: [{ at: 8, words: 1, heard: "debarment" }], apart: false });
  });

  it("knows whether a second hearing found anything", () => {
    expect(differs(SAME)).toBe(false);
    expect(differs({ differences: [], apart: true })).toBe(true);
    expect(differs({ differences: [{ at: 8, words: 1, heard: "debarment" }], apart: false })).toBe(true);
  });
});
