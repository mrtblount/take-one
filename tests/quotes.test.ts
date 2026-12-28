import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cameBack, compareHearings, differs, matters, secondHearing, withinQuote, type Compared } from "../convex/quotes";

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
    expect(compare(GILMORE, GILMORE.replace("gross", "growth"))).toEqual({ differences: [{ at: 14, words: 1, heard: "growth", marked: true }], apart: false });
  });

  it("finds both places on the tab that prints “department” where the member says “debarment”", () => {
    const heard = "So I just had one question regarding the debarment, because I don't really love removing the debarment as an option for repeat or bad-faith actors.";
    const { differences, apart } = compare(LEWIS, heard);
    expect(apart).toBe(false);
    expect(differences).toEqual([
      { at: 8, words: 1, heard: "debarment", marked: true },
      { at: 16, words: 1, heard: "debarment", marked: true },
    ]);
    expect(differences.map(({ at }) => LEWIS.split(" ")[at])).toEqual(["department", "department"]);
  });

  it("does not let one different word throw the rest off", () => {
    // The second model dropped a word early, added one in the middle and changed one near the end.
    const heard = "So I had one question regarding the department because I really don't really love removing the department as an option for repeat or bad face actors";
    expect(compare(LEWIS, heard)).toEqual({
      differences: [
        { at: 2, words: 1, heard: "", marked: true },
        { at: 11, words: 0, heard: "really", marked: true },
        { at: 24, words: 1, heard: "face", marked: true },
      ],
      apart: false,
    });
  });

  it("counts two words that sound alike, and a name spelled another way", () => {
    expect(compare("I think that the council's budget is fine", "I think that the counsel's budget is fine.").differences).toEqual([{ at: 4, words: 1, heard: "counsel's", marked: true }]);
    expect(compare("thank you, Councilmember Alvidrez, for that", "Thank you, Council Member Alvarez, for that.").differences).toEqual([{ at: 3, words: 1, heard: "Alvarez", marked: true }]);
    expect(compare("We'll see what happens", "Well, see what happens.").differences).toEqual([{ at: 0, words: 1, heard: "Well", marked: true }]);
    expect(compare("to pay down PERS obligations", "to pay down purse obligations").differences).toEqual([{ at: 3, words: 1, heard: "purse", marked: true }]);
  });

  it("counts a number that is another number", () => {
    expect(compare("there were 15 people and 50 cars", "There were fifty people and fifteen cars.").differences).toEqual([
      { at: 2, words: 1, heard: "fifty", marked: true },
      { at: 5, words: 1, heard: "fifteen", marked: true },
    ]);
    // The whole written number is the place, with everything the second model wrote for it.
    expect(compare("get that $50 million to start", "get that 15 million dollars to start").differences).toEqual([{ at: 2, words: 2, heard: "15 million dollars", marked: true }]);
    expect(compare("$1.5 million over 3 years", "15 million dollars over three years").differences).toEqual([{ at: 0, words: 2, heard: "15 million dollars", marked: true }]);
    // A changed number and a word added beside it are one place.
    expect(compare("bankrupt the city by $250 million. That was not council", "bankrupt the city by $250 zebra That was not council").differences).toEqual([{ at: 4, words: 2, heard: "$250 zebra", marked: true }]);
    expect(compare("it rose 1.5 points in a year", "It rose 15 points in a year.").differences).toEqual([{ at: 2, words: 1, heard: "15", marked: true }]);
    expect(compare("the items 20, 5 and 7 all failed", "The items 205 and 7 all failed.").differences).toEqual([{ at: 2, words: 2, heard: "205", marked: true }]);
    expect(compare("there were twenty five people in the room", "There were 205 people in the room.").differences).toEqual([{ at: 2, words: 2, heard: "205", marked: true }]);
    expect(compare("that was back in 2023 I think", "That was back in twenty thirty-two, I think.").differences).toEqual([{ at: 4, words: 1, heard: "twenty thirty-two", marked: true }]);
  });

  it("says when the second model wrote nothing for a printed word", () => {
    expect(compare("I do not support this bill", "I do support this bill.").differences).toEqual([{ at: 2, words: 1, heard: "", marked: true }]);
  });

  it("says when the second model heard a word between two printed words", () => {
    expect(compare("I support this bill tonight", "I support this gross bill tonight.").differences).toEqual([{ at: 3, words: 0, heard: "gross", marked: true }]);
  });

  it("covers the whole written word when part of it differs", () => {
    expect(compare("I move to re-refer this item", "I move to refer this item.").differences).toEqual([{ at: 3, words: 1, heard: "refer", marked: true }]);
    expect(compare("Vice President Romero-Campbell? Nay.", "Vice President Rosemary Campbell? Nay.").differences).toEqual([{ at: 2, words: 1, heard: "Rosemary Campbell", marked: true }]);
  });
});

/** Each difference as it reads: the printed words there, or the word it comes after, what the second model wrote, and whether a tab marks it. */
function asRead(printed: string, { differences }: Compared) {
  const words = printed.split(" ");
  return differences.map(({ at, words: count, heard, marked }) => {
    const where = count > 0 ? { printed: words.slice(at, at + count).join(" ") } : { after: words[at - 1] };
    return { ...where, heard, marked };
  });
}
/** Whether each difference is marked, in order. */
const marks = (printed: string, heard: string) => compare(printed, heard).differences.map(({ marked }) => marked);

// Nine quotes on four meetings that ElevenLabs Scribe really heard differently from the printed words,
// with what it wrote each of the two times it listened. Two have a different word of substance. The
// other seven are the first model tidying speech.
const LIVE = JSON.parse(readFileSync(new URL("./fixtures/second-hearings-live.json", import.meta.url), "utf8")) as { meeting: string; member: string; printed: string; wrote: string[] }[];
const live = (meeting: string, member: string, opens: string) => {
  const found = LIVE.filter((one) => one.meeting === meeting && one.member === member && one.printed.startsWith(opens));
  if (found.length !== 1) throw new Error(`${found.length} quotes for ${member} at ${meeting} that open “${opens}”`);
  return { printed: found[0].printed, heard: secondHearing(found[0].printed.split(" "), found[0].wrote) };
};

describe("the differences a tab marks, on nine quotes really heard twice", () => {
  it("marks both places where the tab prints “department” and the member says “debarment”", () => {
    const { printed, heard } = live("denver-13100", "Lewis", "So I just had one question");
    // The first time the model wrote "removing deb-debarment" and the second "removing the de-debarment":
    // the "the" it left out once did not come back, and a word begun is not shown.
    expect(asRead(printed, heard)).toEqual([
      { printed: "department", heard: "debarment", marked: true },
      { printed: "department", heard: "debarment", marked: true },
    ]);
    expect(heard.differences.map(({ at }) => at)).toEqual([8, 16]);
  });

  it("marks “us” where the second model heard “lie to us, the city”, and not the words begun again", () => {
    const { printed, heard } = live("denver-13100", "Hinds", "and so basically");
    expect(asRead(printed, heard)).toEqual([
      { after: "to", heard: "us", marked: true },
      // "to pay for, um, for whatever they're, um, what-whatever they're working on"
      { after: "for", heard: "whatever they're, what-whatever", marked: false },
    ]);
  });

  it("does not mark a false start that ends in the same word", () => {
    // "understands that their, what their, um, powers are"
    const { printed, heard } = live("denver-13112", "Gonzales-Gutierrez", "We landed on");
    expect(asRead(printed, heard)).toEqual([{ after: "understands", heard: "that their", marked: false }]);
  });

  it("does not mark a phrase said twice", () => {
    // "and, and what these, what these, uh, institutions do"
    const { printed, heard } = live("denver-13100", "Gonzales-Gutierrez", "They come together");
    expect(asRead(printed, heard)).toEqual([{ after: "and", heard: "what these", marked: false }]);
  });

  it("does not mark a word said twice with “you know” between", () => {
    // "work in, you know, in the new year", and the second time "work, you know, in the new year".
    const { printed, heard } = live("pittsburgh-12187", "Mosley", "And, you know,");
    expect(asRead(printed, heard)).toEqual([{ after: "work", heard: "in, you know", marked: false }]);
  });

  it("does not mark “a” for “an”", () => {
    // "such a, um, amazing project"
    const { printed, heard } = live("denver-13112", "Kashmann", "So such an amazing");
    expect(asRead(printed, heard)).toEqual([{ printed: "an", heard: "a", marked: false }]);
  });

  it("does not mark a quote's first word when it is only “And”", () => {
    const { printed, heard } = live("denver-13100", "Lewis", "And so I don't think");
    expect(asRead(printed, heard)).toEqual([{ printed: "And", heard: "", marked: false }]);
  });

  it("does not mark a “to” that only the second model wrote", () => {
    // "so many of you do to how you bring families together"
    const { printed, heard } = live("denver-13100", "Watson", "Every time I come");
    expect(asRead(printed, heard)).toEqual([{ after: "do,", heard: "to", marked: false }]);
  });

  it("does not mark an “in” that the second model did not write", () => {
    // "We're seeing San Francisco already"
    const { printed, heard } = live("oakland-9622", "Wang", "One thing that concerns me");
    expect(asRead(printed, heard)).toEqual([{ printed: "in", heard: "", marked: false }]);
  });

  it("comes to two quotes with a mark out of the nine", () => {
    const all = LIVE.map((one) => secondHearing(one.printed.split(" "), one.wrote));
    expect(all).toHaveLength(9);
    expect(all.every(differs)).toBe(true);
    expect(all.filter(matters).map((_, i) => i)).toHaveLength(2);
    expect(LIVE.filter((_, i) => matters(all[i])).map((one) => one.member)).toEqual(["Hinds", "Lewis"]);
    // Every one of them is kept, marked or not, and none is far apart.
    expect(all.some((one) => one.apart)).toBe(false);
    expect(all.map((one) => one.differences.length)).toEqual([1, 1, 1, 2, 2, 1, 1, 1, 1]);
  });
});

describe("a word of substance, which a tab marks", () => {
  it("is a word that sounds like another", () => {
    expect(compare("I think we should fund the department next year", "I think we should fund the debarment next year").differences).toEqual([{ at: 6, words: 1, heard: "debarment", marked: true }]);
  });

  it("is any number", () => {
    expect(compare("there were fifteen people in the room that night", "there were fifty people in the room that night").differences).toEqual([{ at: 2, words: 1, heard: "fifty", marked: true }]);
    expect(marks("it went up by 1.5 percent over the last year", "it went up by 15 percent over the last year")).toEqual([true]);
    // "a" is a small word. "a hundred" is a number.
    expect(marks("we set aside a hundred units for the east side", "we set aside eight hundred units for the east side")).toEqual([true]);
  });

  it("is any word that turns a sentence round", () => {
    expect(compare("I can support this bill on the floor tonight", "I can't support this bill on the floor tonight").differences).toEqual([{ at: 1, words: 1, heard: "can't", marked: true }]);
    expect(compare("I can't support this bill on the floor tonight", "I can support this bill on the floor tonight").differences).toEqual([{ at: 1, words: 1, heard: "can", marked: true }]);
    expect(compare("I do not support this bill on the floor", "I do support this bill on the floor").differences).toEqual([{ at: 2, words: 1, heard: "", marked: true }]);
    expect(compare("we will fund this program in the new year", "we will not fund this program in the new year").differences).toEqual([{ at: 2, words: 0, heard: "not", marked: true }]);
    expect(marks("the item passed with nine votes on the floor", "the item passed with no votes on the floor")).toEqual([true]);
    expect(marks("we could do this with a second reading", "we could do this without a second reading")).toEqual([true]);
    expect(marks("I have never voted for a rate increase", "I have ever voted for a rate increase")).toEqual([true]);
  });

  it("is a pronoun, and a word like “if” or “all”", () => {
    expect(marks("and then went to the site on the east side", "and then we went to the site on the east side")).toEqual([true]);
    expect(marks("I will vote for it if we fix the fees", "I will vote for it we fix the fees")).toEqual([true]);
    expect(marks("we want to thank the staff for the long hours", "we want to thank the staff for their long hours")).toEqual([true]);
    expect(marks("I am for it and I will say why", "I am against it and I will say why")).toEqual([true]);
  });

  it("is a word the tab prints begun again, where the second model wrote it once", () => {
    // The printed words are not taken for a stumble: "re-refer" and "refer" are two motions.
    expect(compare("I move to re-refer this item to the committee now", "I move to refer this item to the committee now").differences).toEqual([{ at: 3, words: 1, heard: "refer", marked: true }]);
    expect(marks("our co-counsel will speak to the item tonight", "our counsel will speak to the item tonight")).toEqual([true]);
  });

  it("is marked without the small words beside it, which are kept", () => {
    expect(asRead("I don't really love removing the department as an option", compare("I don't really love removing the department as an option", "I don't really love removing deb-debarment as an option"))).toEqual([
      { printed: "the", heard: "", marked: false },
      { printed: "department", heard: "debarment", marked: true },
    ]);
    const said = "he said it to me and to the whole council";
    expect(asRead(said, compare(said, "he said it to the whole council"))).toEqual([
      { printed: "to", heard: "", marked: false },
      { printed: "me", heard: "", marked: true },
      { printed: "and", heard: "", marked: false },
    ]);
    // Small words between two words of substance stay inside the one place.
    const both = "he gave it to the mayor and the clerk last night before the meeting was over";
    expect(asRead(both, compare(both, "he gave it to the manager or a clock last night before the meeting was over"))).toEqual([{ printed: "mayor and the clerk", heard: "manager or a clock", marked: true }]);
  });

  it("is shown without a beginning that was broken off", () => {
    expect(compare("regarding the department because it matters to us", "regarding the deb-debarment, b-because it matters to us").differences).toEqual([{ at: 2, words: 1, heard: "debarment", marked: true }]);
    // A beginning that is a word of its own stays as the model wrote it, in one place and not two.
    expect(compare("removing the department as an option for repeat actors", "removing the de-debarment as an option for repeat actors").differences).toEqual([{ at: 2, words: 1, heard: "de-debarment", marked: true }]);
    // Without the second model's fillers and notes, and with a range of numbers whole.
    expect(compare("I would back the staff plan for the east side", "I would back the, um, [coughs] draft plan for the east side").differences).toEqual([{ at: 4, words: 1, heard: "draft", marked: true }]);
    expect(compare("we fund the old plan for the east side", "we fund the, uh, bold, um, new plan for the east side").differences).toEqual([{ at: 3, words: 1, heard: "bold, new", marked: true }]);
    expect(compare("there were fifteen units on the east side today", "there were 5-50 units on the east side today").differences).toEqual([{ at: 2, words: 1, heard: "5-50", marked: true }]);
  });
});

describe("a smaller difference, which is kept and not marked", () => {
  it("is a difference of small words only", () => {
    expect(compare("we gave a grant to the school last year", "we gave the grant to the school last year").differences).toEqual([{ at: 2, words: 1, heard: "the", marked: false }]);
    expect(marks("So such an amazing project that is being proposed", "So such a amazing project that is being proposed")).toEqual([false]);
    expect(marks("I think that we owe it to the people here", "I think we owe it to the people here")).toEqual([false]);
    expect(marks("the vote was on budget for the coming year again", "the vote was on the budget for the coming year again")).toEqual([false]);
    expect(marks("they need a place to stay in for the night", "they need a place to stay for the night")).toEqual([false]);
    expect(marks("you can pay and leave whenever you want to go", "you can pay or leave whenever you want to go")).toEqual([false]);
    expect(marks("thank you to the staff for all of the work", "thank you to staff for all the work")).toEqual([false, false]);
    // A word that can turn what was said around is not a small one.
    expect(marks("we moved the money to the general fund last year", "we moved the money from the general fund last year")).toEqual([true]);
    expect(marks("the mayor asked the council to wait a week", "the mayor asked this council to wait a week")).toEqual([true]);
  });

  it("is a word or a phrase said twice", () => {
    const twice = "they are interested in how policy gets made and what these institutions do";
    expect(compare(twice, "they are interested in how policy gets made and what these, what these, uh, institutions do").differences).toEqual([{ at: 9, words: 0, heard: "what these", marked: false }]);
    expect(marks("we need to fund the whole program again next year", "we need to fund the whole, the whole program again next year")).toEqual([false]);
    // With "you know" or "I mean" between, or alone.
    expect(marks("we are going to work in the new year as well", "we are going to work in, you know, in the new year as well")).toEqual([false]);
    expect(marks("we are going to work in the new year as well", "we are going to work, you know, in the new year as well")).toEqual([false]);
    expect(marks("they are interested in how policy gets made in this city", "they are interested in, I mean, in how policy gets made in this city")).toEqual([false]);
    // The words that were said twice may hold a "not": nothing is turned round.
    expect(marks("and I will never vote for a rate increase like this", "and I will never, I will never vote for a rate increase like this")).toEqual([false]);
  });

  it("is a false start that ends in the same word", () => {
    expect(compare("the court understands what their powers are in this case", "the court understands that their, what their, um, powers are in this case").differences).toEqual([{ at: 3, words: 0, heard: "that their", marked: false }]);
    // One word more before the speaker is at the same word again.
    expect(marks("I want to really do it right this time", "I want to do, to really do it right this time")).toEqual([false]);
    expect(marks("I think we should not have voted on this last year", "I think we should have, we should not have voted on this last year")).toEqual([false]);
  });

  it("is a false start of two to four words, with at least half of them said again", () => {
    const fund = "so we will fund roads next year and the year after that as well";
    expect(marks(fund, "so we could fund roads, we will fund roads next year and the year after that as well")).toEqual([false]);
    expect(marks("and I need to say this before we vote on it", "and I want to, I need to say this before we vote on it")).toEqual([false]);
    // Only its last word comes round again: that is another thing said, and it is marked.
    expect(asRead(fund, compare(fund, "so they might cut roads, we will fund roads next year and the year after that as well"))).toEqual([{ after: "so", heard: "they might cut roads", marked: true }]);
    // Five words that only the second model wrote are not passed over as a false start.
    const parks = "so we will fund parks and roads next year and the year after that as well";
    expect(asRead(parks, compare(parks, "so we will also fund roads, we will fund parks and roads next year and the year after that as well"))).toEqual([{ after: "so", heard: "we will also fund roads", marked: true }]);
  });

  it("is a word begun before the whole word", () => {
    // As the second model joins them, whatever the length of the beginning.
    expect(compare("the work of the department is done for now", "the work of the de-department is done for now").differences).toEqual([{ at: 4, words: 0, heard: "de-department", marked: false }]);
    expect(marks("I think the council should decide this matter tonight", "I think the co-council should decide this matter tonight")).toEqual([false]);
    expect(marks("to pay for whatever they're working on this year", "to pay for what-whatever they're working on this year")).toEqual([false]);
    // Written by itself, when it has three letters or more.
    expect(marks("to pay for whatever they're working on this year", "to pay for what, whatever they're working on this year")).toEqual([false]);
    expect(marks("to pay for what whatever they're working on this year", "to pay for whatever they're working on this year")).toEqual([false]);
    // A word of one or two letters written by itself is a word.
    expect(marks("and then went to the site on the east side", "and then we went to the site on the east side")).toEqual([true]);
    // And nothing is the beginning of a word that turns a sentence round.
    expect(marks("so they cannot support this item on the floor tonight", "so they can, cannot support this item on the floor tonight")).toEqual([true]);
  });

  it("is a quote's first word when it is only “And”, “So” or “But”", () => {
    expect(compare("And so I don't think we can ask them", "so, uh, I don't think we can ask them").differences).toEqual([{ at: 0, words: 1, heard: "", marked: false }]);
    expect(marks("So I just had one question about the item", "Well, I just had one question about the item")).toEqual([false]);
    expect(marks("But I just had one question about the item", "I just had one question about the item")).toEqual([false]);
    // Not when the second model wrote a word there that turns the sentence round.
    expect(marks("So I just had one question about the item", "No, I just had one question about the item")).toEqual([true]);
    // And only the first word: further in, "so" for "no" is a different word.
    expect(marks("I just had one question, so I asked it", "I just had one question, no I asked it")).toEqual([true]);
    // Any other first word is a word.
    expect(marks("Well I think we should hear from the staff", "I think we should hear from the staff")).toEqual([true]);
  });

  it("is never a restart with a “not” or a number that the words after it do not have", () => {
    expect(compare("I think we should have voted on this last year", "I think we shouldn't have, we should have voted on this last year").differences).toEqual([{ at: 2, words: 0, heard: "we shouldn't have", marked: true }]);
    expect(marks("so I can't support this item on the floor tonight", "so I can, I can't support this item on the floor tonight")).toEqual([true]);
    const units = "this is about the fifty units on the east side";
    expect(asRead(units, compare(units, "this is about the fifteen units, the fifty units on the east side"))).toEqual([
      { after: "about", heard: "the", marked: false },
      { after: "about", heard: "fifteen units", marked: true },
    ]);
  });

  it("keeps its place when a quote opens on words that are said twice further on", () => {
    // The second model's "and" opens the quote: it is not given up to the phrase said twice.
    expect(compare("and what these institutions do for the city matters", "and what these, what these, uh, institutions do for the city matters").differences).toEqual([{ at: 1, words: 0, heard: "what these", marked: false }]);
    // Nor are a quote's first words given up to the same words said again later.
    const moment = "Give me one moment here while I give instructions in Spanish.";
    expect(asRead(moment, compare(moment, "Give me one moment here while, moment here while I give instructions in Spanish."))).toEqual([{ after: "one", heard: "moment here while", marked: false }]);
  });

  it("takes a word added just after a quote's first word as added, not as the first word changed", () => {
    const segue = "the perfect segue to tell me that you should head to Broadway";
    expect(asRead(segue, compare(segue, "the budget perfect segue to tell me that you should head to Broadway"))).toEqual([{ after: "the", heard: "budget", marked: true }]);
    expect(asRead(segue, compare(segue, "the by perfect segue to tell me that you should head to Broadway"))).toEqual([{ after: "the", heard: "by", marked: false }]);
    // With a word before the quote in the second model's piece of the recording, as there often is.
    expect(asRead(segue, compare(segue, "and the budget perfect segue to tell me that you should head to Broadway"))).toEqual([{ after: "the", heard: "budget", marked: true }]);
    // A first word that really was heard as another is still that.
    expect(asRead(segue, compare(segue, "and a perfect segue to tell me that you should head to Broadway"))).toEqual([{ printed: "the", heard: "a", marked: false }]);
    expect(asRead(segue, compare(segue, "so this perfect segue to tell me that you should head to Broadway"))).toEqual([{ printed: "the", heard: "this", marked: true }]);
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
    expect(third.differences).toEqual([{ at: 10, words: 5, heard: "red blue green black white", marked: true }]);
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

  it("counts only the differences a tab marks", () => {
    // Eight small words added to fifteen: more than four places and more than a third, and none of substance.
    const small = compare(FIFTEEN, "alpha a bravo the charlie in delta of echo to foxtrot for golf at hotel on india juliet kilo lima mike november oscar");
    expect(small.apart).toBe(false);
    expect(small.differences).toHaveLength(8);
    expect(small.differences.every(({ marked }) => !marked)).toBe(true);
    // Four words of substance and four small ones: still four places to mark.
    const four = compare(FIFTEEN, "alpha a bravo the charlie in delta of echo foxtrot golf hotel red juliet blue lima green november black");
    expect(four.apart).toBe(false);
    expect(four.differences.filter(({ marked }) => marked).map(({ heard }) => heard)).toEqual(["red", "blue", "green", "black"]);
    expect(four.differences.filter(({ marked }) => !marked)).toHaveLength(4);
    // A fifth word of substance is one too many.
    expect(compare(FIFTEEN, "alpha bravo white delta echo foxtrot golf hotel red juliet blue lima green november black")).toEqual({ differences: [], apart: true });
  });
});

describe("a difference has to come back", () => {
  const printed = LEWIS.split(" ");
  const once = LEWIS.replace("department", "debarment");
  const both = LEWIS.replaceAll("department", "debarment");

  it("keeps a difference the second model wrote both times", () => {
    expect(secondHearing(printed, [both, both]).differences).toEqual([
      { at: 8, words: 1, heard: "debarment", marked: true },
      { at: 16, words: 1, heard: "debarment", marked: true },
    ]);
  });

  it("drops a difference the second model did not write again", () => {
    expect(secondHearing(printed, [both, once]).differences).toEqual([{ at: 8, words: 1, heard: "debarment", marked: true }]);
    expect(secondHearing(printed, [both, LEWIS])).toEqual(SAME);
  });

  it("keeps the first listen's words where the second listen differed in another way", () => {
    expect(secondHearing(printed, [once, LEWIS.replace("department", "apartment")]).differences).toEqual([{ at: 8, words: 1, heard: "debarment", marked: true }]);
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
    expect(secondHearing(printed, [other, once]).differences).toEqual([{ at: 8, words: 1, heard: "debarment", marked: true }]);
    expect(cameBack({ differences: [{ at: 8, words: 1, heard: "debarment", marked: true }], apart: false }, far)).toEqual({ differences: [{ at: 8, words: 1, heard: "debarment", marked: true }], apart: false });
  });

  it("takes a word of substance to bring a word of substance back", () => {
    const unit = "I just had one question regarding the department because I care";
    const mark = [{ at: 7, words: 1, heard: "debarment", marked: true }];
    // "debarment" both times.
    expect(secondHearing(unit.split(" "), [unit.replace("department", "debarment"), unit.replace("department", "de-debarment")]).differences).toEqual(mark);
    // The second time the printed word, with a word said twice right beside it: that is no second "debarment".
    expect(secondHearing(unit.split(" "), [unit.replace("department", "debarment"), unit.replace("the department", "the, the department because, because")])).toEqual(SAME);
    // A smaller difference comes back with any difference at the same place.
    expect(secondHearing(unit.split(" "), [unit.replace("the department", "a department"), unit.replace("the department", "this department")]).differences).toEqual([{ at: 6, words: 1, heard: "a", marked: false }]);
    expect(cameBack({ differences: mark, apart: false }, { differences: [{ at: 7, words: 0, heard: "the", marked: false }], apart: false })).toEqual(SAME);
    expect(cameBack({ differences: mark, apart: false }, { differences: [{ at: 7, words: 1, heard: "apartment", marked: true }], apart: false }).differences).toEqual(mark);
  });

  it("knows whether a second hearing found anything, and whether a tab has anything to show", () => {
    const one = (marked: boolean): Compared => ({ differences: [{ at: 8, words: 1, heard: "debarment", marked }], apart: false });
    expect(differs(SAME)).toBe(false);
    expect(differs({ differences: [], apart: true })).toBe(true);
    expect(differs(one(true))).toBe(true);
    expect(differs(one(false))).toBe(true);
    expect(matters(SAME)).toBe(false);
    expect(matters({ differences: [], apart: true })).toBe(true);
    expect(matters(one(true))).toBe(true);
    expect(matters(one(false))).toBe(false);
    // A hearing kept before marks were weighed says nothing about its mark: it counts as marked.
    expect(matters({ differences: [{}], apart: false })).toBe(true);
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
