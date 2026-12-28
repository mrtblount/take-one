// A second opinion on every quote.
//
// The words printed on a tab are one speech model's hearing of the recording. A second model hears
// the same seconds (assemblyai.ts), and this file compares the two hearings word by word. It never
// decides which is right. The printed words stay the first model's, and each place where the second
// model wrote a different word is kept, so the tab can show both.
//
// What is treated as the same words, and so is not a difference:
//   1. Letter case, punctuation and accents: "Mejía," is "mejia", "workers'" is "workers".
//   2. Where the spaces and hyphens fall: "council member" is "councilmember", "non-profit" is
//      "nonprofit", "26-1540" is "261540".
//   3. A number in digits or in words, with its dollar or percent sign: "$52,000" is "fifty-two
//      thousand dollars", "10%" is "ten percent", "7" is "seven", "1st" is "first", "2023" is "twenty
//      twenty-three", "5:30" is "five thirty". "15" is not "50", and "1.5" is not "15".
//   4. One word spelled two ways (SPELLINGS and SHORT below): "ok" is "okay", "alright" is "all
//      right", "gonna" is "going to", "'cause" is "because", "Mr." is "mister".
//   5. A contraction and its long form: "I'm" is "I am", "don't" is "do not", "it's" is "it is" or
//      "it has". "We'll" is not "well".
//   6. What one model writes down and another leaves out, though both heard it: a filler ("um",
//      "uh"), a word said twice in a row ("we, we", and "I, I'll"), a word begun and broken off
//      ("wh-", "C-council"), a model's own note ("[laughs]").
//   7. Anything the second model heard before the first printed word or after the last. Its piece
//      of the recording starts a little early and ends a little late.
// Everything else is a difference. That includes two words that sound alike ("department" and
// "debarment", "council" and "counsel") and a name spelled another way.
//
// When more than a third of the words differ, or they differ in more than four separate places, the
// two hearings are not set side by side word for word. The tab then says once that a second model
// heard the passage differently, and points at no word.
//
// A difference also has to come back. Speech models do not always write the same words for the same
// seconds, so a quote with a difference is heard once more, and a difference stands only where the
// second model differed both times (cameBack).
//
// Plain code: no Convex imports, no model.
import { plain } from "./checks";

/** One place where the second model wrote something other than the printed words. */
export type Difference = {
  /** The first printed word it covers, counted from 0. */
  at: number;
  /** How many printed words it covers. None: the second model heard something between two printed words, just before word `at`. */
  words: number;
  /** What the second model wrote there. Empty when it wrote nothing for those words. */
  heard: string;
};

/** How a second hearing of a quote compares with the printed words. */
export type Compared = {
  differences: Difference[];
  /**
   * True when more than a third of the words differ, or they differ in more than four separate
   * places. The two hearings are then too far apart to set side by side word for word, so no single
   * word is pointed at and `differences` is empty.
   */
  apart: boolean;
};

/** More than this share of the words differing is not the same passage. */
const APART = 1 / 3;
/** More separate places than this are not pointed at one by one either: a tab would be all marks. */
const MOST_PLACES = 4;

// ---- Words ----

/** A word as it is compared. */
type Token = {
  /** Letters and digits only. A number is its digits: "fifty" and "50" are both "50". */
  key: string;
  /**
   * Every way it may be written, the key first: "it's" is "its", "itis" or "ithas". A number's value
   * is fenced ("#50#"), so that it is never taken for part of a longer number.
   */
  forms: string[];
  /** The words it came from, as they were written: from `from` up to, not including, `to`. */
  from: number;
  to: number;
  /** True for a number, which is never taken for a word said twice. */
  number?: true;
  /** True when a comma or a full stop follows it. */
  stop?: boolean;
  /** For a contraction, the word it is built on: "i" for "I'll". */
  stem?: string;
};

/** Sounds a speaker makes while thinking. One model writes them down, another leaves them out. */
const FILLERS = new Set(["um", "umm", "uhm", "uh", "uhh", "er", "erm", "ah", "eh", "oh", "hm", "hmm", "mm", "mmm"]);

/** One word spelled two ways. The spelling on the left is compared as the one on the right. */
const SPELLINGS: Record<string, string> = { ok: "okay", alright: "allright", dollars: "dollar", cents: "cent" };

/** A short form and what it stands for, written without spaces. */
const SHORT: Record<string, string[]> = {
  gonna: ["goingto"],
  wanna: ["wantto"],
  gotta: ["gotto"],
  kinda: ["kindof"],
  sorta: ["sortof"],
  outta: ["outof"],
  lemme: ["letme"],
  gimme: ["giveme"],
  cause: ["because"],
  cuz: ["because"],
  cos: ["because"],
  til: ["until"],
  till: ["until"],
  em: ["them"],
  yall: ["youall"],
  mr: ["mister"],
  mrs: ["missus"],
  dr: ["doctor", "drive"],
  st: ["street", "saint"],
  ave: ["avenue"],
  blvd: ["boulevard"],
  vs: ["versus"],
  etc: ["etcetera"],
};

/** A sign that stands for a word when it is written alone. */
const SIGNS: Record<string, string> = { "&": "and", "%": "percent", "+": "plus" };

/** The beginnings of real words. "re-read" is a word; "th-the" is a stumble. */
const PREFIXES = new Set(["re", "co", "de", "un", "in", "pre", "pro", "non", "sub", "mis", "dis", "bi", "tri", "out", "up"]);

/** Contractions that, without their apostrophe, are another word: "we'll" and "well", "we're" and "were". */
const OTHER_WORDS = new Set(["well", "were", "hell", "shell", "ill", "wed", "shed", "id", "cant", "wont"]);

/** A word as it was written, without the punctuation around it. A dollar or percent sign is part of the word. */
const bare = (text: string) => text.replace(/^[^\p{L}\p{N}$]+/u, "").replace(/[^\p{L}\p{N}%]+$/u, "");

/**
 * A contraction as it is compared: its own key, and the long forms it may stand for, without spaces.
 * "don't" is also "donot"; "it's" is also "itis" and "ithas". Null for a word that is not one.
 */
function contraction(word: string): { key: string; forms: string[]; stem: string } | null {
  const parts = /^(.+?)(n['’]t|['’](?:m|re|ve|ll|d|s))$/i.exec(bare(word));
  if (!parts) return null;
  const stem = plain(parts[1]);
  const ending = plain(parts[2]);
  const whole = `${stem}${ending}`;
  if (stem === "") return null;
  // "'s" is "is" or "has", and in "let's" it is "us". As a possessive it has no long form, and an
  // apostrophe there is punctuation: "council's" and "councils" are compared alike.
  if (ending === "s") return { key: whole, stem, forms: [whole, ...(stem === "let" ? ["letus"] : [`${stem}is`, `${stem}has`])] };
  // The others keep their apostrophe in the key when the letters alone spell another word.
  const key = OTHER_WORDS.has(whole) ? `${stem}'${ending}` : whole;
  // "can't" is "cannot", "won't" is "will not". "ain't" has no long form.
  const irregular: Record<string, string> = { ca: "can", wo: "will", sha: "shall" };
  const long: Record<string, string[]> = {
    nt: stem === "ai" ? [] : [`${irregular[stem] ?? stem}not`],
    m: [`${stem}am`],
    re: [`${stem}are`],
    ve: [`${stem}have`],
    ll: [`${stem}will`],
    d: [`${stem}would`, `${stem}had`, `${stem}did`],
  };
  return { key, stem, forms: [key, ...long[ending]] };
}

// ---- Numbers ----

type NumberWord = { value: number; kind: "unit" | "teen" | "tens" | "hundred" | "scale"; ordinal?: boolean };

const NUMBER_WORDS: Record<string, NumberWord> = {};
{
  const add = (kind: NumberWord["kind"], names: string, values: number[], ordinal?: boolean) =>
    names.split(" ").forEach((name, i) => (NUMBER_WORDS[name] = { value: values[i], kind, ordinal }));
  const count = (from: number, to: number, step = 1) => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
  add("unit", "zero one two three four five six seven eight nine", count(0, 9));
  add("teen", "ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen", count(10, 19));
  add("tens", "twenty thirty forty fifty sixty seventy eighty ninety", count(20, 90, 10));
  add("hundred", "hundred", [100]);
  add("scale", "thousand million billion trillion", [1e3, 1e6, 1e9, 1e12]);
  add("unit", "first second third fourth fifth sixth seventh eighth ninth", count(1, 9), true);
  add("teen", "tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth", count(10, 19), true);
  add("tens", "twentieth thirtieth fortieth fiftieth sixtieth seventieth eightieth ninetieth", count(20, 90, 10), true);
  add("hundred", "hundredth", [100], true);
  add("scale", "thousandth millionth billionth", [1e3, 1e6, 1e9], true);
}

/** A number's value with a fence each side: "#50#". Two of them side by side are two numbers, not one longer one. */
const fenced = (value: string) => `#${value}#`;

/** The value of one number word read alone, as a key: "twenty" is "20", "second" is "2th". */
const alone = ({ value, ordinal }: NumberWord) => `${value}${ordinal ? "th" : ""}`;

/** One piece of a written word, before numbers are put together. */
type Piece = {
  /** Which written word it is part of. */
  at: number;
  key: string;
  forms: string[];
  /** Set when the piece is a number word: "fifty", "hundred", "first". */
  word?: NumberWord;
  /** Set when the piece is written in digits: its digits without the point, and how many of them follow the point. */
  digits?: { whole: number; places: number; dollar: boolean; percent: boolean; ordinal: boolean };
  /** True when a comma or a full stop follows, which a number does not carry on across. */
  stop: boolean;
  /** For a contraction, the word it is built on. */
  stem?: string;
};

/** A number being put together from the pieces that make it up. */
type Run = {
  /** What the finished thousands, millions and so on come to. */
  total: number;
  /** The part under a thousand that is being built, or null when there is none yet. */
  group: number | null;
  /** How many of the group's digits follow a decimal point. */
  places: number;
  /** What the group can no longer take: its hundreds, its tens, its ones. */
  hundreds: boolean;
  tens: boolean;
  ones: boolean;
  /** The smallest scale used so far. A million may be followed by a thousand, not the other way round. */
  smallest: number;
  dollar: boolean;
  percent: boolean;
  ordinal: boolean;
  from: number;
  to: number;
  stop: boolean;
  /** Written in digits, which may run on into the digits beside them: "26-1540" is "261540". */
  inDigits: boolean;
  /** The words it was made from, without spaces: a number said in words may also be a word ("no one"). */
  spelled: string;
  /** Two words read as numbers of their own, fenced: "twenty-second" may be 20 and 2nd. Null when it is not two words. */
  apart: string | null;
};

/** Starts a number at one piece. */
function begin(piece: Piece): Run {
  const run: Run = {
    total: 0, group: null, places: 0, hundreds: false, tens: false, ones: false, smallest: Infinity, dollar: false, percent: false,
    ordinal: false, from: piece.at, to: piece.at + 1, stop: piece.stop, inDigits: false, spelled: piece.key, apart: null,
  };
  if (piece.digits) {
    const { whole, places, dollar, percent, ordinal } = piece.digits;
    // Digits are a finished number. Only "hundred", "thousand" and the like can follow: "5 hundred", "1.5 million".
    return { ...run, group: whole, places, hundreds: !(places === 0 && whole >= 1 && whole <= 99), tens: true, ones: true, dollar, percent, ordinal, inDigits: true };
  }
  const { value, kind, ordinal = false } = piece.word!;
  const apart = fenced(alone(piece.word!));
  if (kind === "scale") return { ...run, total: value, smallest: value, ordinal, apart };
  // A group takes its tens before its ones, and neither twice: "twenty" can take "five", "five" and "fifteen" are full.
  return { ...run, group: value, hundreds: kind === "hundred", tens: kind !== "hundred", ones: kind === "unit" || kind === "teen", ordinal, apart };
}

/** Adds a number word to a number, when the word can follow what is there: "twenty" takes "five", "five" does not take "six". */
function take(run: Run, { value, kind, ordinal = false }: NumberWord): boolean {
  if (run.ordinal || run.percent) return false;
  const empty = run.group === null;
  if (kind === "unit" || kind === "teen" || kind === "tens") {
    if (value === 0 || run.places > 0) return false;
    // A year said as two numbers: "twenty twenty-three", "nineteen ninety".
    const year = kind !== "unit" && !empty && !run.inDigits && run.total === 0 && !run.hundreds && run.group! >= 10 && run.group! <= 99;
    // After "thousand" a new group starts.
    if (!year && (empty ? run.total === 0 : kind === "unit" ? run.ones : run.tens || run.ones)) return false;
    run.group = (run.group ?? 0) * (year ? 100 : 1) + value;
    run.hundreds = run.hundreds || year;
    run.tens = true;
    run.ones = kind !== "tens";
  } else if (kind === "hundred") {
    if (empty || run.hundreds || run.places > 0 || run.group! < 1) return false;
    run.group = run.group! * 100;
    run.hundreds = true;
    // "five hundred" can still take "and six".
    run.tens = run.ones = false;
  } else {
    // "1.5 million" is a whole number. "1.2345 thousand" is not, and is left as it is written.
    if (empty || value >= run.smallest || value < 10 ** run.places) return false;
    run.total += (run.group! * value) / 10 ** run.places;
    run.group = null;
    run.places = 0;
    run.hundreds = run.tens = run.ones = false;
    run.smallest = value;
  }
  run.ordinal = ordinal;
  return true;
}

/** The finished number as tokens: its digits, then "dollar" or "percent" when it carried the sign. */
function finish(run: Run): Token[] {
  const { from, to, stop } = run;
  const group = run.group ?? 0;
  const whole = run.total + Math.floor(group / 10 ** run.places);
  const after = run.places > 0 ? `p${String(group % 10 ** run.places).padStart(run.places, "0")}` : "";
  const key = `${whole}${after}${run.ordinal ? "th" : ""}`;
  // Whole numbers in digits may run on into each other. A number with a point may not: "1.5" is never "15".
  const loose = run.inDigits ? (run.places === 0 && !run.ordinal ? [key] : []) : [run.spelled];
  const forms = [...new Set([fenced(key), ...(run.apart ? [run.apart] : []), ...loose])];
  const sign = run.dollar ? "dollar" : run.percent ? "percent" : null;
  if (!sign) return [{ key, forms, from, to, number: true, stop }];
  return [
    { key, forms, from, to, number: true },
    { key: sign, forms: [sign], from, to, stop },
  ];
}

// ---- From written words to tokens ----

const NOTE = /^[[(].*[\])]$/;
/** A word that breaks off: it ends in a hyphen, as in "wh-". A dash after a whole word ("our—") is punctuation. */
const BROKEN_OFF = /[\p{L}\p{N}]-["'”’)\].,;:!?…]*$/u;
const STOP = /[.,;:!?…]["'”’)\]]*$/;

/** One written word as pieces: split at its hyphens, with numbers read and stumbles left out. */
function piecesOf(written: string, at: number): Piece[] {
  if (NOTE.test(written)) return [];
  const stop = STOP.test(written);
  // A time of day is its hour and its minutes: "5:30" is "five thirty", and "4:00" is "four".
  const spelled = written.replace(/(\d):(\d\d)(?!\d)/g, (_, hour: string, minutes: string) => (minutes === "00" ? hour : `${hour}-${minutes}`));
  let parts = spelled.split(/[-‐‑‒–—/]+/).filter((part) => part !== "");
  if (BROKEN_OFF.test(spelled)) parts = parts.slice(0, -1);
  // A word begun twice: "C-council", "th-the", "I-I".
  parts = parts.filter((part, i) => {
    const begun = plain(part);
    const whole = plain(parts[i + 1] ?? "");
    const stumble = begun !== "" && whole.startsWith(begun) && (begun === whole || begun.length === 1 || (begun.length <= 3 && !PREFIXES.has(begun)));
    return !stumble;
  });

  const pieces: Piece[] = [];
  parts.forEach((part, i) => {
    const piece = (key: string, more: Partial<Piece> = {}) => pieces.push({ at, key, forms: [key], stop: stop && i === parts.length - 1, ...more });
    const sign = SIGNS[part];
    if (sign) return piece(sign);
    const number = /^(\$)?(\d[\d,]*)(?:\.(\d+))?(%|st|nd|rd|th)?$/i.exec(bare(part));
    // Past fifteen digits a number is not held exactly, so it is compared as it is written.
    if (number && `${number[2]}${number[3] ?? ""}`.length <= 15) {
      const [, dollar, whole, after = "", ending = ""] = number;
      const digits = Number(`${whole.replace(/,/g, "")}${after}`);
      return piece(plain(part), { digits: { whole: digits, places: after.length, dollar: dollar !== undefined, percent: ending === "%", ordinal: ending !== "" && ending !== "%" } });
    }
    const key = plain(part);
    // "o'clock" says nothing that a time written "4:00" does not.
    if (key === "" || key === "oclock" || FILLERS.has(key)) return;
    const word = NUMBER_WORDS[key];
    if (word) return piece(key, { word });
    const short = contraction(part);
    if (short) return piece(short.key, { forms: short.forms, stem: short.stem });
    const spelling = SPELLINGS[key] ?? key;
    piece(spelling, { forms: [...new Set([spelling, ...(SHORT[key] ?? [])])] });
  });
  return pieces;
}

/** Written words as tokens to compare. Each token remembers which written words it came from. */
function tokensOf(written: string[]): Token[] {
  const pieces = written.flatMap(piecesOf);
  const tokens: Token[] = [];
  let run: Run | null = null;
  const close = () => {
    if (run) tokens.push(...finish(run));
    run = null;
  };

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    const next = pieces[i + 1] as Piece | undefined;
    const before = pieces[i - 1] as Piece | undefined;
    // A comma or a full stop ends a number: "twenty, five of them" is twenty and five.
    if (before?.stop) close();
    const open: Run | null = run;

    // "three hundred and five", "two thousand and twenty".
    const joins = piece.key === "and" && !piece.stop && next?.word !== undefined && next.word.kind !== "hundred" && next.word.kind !== "scale";
    if (open && joins && !open.ordinal && open.places === 0 && ((open.hundreds && !open.tens && !open.ones) || (open.group === null && open.total > 0))) {
      open.to = piece.at + 1;
      open.spelled += "and";
      open.apart = null;
      continue;
    }
    // "one point five": each word after "point" is one digit.
    const digit = (one: Piece | undefined) => one?.word?.kind === "unit" && !one.word.ordinal;
    if (open && piece.key === "point" && !piece.stop && digit(next) && open.group !== null && open.places === 0 && !open.ordinal && !open.percent) {
      open.spelled += "point";
      let at = i + 1;
      for (; digit(pieces[at]) && !pieces[at - 1].stop; at++) {
        open.group = open.group * 10 + pieces[at].word!.value;
        open.places++;
        open.to = pieces[at].at + 1;
        open.stop = pieces[at].stop;
        open.spelled += pieces[at].key;
      }
      open.apart = null;
      open.hundreds = open.tens = open.ones = true;
      i = at - 1;
      continue;
    }

    if (!piece.word && !piece.digits) {
      close();
      tokens.push({ key: piece.key, forms: piece.forms, from: piece.at, to: piece.at + 1, stop: piece.stop, stem: piece.stem });
      continue;
    }
    if (open && piece.word && take(open, piece.word)) {
      // Only a number of two words has a second reading: "twenty-second" as 20 and 2nd.
      open.apart = open.apart !== null && !open.apart.includes("##") ? open.apart + fenced(alone(piece.word)) : null;
      open.to = piece.at + 1;
      open.stop = piece.stop;
      open.spelled += piece.key;
      continue;
    }
    close();
    run = begin(piece);
    // "a hundred" and "a million" are one hundred and one million.
    const article = tokens[tokens.length - 1] as Token | undefined;
    const counts = piece.word?.kind === "hundred" || piece.word?.kind === "scale";
    if (counts && article && !article.number && (article.key === "a" || article.key === "an") && article.to === piece.at && !article.stop) {
      tokens.pop();
      run.from = article.from;
      run.spelled = `${article.key}${run.spelled}`;
      run.apart = null;
    }
    // A sign closes a number at once: "48%", "14th".
    if (run.percent || (piece.digits && run.ordinal)) close();
  }
  close();

  // A word said twice in a row is one word: "we, we", "hoping Hoping". So is a word begun again as a
  // contraction: "I, I'll", "we, we're".
  return tokens.filter((token, i) => {
    const before = tokens[i - 1] as Token | undefined;
    const next = tokens[i + 1] as Token | undefined;
    if (token.number) return true;
    if (before && !before.number && before.key === token.key) return false;
    return !(next && next.stem === token.key);
  });
}

// ---- Comparing ----

/** How many tokens on one side may be the same words as a different number on the other: "I am" and "I'm", "council member" and "councilmember". */
const LONGEST = 3;

const meet = (a: Token, b: Token) => a.key === b.key || a.forms.some((form) => b.forms.includes(form));

/** Every way a run of tokens may be written without spaces, up to a limit. */
function written(tokens: Token[]): Set<string> {
  let ways = [""];
  tokens.forEach((token, i) => {
    // Digits do not run on across a comma: "20, 5" is not "205".
    const held = token.number && token.stop && i < tokens.length - 1 ? token.forms.filter((form) => form.startsWith("#")) : token.forms;
    const forms = ways.length * held.length > 512 ? held.slice(0, 1) : held;
    ways = ways.flatMap((way) => forms.map((form) => way + form));
  });
  return new Set(ways);
}

/** Whether two runs of tokens are the same words, spaces and short forms aside. */
function sameWords(printed: Token[], heard: Token[]): boolean {
  if (printed.length === 0 || heard.length === 0) return printed.length === heard.length;
  const theirs = written(heard);
  for (const way of written(printed)) if (theirs.has(way)) return true;
  return false;
}

/** A second model's words as written words: its own notes taken out, split at the spaces. */
const wordsIn = (heard: string) =>
  heard
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/**
 * Compares the printed words of a quote with what a second model heard over the same seconds.
 * `printed` is one entry per printed word; `heard` is the second model's words, with spaces between.
 * Returns the places where they differ, in the order of the printed words.
 */
export function compareHearings(printed: string[], heard: string): Compared {
  const theirWords = wordsIn(heard);
  const ours = tokensOf(printed);
  const theirs = tokensOf(theirWords);
  const n = ours.length;
  const m = theirs.length;
  if (n === 0) return { differences: [], apart: false };

  // Whether the `a` printed tokens before `i` and the `b` heard tokens before `j` are the same words.
  const spans = [new Map<number, Set<string>>(), new Map<number, Set<string>>()];
  const ways = (side: 0 | 1, end: number, count: number) => {
    const key = end * (LONGEST + 1) + count;
    let found = spans[side].get(key);
    if (!found) spans[side].set(key, (found = written((side === 0 ? ours : theirs).slice(end - count, end))));
    return found;
  };
  const same = (i: number, a: number, j: number, b: number) => {
    if (a === 1 && b === 1) return meet(ours[i - 1], theirs[j - 1]);
    const yours = ways(1, j, b);
    for (const way of ways(0, i, a)) if (yours.has(way)) return true;
    return false;
  };

  // The fewest words to change, add or drop to turn one hearing into the other, so that one different
  // word does not throw the rest off. Words the second model heard before the first printed word or
  // after the last cost nothing.
  const width = m + 1;
  const cost = new Uint16Array((n + 1) * width);
  for (let i = 1; i <= n; i++) {
    cost[i * width] = i;
    for (let j = 1; j <= m; j++) {
      let best = Math.min(cost[(i - 1) * width + j - 1] + (same(i, 1, j, 1) ? 0 : 1), cost[(i - 1) * width + j] + 1, cost[i * width + j - 1] + 1);
      for (let a = 1; a <= LONGEST && a <= i; a++) {
        for (let b = 1; b <= LONGEST && b <= j; b++) {
          if (a + b > 2 && cost[(i - a) * width + j - b] < best && same(i, a, j, b)) best = cost[(i - a) * width + j - b];
        }
      }
      cost[i * width + j] = best;
    }
  }
  // Where the second hearing of the last printed word ends. Of two equally good places the later one,
  // which takes a different last word as a different word and not as a missing one.
  let j = 0;
  for (let end = 1; end <= m; end++) if (cost[n * width + end] <= cost[n * width + j]) j = end;

  // Walk back through the choices: one pairing per step, last first. The same words come before a
  // changed word, and a changed word before a dropped or an added one, so a changed word is one place.
  type Step = { ours: number[]; theirs: number[]; same: boolean };
  const steps: Step[] = [];
  const upTo = (end: number, count: number) => Array.from({ length: count }, (_, k) => end - count + k);
  let i = n;
  walk: while (i > 0) {
    const here = cost[i * width + j];
    for (let size = 2; size <= 2 * LONGEST; size++) {
      for (let a = Math.max(1, size - LONGEST); a <= LONGEST && a < size; a++) {
        const b = size - a;
        if (a > i || b > j || here !== cost[(i - a) * width + j - b] || !same(i, a, j, b)) continue;
        steps.push({ ours: upTo(i, a), theirs: upTo(j, b), same: true });
        i -= a;
        j -= b;
        continue walk;
      }
    }
    if (j > 0 && here === cost[(i - 1) * width + j - 1] + 1) steps.push({ ours: [--i], theirs: [--j], same: false });
    else if (here === cost[(i - 1) * width + j] + 1) steps.push({ ours: [--i], theirs: [], same: false });
    else steps.push({ ours: [], theirs: [--j], same: false });
  }
  steps.reverse();

  // Which heard tokens each printed token was paired with, and each unbroken run of pairings that are
  // not the same words: one place.
  type Place = { ours: number[]; theirs: number[]; /** The printed token it starts at, or comes just before. */ start: number };
  const paired = ours.map((): number[] => []);
  const places: Place[] = [];
  let open: Place | null = null;
  let reached = 0;
  for (const step of steps) {
    for (const ourToken of step.ours) paired[ourToken] = step.theirs;
    if (step.same) open = null;
    else {
      if (!open) places.push((open = { ours: [], theirs: [], start: reached }));
      open.ours.push(...step.ours);
      open.theirs.push(...step.theirs);
    }
    if (step.ours.length > 0) reached = step.ours[step.ours.length - 1] + 1;
  }

  // Each place as the printed words it covers and the heard words set against them. A place inside
  // one written word ("re-refer", "$50 million") covers the whole word, with everything heard for it.
  type Found = { from: number; to: number; heard: number[] };
  const found: Found[] = [];
  let differing = 0;
  for (const place of places) {
    if (sameWords(place.ours.map((ourToken) => ours[ourToken]), place.theirs.map((theirToken) => theirs[theirToken]))) continue;
    differing += Math.max(place.ours.length, place.theirs.length);

    let from: number;
    let to: number;
    if (place.ours.length > 0) {
      from = Math.min(...place.ours.map((ourToken) => ours[ourToken].from));
      to = Math.max(...place.ours.map((ourToken) => ours[ourToken].to));
    } else {
      const next = ours[place.start] as Token | undefined;
      const last = ours[place.start - 1] as Token | undefined;
      // Something added between two parts of one written word is a difference in that word.
      const within = next !== undefined && last !== undefined && last.to > next.from;
      from = within ? last.from : next ? next.from : printed.length;
      to = within ? next.to : from;
    }
    const heardThere = [...place.theirs, ...ours.flatMap((token, ourToken) => (token.from < to && token.to > from ? paired[ourToken] : []))];
    const before = found[found.length - 1] as Found | undefined;
    // Two places that overlap are one place on the page, and so is a word heard right beside a place:
    // "$250 million" against "$250 zebra" is one place, not a number and then an added word.
    const beside = before !== undefined && from === before.to && (to === from || before.to === before.from);
    if (before && (from < before.to || beside)) {
      before.to = Math.max(before.to, to);
      before.heard.push(...heardThere);
    } else {
      found.push({ from, to, heard: heardThere });
    }
  }
  if (differing > n * APART || found.length > MOST_PLACES) return { differences: [], apart: true };

  const differences = found.map(({ from, to, heard: tokens }) => {
    const first = Math.min(...tokens.map((theirToken) => theirs[theirToken].from));
    const end = Math.max(...tokens.map((theirToken) => theirs[theirToken].to));
    return { at: from, words: to - from, heard: tokens.length === 0 ? "" : bare(theirWords.slice(first, end).join(" ")) };
  });
  return { differences, apart: false };
}

/** How far outside a quote's own seconds the middle of a word may fall and still be part of it. Two models rarely put a word's edges at the same millisecond. */
const EDGE_MS = 60;

/**
 * A second model's words for a piece of audio that starts a little before a quote and ends a little
 * after it, without what it heard outside the quote's own seconds. `fromMs` and `toMs` are where the
 * quote's first word starts and its last word ends, counted like the words' own times from the start
 * of that audio. At most two words go at each end, and none when the times cannot be trusted (fewer
 * than half the words fall inside the quote): the comparison ignores words before and after anyway.
 */
export function withinQuote(words: { w: string; s: number; e: number }[], fromMs: number, toMs: number): string {
  const middle = ({ s, e }: { s: number; e: number }) => (s + e) / 2;
  const before = (word: { s: number; e: number }) => middle(word) < fromMs - EDGE_MS;
  const after = (word: { s: number; e: number }) => middle(word) > toMs + EDGE_MS;
  const inside = words.filter((word) => !before(word) && !after(word)).length;
  let first = 0;
  let end = words.length;
  if (inside * 2 >= words.length) {
    while (first < 2 && first < end && before(words[first])) first++;
    while (words.length - end < 2 && end > first && after(words[end - 1])) end--;
  }
  return words
    .slice(first, end)
    .map((word) => word.w.trim())
    .filter(Boolean)
    .join(" ");
}

/** Whether two differences are at the same place in the printed words. */
function samePlace(a: Difference, b: Difference): boolean {
  if (a.words > 0 && b.words > 0) return a.at < b.at + b.words && b.at < a.at + a.words;
  return a.at <= b.at + b.words && b.at <= a.at + a.words;
}

/**
 * A difference has to come back. Given two listens by the same model to the same seconds, keeps the
 * differences of the first that the second found at the same place. The hearings count as far apart
 * only when both listens were. When only one was, the other one's differences stand.
 */
export function cameBack(first: Compared, again: Compared): Compared {
  if (first.apart || again.apart) return first.apart ? again : first;
  return { apart: false, differences: first.differences.filter((one) => again.differences.some((other) => samePlace(one, other))) };
}

/** What a second model's hearing comes to, from one listen or from two. `listens` holds its words each time, with spaces between. */
export function secondHearing(printed: string[], listens: string[]): Compared {
  const [first, again] = listens.map((heard) => compareHearings(printed, heard));
  return again ? cameBack(first, again) : first;
}

/** True when a second hearing found anything: a different word, or a passage too far apart to mark. */
export const differs = (compared: Compared) => compared.apart || compared.differences.length > 0;
