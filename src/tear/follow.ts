// Words longer than the card they are on. Which part of it moves, and how it keeps up with the voice.

/** Something printed on a sheet: how far down the sheet it starts and ends. */
export type Line = { top: number; bottom: number };
/** The sheet itself: how long it is, how much of it shows, and how far it has been moved up. */
export type Sheet = { at: number; shows: number; long: number };

/** How much is kept in sight past the word being spoken, in heights of that word: the next line, clear of the edge. */
const AHEAD = 1.75;
/** How much of the sheet the torn edge over it covers, and a little more. */
const EDGE = 12;
/** Closer than this to where it is going, and it is there. */
const THERE = 0.5;
/** How quickly it gets there: most of the way in this many milliseconds. */
const PACE_MS = 130;

const lowest = ({ shows, long }: Sheet) => Math.max(0, long - shows);

/** How far up the sheet has to be for a word on it to be in sight, with the next line. It moves no more than that. */
export function keepInSight(word: Line, sheet: Sheet): number {
  const tall = word.bottom - word.top;
  const spare = Math.max(0, sheet.shows - tall);
  // With room for hardly more than one line, what is still to come goes before what has been said.
  const under = Math.min(tall * AHEAD, Math.max(spare / 2, spare - EDGE));
  const over = Math.min(tall * AHEAD, spare - under);
  const least = word.bottom + under - sheet.shows;
  const most = word.top - over;
  const at = Math.min(most, Math.max(least, sheet.at));
  return Math.max(0, Math.min(lowest(sheet), at));
}

/** One frame of the way there. */
export function glide(at: number, to: number, ms: number): number {
  const next = to + (at - to) * Math.exp(-ms / PACE_MS);
  return Math.abs(to - next) < THERE ? to : next;
}

/** Whether there is more of the sheet above what shows, and below it. */
export const more = (sheet: Sheet) => ({
  above: sheet.at > 1,
  below: sheet.at < lowest(sheet) - 1,
});

/**
 * Whether the sheet is somewhere it was not put, so that somebody has moved it by hand. A sheet that has
 * become shorter is moved down by the browser, and that is nobody.
 */
export const movedByHand = (put: number, sheet: Sheet) =>
  Math.abs(sheet.at - Math.min(put, lowest(sheet))) > 2;

/**
 * Whether the words are left with too little room to be read in, once everything under them has had its
 * own. Then all of the card between the name and the buttons moves, and not the words alone.
 */
export const tooTight = (words: Sheet, least: number) =>
  words.shows < Math.min(least, words.long) - 1;
