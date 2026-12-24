import { CAP_HEIGHT, widthOf } from "./advance";

export type Line = {
  text: string;
  /** Type size as a share of the width being filled. */
  size: number;
};

type Fit = {
  /** How tall the whole block should come out, as a share of its width. */
  height?: number;
  /** The largest type allowed, as a share of the width. Lines that reach it stop short of the edge. */
  largest?: number;
  maxLines?: number;
};

/** Space between two lines, as a share of the width. The stylesheet uses the same number. */
const LEADING = 0.022;

/** Words that look stranded at the end of a line. */
const HANGERS = new Set([
  "a",
  "an",
  "and",
  "at",
  "by",
  "for",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);

/** "$734 million" and "3 hours" stay on one line: the space inside them does not break. */
const bindNumbers = (text: string) =>
  text.replace(
    /(\d) (million|billion|percent|cents|hours?|minutes?|years?)/gi,
    "$1\u00a0$2",
  );

/**
 * Breaks a headline into lines and sizes each to fill the full width, the way a poster shop set
 * wood type: short lines come out huge, long ones smaller. Tries every way of breaking it and keeps
 * the block closest to the height asked for, preferring lines of similar size with the biggest first.
 */
export function fitLines(
  text: string,
  { height = 0.4, largest = 0.42, maxLines = 4 }: Fit = {},
): Line[] {
  const words = bindNumbers(text.trim()).split(/ +/);
  let best: Line[] = [];
  let bestCost = Infinity;

  const consider = (lines: Line[]) => {
    const sizes = lines.map((line) => line.size);
    const tall =
      sizes.reduce((sum, size) => sum + size * CAP_HEIGHT, 0) +
      (lines.length - 1) * LEADING;
    const spread = Math.max(...sizes) / Math.min(...sizes) - 1;
    const stranded = lines
      .slice(0, -1)
      .filter((line) =>
        HANGERS.has(line.text.replace(/.* /, "").toLowerCase()),
      );
    const short = lines.filter((line) => line.size === largest);
    const cost =
      Math.abs(tall - height) * 3 +
      spread * 0.4 +
      stranded.length * 0.08 +
      short.length * 0.5 +
      (sizes[0] < sizes[sizes.length - 1] ? 0.1 : 0);
    if (cost < bestCost) {
      best = lines;
      bestCost = cost;
    }
  };

  const breakFrom = (start: number, lines: Line[]) => {
    if (start === words.length) return consider(lines);
    if (lines.length === maxLines) return;
    for (let end = start + 1; end <= words.length; end++) {
      const line = words.slice(start, end).join(" ");
      breakFrom(end, [
        ...lines,
        { text: line, size: Math.min(largest, 1 / widthOf(line)) },
      ]);
    }
  };
  breakFrom(0, []);
  return best;
}
