import { describe, expect, it } from "vitest";
import { inPassing, marked } from "../src/tear/heardAgain";

// "So I just had one question regarding the department because I don't really love removing the department as an option": 20 words.
const WORDS = 20;
const STAR = { mark: "*", says: "A second speech model heard “debarment” here." };
const one = (at: number) => ({ at, words: 1, note: null, after: [] });

describe("what a second speech model heard, marked on the printed words", () => {
  it("marks nothing when no second model has heard the words, or when it heard the same", () => {
    for (const second of [null, undefined, { differences: [], apart: false }]) {
      const { runs, notes, closing } = marked(WORDS, second);
      expect(runs).toEqual(Array.from({ length: WORDS }, (_, at) => one(at)));
      expect(notes).toEqual([]);
      expect(closing).toBeNull();
    }
  });

  it("marks the one word that was heard differently and says what was heard", () => {
    const { runs, notes, closing } = marked(WORDS, { differences: [{ at: 8, words: 1, heard: "debarment" }], apart: false });
    expect(runs).toHaveLength(WORDS);
    expect(runs[8]).toEqual({ at: 8, words: 1, note: STAR, after: [] });
    expect(runs.filter((run) => run.note)).toHaveLength(1);
    expect(notes).toEqual([STAR]);
    expect(closing).toBe("Press the word to hear it again.");
  });

  it("prints one note for two places where the same word was heard", () => {
    // The tab that prints "department" twice where the member says "debarment".
    const { runs, notes, closing } = marked(WORDS, { differences: [{ at: 8, words: 1, heard: "debarment" }, { at: 16, words: 1, heard: "debarment" }], apart: false });
    expect(runs.filter((run) => run.note).map((run) => [run.at, run.note])).toEqual([[8, STAR], [16, STAR]]);
    expect(notes).toEqual([STAR]);
    expect(closing).toBe("Press a marked word to hear it again.");
  });

  it("numbers the notes when there are several, and sets the words of one place together", () => {
    const { runs, notes } = marked(WORDS, {
      differences: [{ at: 2, words: 2, heard: "15 million dollars" }, { at: 8, words: 1, heard: "" }, { at: 11, words: 0, heard: "really" }, { at: 16, words: 3, heard: "" }],
      apart: false,
    });
    expect(notes).toEqual([
      { mark: "1", says: "A second speech model heard “15 million dollars” here." },
      { mark: "2", says: "A second speech model did not hear this word." },
      { mark: "3", says: "A second speech model also heard “really” here." },
      { mark: "4", says: "A second speech model did not hear these words." },
    ]);
    expect(runs.map((run) => run.words).reduce((sum, words) => sum + words, 0)).toBe(WORDS);
    expect(runs[2]).toEqual({ at: 2, words: 2, note: notes[0], after: [] });
    // A word only the second model heard is marked in the gap, after the word before it.
    expect(runs.find((run) => run.at === 10)).toEqual({ at: 10, words: 1, note: null, after: [notes[2]] });
    expect(runs.find((run) => run.at === 16)).toEqual({ at: 16, words: 3, note: notes[3], after: [] });
  });

  it("points to the clip when there is no printed word to press", () => {
    expect(marked(WORDS, { differences: [{ at: 11, words: 0, heard: "really" }], apart: false }).closing).toBe("The clip is the record.");
  });

  it("marks no word when the whole passage was heard differently, and says so once", () => {
    const { runs, notes, closing } = marked(WORDS, { differences: [], apart: true });
    expect(runs.every((run) => run.note === null && run.after.length === 0)).toBe(true);
    expect(notes).toEqual([]);
    expect(closing).toBe("A second speech model heard this passage differently. The clip is the record.");
  });

  it("leaves out a place that does not fit the words", () => {
    const second = { differences: [{ at: 19, words: 3, heard: "x" }, { at: -1, words: 1, heard: "x" }, { at: 4, words: 2, heard: "y" }, { at: 5, words: 1, heard: "z" }], apart: false };
    const { runs, notes } = marked(WORDS, second);
    expect(notes).toEqual([{ mark: "*", says: "A second speech model heard “y” here." }]);
    expect(runs.filter((run) => run.note).map((run) => run.at)).toEqual([4]);
  });

  it("says a note in passing, for someone who is read the words aloud", () => {
    expect(inPassing(STAR)).toBe("a second speech model heard “debarment” here");
  });
});
