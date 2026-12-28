import type { TabView } from "../../convex/views";

type Second = NonNullable<NonNullable<TabView["remark"]>["heardAgain"]>;

/** A note under a member's words: what a second speech model heard at the place its mark is printed. */
export type Note = { mark: string; says: string };

/** Printed words that are set together: one word both models heard alike, or the words of one place the second heard differently. */
export type Run = {
  /** The first word, and how many. */
  at: number;
  words: number;
  /** The note for this place, when the second model heard these words differently. */
  note: Note | null;
  /** Notes for words only the second model heard, in the gap after this run. */
  after: Note[];
};

/** A member's printed words with what a second speech model heard differently marked on them. */
export type Marked = {
  runs: Run[];
  /** Each note once, in the order its mark first appears. */
  notes: Note[];
  /** Said once under the notes: what to do about them, or that the whole passage was heard differently. Null when there is nothing to say. */
  closing: string | null;
};

const sentence = ({ words, heard }: Second["differences"][number]) =>
  words === 0
    ? `A second speech model also heard “${heard}” here.`
    : heard === ""
      ? `A second speech model did not hear ${words === 1 ? "this word" : "these words"}.`
      : `A second speech model heard “${heard}” here.`;

/**
 * Sets what a second speech model heard against `count` printed words. Nothing is replaced: the words
 * stay as printed, a place where it heard a different word of substance gets a mark, and a note under
 * the words says what the second model heard there. The same note is printed once, however many
 * places it is for. A smaller difference (a word said twice, a false start, "a" for "an") is kept in
 * the record and is not marked here. When the whole passage was heard differently no word is marked,
 * and that is said once.
 */
export function marked(
  count: number,
  second: Second | null | undefined,
): Marked {
  if (second?.apart)
    return {
      runs: plain(count),
      notes: [],
      closing:
        "A second speech model heard this passage differently. The clip is the record.",
    };
  // Only the differences that are marked. One kept before marks were weighed says nothing, and is marked.
  const worthAMark = (second?.differences ?? []).filter(
    (place) => (place.marked as boolean | undefined) !== false,
  );
  // Only what fits these words, in order, and no place twice.
  const places: Second["differences"] = [];
  for (const place of [...worthAMark].sort((a, b) => a.at - b.at)) {
    const last = places[places.length - 1] as
      Second["differences"][number] | undefined;
    const fits =
      place.at >= 0 &&
      place.words >= 0 &&
      place.at + place.words <= count &&
      (place.words > 0 || place.at > 0);
    if (fits && (!last || place.at >= last.at + last.words)) places.push(place);
  }
  if (places.length === 0)
    return { runs: plain(count), notes: [], closing: null };

  const said = [...new Set(places.map(sentence))];
  // One note is starred. Several are numbered.
  const notes = said.map((says, i) => ({
    mark: said.length === 1 ? "*" : String(i + 1),
    says,
  }));
  const noteOf = (place: Second["differences"][number]) =>
    notes[said.indexOf(sentence(place))];

  const runs: Run[] = [];
  for (let at = 0; at < count;) {
    const place = places.find((one) => one.at === at && one.words > 0);
    runs.push({
      at,
      words: place?.words ?? 1,
      note: place ? noteOf(place) : null,
      after: [],
    });
    at += place?.words ?? 1;
  }
  for (const place of places) {
    if (place.words === 0)
      runs
        .find((run) => run.at + run.words === place.at)
        ?.after.push(noteOf(place));
  }
  const pressable = runs.filter((run) => run.note).length;
  const closing =
    pressable === 0
      ? "The clip is the record."
      : pressable === 1
        ? "Press the word to hear it again."
        : "Press a marked word to hear it again.";
  return { runs, notes, closing };
}

/** Every word on its own, with nothing marked. */
const plain = (count: number): Run[] =>
  Array.from({ length: count }, (_, at) => ({
    at,
    words: 1,
    note: null,
    after: [],
  }));

/** A note as part of a longer sentence, for someone who is read the words aloud: "a second speech model heard “debarment” here". */
export const inPassing = ({ says }: Note) =>
  `${says[0].toLowerCase()}${says.slice(1).replace(/\.$/, "")}`;
