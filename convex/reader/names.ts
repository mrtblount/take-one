// Matching a name as the transcript spelled it to a seated member.
//
// Speech models mishear surnames ("Hines" for Hinds, "Cashman" for Kashmann), so names are compared by
// sound and spelling together: an edit distance in which swapping letters that sound alike is cheap.

import type { Member } from "./types";
import { plain } from "./text";

/** A match this good stands by itself. */
export const STRONG = 0.72;
/** A match this good counts only when something else agrees, such as the place in the calling order. */
export const WEAK = 0.5;
/** How far the best member must be ahead of the next best. */
const MARGIN = 0.08;

const VOWELS = new Set(["a", "e", "i", "o", "u", "y"]);

/** Letters that are easily heard as one another. */
const ALIKE: string[] = ["ckq", "sz", "cs", "fv", "bv", "dt", "bp", "gj", "gk", "mn", "iy", "uw", "jh", "jy"];
const alikePairs = new Set<string>();
for (const group of ALIKE) {
  for (const a of group) for (const b of group) if (a !== b) alikePairs.add(a + b);
}

function substitution(a: string, b: string): number {
  if (a === b) return 0;
  if (alikePairs.has(a + b)) return 0.3;
  if (VOWELS.has(a) && VOWELS.has(b)) return 0.6;
  return 1;
}

function gap(letter: string): number {
  if (letter === "h") return 0.5;
  return VOWELS.has(letter) ? 0.7 : 1;
}

/** Spelling habits that do not change the sound: "ph", "ck", "gh", doubled letters. */
function soundSpelling(text: string): string {
  return text
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/gh/g, "g")
    .replace(/(.)\1+/g, "$1");
}

/** How alike two plain spellings are, from 0 (nothing in common) to 1 (the same). */
export function similarity(a: string, b: string): number {
  const x = soundSpelling(a);
  const y = soundSpelling(b);
  if (x === y) return 1;
  if (x.length === 0 || y.length === 0) return 0;
  let previous = new Array<number>(y.length + 1);
  previous[0] = 0;
  for (let j = 1; j <= y.length; j++) previous[j] = previous[j - 1] + gap(y[j - 1]);
  for (let i = 1; i <= x.length; i++) {
    const current = new Array<number>(y.length + 1);
    current[0] = previous[0] + gap(x[i - 1]);
    for (let j = 1; j <= y.length; j++) {
      current[j] = Math.min(
        previous[j - 1] + substitution(x[i - 1], y[j - 1]),
        previous[j] + gap(x[i - 1]),
        current[j - 1] + gap(y[j - 1]),
      );
    }
    previous = current;
  }
  return Math.max(0, 1 - previous[y.length] / Math.max(x.length, y.length));
}

export type NameMatch = {
  memberId: string;
  /** 0 to 1. */
  score: number;
  /** True when the match stands without other evidence. */
  strong: boolean;
};

export type NameIndex = {
  roster: Member[];
  byId: Map<string, Member>;
  targets: { memberId: string; text: string }[];
  cache: Map<string, NameMatch | null>;
};

/** The parts of a surname: "Gonzales-Gutierrez" -> ["gonzales", "gutierrez"]. */
function nameParts(name: string): string[] {
  return name
    .split(/[\s\-–—]+/)
    .map(plain)
    .filter((part) => part.length > 0);
}

/** Everything a member may be called by in a roll call: the surname, each half of a double surname, known spellings. */
export function nameIndex(roster: Member[]): NameIndex {
  const targets: { memberId: string; text: string }[] = [];
  const add = (memberId: string, text: string) => {
    if (text.length >= 2 && !targets.some((t) => t.memberId === memberId && t.text === text)) targets.push({ memberId, text });
  };
  for (const member of roster) {
    const parts = nameParts(member.lastName);
    add(member.id, parts.join(""));
    if (parts.length > 1) for (const part of parts) if (part.length >= 4) add(member.id, part);
    for (const alias of member.aliases ?? []) add(member.id, plain(alias));
  }
  return { roster, byId: new Map(roster.map((m) => [m.id, m])), targets, cache: new Map() };
}

/**
 * The member a spelling most likely names, or null when nobody comes close or two members are equally near.
 * `candidate` is one to three transcript words run together in plain form ("gonzalezgutierrez").
 */
export function matchName(index: NameIndex, candidate: string): NameMatch | null {
  const cached = index.cache.get(candidate);
  if (cached !== undefined) return cached;
  let result: NameMatch | null = null;
  if (candidate.length >= 2 && !/^\d+$/.test(candidate)) {
    const best = new Map<string, number>();
    for (const target of index.targets) {
      const score = similarity(candidate, target.text);
      if (score > (best.get(target.memberId) ?? 0)) best.set(target.memberId, score);
    }
    let top: { memberId: string; score: number } | null = null;
    let second = 0;
    for (const [memberId, score] of best) {
      if (!top || score > top.score) {
        if (top) second = Math.max(second, top.score);
        top = { memberId, score };
      } else {
        second = Math.max(second, score);
      }
    }
    if (top && top.score >= WEAK && top.score - second >= MARGIN) {
      result = { memberId: top.memberId, score: top.score, strong: top.score >= STRONG };
    }
  }
  index.cache.set(candidate, result);
  return result;
}

/** How close a spelling is to one particular member, whatever the others score. */
export function scoreFor(index: NameIndex, candidate: string, memberId: string): number {
  let best = 0;
  for (const target of index.targets) {
    if (target.memberId !== memberId) continue;
    best = Math.max(best, similarity(candidate, target.text));
  }
  return best;
}

/** Words that come before or after a name in a roll call or when the chair hands over the floor. */
const TITLES = new Set([
  "mr",
  "mrs",
  "ms",
  "miss",
  "mister",
  "madam",
  "madame",
  "councilmember",
  "councilmembers",
  "councilman",
  "councilwoman",
  "councilperson",
  "council",
  "member",
  "members",
  "president",
  "vicepresident",
  "vice",
  "chair",
  "chairman",
  "chairwoman",
  "chairperson",
  "vicechair",
  "pro",
  "tem",
  "protem",
  "alderman",
  "alderwoman",
  "alderperson",
  "commissioner",
  "supervisor",
  "mayor",
  "vicemayor",
  "deputy",
  "director",
  "trustee",
  "selectman",
  "selectwoman",
]);

/** True for an honorific or office word ("Councilmember", "Mr.", "President"). */
export function isTitle(plainWord: string): boolean {
  return TITLES.has(plainWord);
}

/** Number words the speech model writes as digits where a name was said: "Councilmember 5" for Fife. */
const DIGIT_SOUNDS: Record<string, string> = {
  "1": "one",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  "10": "ten",
};

/** A name as it would sound if a bare digit in it were read aloud. */
export function soundOfDigits(plainWord: string): string {
  return DIGIT_SOUNDS[plainWord] ?? plainWord;
}
