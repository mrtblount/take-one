import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cameBack, compareHearings, differs, secondHearing, withinQuote, type Compared } from "../convex/quotes";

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
    // A year said as two numbers.
    expect(compare("who came in in 2023 and left in 1999", "who came in in twenty twenty-three and left in nineteen ninety-nine")).toEqual(SAME);
    expect(compare("since 2010 or 1990", "since twenty ten or nineteen ninety")).toEqual(SAME);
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
    expect(compare("we met at 10:15 and again at 12:30", "We met at ten fifteen and again at twelve thirty.")).toEqual(SAME);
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
    // A word begun again as a contraction, as one tab prints it.
    expect(compare("Um, I, uh, I'll be a yes to move this forward to next week.", "I'll be a yes to move this forward to next week.")).toEqual(SAME);
    expect(compare("and we're not done, it's late", "And we, we're not done. It, it's late.")).toEqual(SAME);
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

describe("every passage of a whole real meeting", () => {
  // The Denver meeting of 2026-12-21 as the first model wrote it: 7,848 words with their dashes,
  // numbers, fillers and stumbles. Each passage is twenty-five words, the length of a quote.
  const { words } = JSON.parse(readFileSync("data/transcripts/denver-13112.words.json", "utf8")) as { words: { w: string }[] };
  const passages = Array.from({ length: Math.floor(words.length / 25) }, (_, i) => words.slice(i * 25, i * 25 + 25).map((word) => word.w));

  it("has no difference from itself, however it is punctuated", () => {
    expect(passages.length).toBeGreaterThan(300);
    for (const passage of passages) {
      expect(compareHearings(passage, passage.join(" "))).toEqual(SAME);
      // Without the punctuation after each word. What is inside a number or a time stays ("$1,350,000.00", "5:30").
      const bare = passage.join(" ").toLowerCase().replace(/[.,;:!?—"“”]+(?=\s|$)/g, "");
      expect(compareHearings(passage, `and so ${bare} thank you`)).toEqual(SAME);
    }
  });

  it("has exactly one difference, at the word, when one word is heard as another", () => {
    for (const passage of passages) {
      const heard = [...passage.slice(0, 12), "zebra", ...passage.slice(13)].join(" ");
      const { differences, apart } = compareHearings(passage, heard);
      expect(apart).toBe(false);
      expect(differences).toHaveLength(1);
      expect(differences[0].heard).toContain("zebra");
      // The word itself, or the gap beside it when the printed word is one that is not compared (an "um").
      expect(differences[0].at).toBeLessThanOrEqual(13);
      expect(differences[0].at + differences[0].words).toBeGreaterThanOrEqual(12);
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
    // A changed number and a word added beside it are one place.
    expect(compare("bankrupt the city by $250 million. That was not council", "bankrupt the city by $250 zebra That was not council").differences).toEqual([{ at: 4, words: 2, heard: "$250 zebra" }]);
    expect(compare("it rose 1.5 points in a year", "It rose 15 points in a year.").differences).toEqual([{ at: 2, words: 1, heard: "15" }]);
    expect(compare("the items 20, 5 and 7 all failed", "The items 205 and 7 all failed.").differences).toEqual([{ at: 2, words: 2, heard: "205" }]);
    expect(compare("there were twenty five people in the room", "There were 205 people in the room.").differences).toEqual([{ at: 2, words: 2, heard: "205" }]);
    expect(compare("that was back in 2023 I think", "That was back in twenty thirty-two, I think.").differences).toEqual([{ at: 4, words: 1, heard: "twenty thirty-two" }]);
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
  const FIFTEEN = "alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar";

  it("is said once, with no word pointed at, when more than a third of the words differ", () => {
    expect(compare(GILMORE, "Four score and seven years ago our fathers brought forth on this continent a new nation.")).toEqual({ differences: [], apart: true });
    // Six of fifteen words.
    expect(compare(FIFTEEN, "alpha bravo charlie delta echo foxtrot golf hotel india red blue green black white grey")).toEqual({ differences: [], apart: true });
  });

  it("still points at the words when a third of them differ, or fewer", () => {
    // Five of fifteen words.
    const third = compare(FIFTEEN, "alpha bravo charlie delta echo foxtrot golf hotel india juliet red blue green black white");
    expect(third.apart).toBe(false);
    expect(third.differences).toEqual([{ at: 10, words: 5, heard: "red blue green black white" }]);
  });

  it("is said once when the words differ in more than four places, however long the passage", () => {
    const long = `${LEWIS} ${GILMORE} ${LEWIS}`;
    const change = (text: string, ...swaps: [string, string][]) => swaps.reduce((changed, [from, to]) => changed.replace(from, to), text);
    const four = compare(long, change(long, ["question", "quest"], ["love", "live"], ["vote", "boat"], ["salary", "celery"]));
    expect(four.apart).toBe(false);
    expect(four.differences.map(({ heard }) => heard)).toEqual(["quest", "live", "boat", "celery"]);
    // Five of seventy words.
    expect(compare(long, change(long, ["question", "quest"], ["love", "live"], ["vote", "boat"], ["salary", "celery"], ["role", "roll"]))).toEqual({ differences: [], apart: true });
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

describe("the words a second model heard inside a quote's own seconds", () => {
  // A listen to the start of a clip: a word from before the quote, the quote from 150 to 2150 ms, then the roll call.
  const timed = [
    { w: " and", s: 10, e: 70 },
    { w: " it", s: 160, e: 400 },
    { w: " is", s: 420, e: 800 },
    { w: " my", s: 820, e: 1300 },
    { w: " vote.", s: 1320, e: 2140 },
    { w: " Gilmore?", s: 2250, e: 2330 },
    { w: " No.", s: 2340, e: 2420 },
  ];

  it("leaves out what was heard before the first word and after the last", () => {
    expect(withinQuote(timed, 150, 2150)).toBe("it is my vote.");
  });

  it("keeps a word whose edges another model put a little outside", () => {
    const early = [{ w: "it", s: 40, e: 330 }, ...timed.slice(2, 4), { w: "vote.", s: 1320, e: 2260 }];
    expect(withinQuote(early, 150, 2150)).toBe("it is my vote.");
  });

  it("takes at most two words off each end", () => {
    const inside = "it is my vote and I am here to say no".split(" ").map((w, i) => ({ w, s: 160 + i * 190, e: 320 + i * 190 }));
    const more = [{ w: "so", s: 0, e: 20 }, { w: "well", s: 20, e: 40 }, { w: "then", s: 40, e: 60 }, ...inside, { w: "Clerk.", s: 2240, e: 2260 }, ...timed.slice(5)];
    expect(withinQuote(more, 150, 2150)).toBe("then it is my vote and I am here to say no Clerk.");
  });

  it("keeps every word when the times cannot be trusted", () => {
    const untimed = timed.map(({ w }) => ({ w, s: 0, e: 0 }));
    expect(withinQuote(untimed, 150, 2150)).toBe("and it is my vote. Gilmore? No.");
    expect(withinQuote([], 150, 2150)).toBe("");
  });
});
