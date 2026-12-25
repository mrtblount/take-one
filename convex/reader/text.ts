// Helpers for working with transcript words: plain spellings, sentence boundaries, numbers, clock times.

import type { Span, Word } from "./types";

/** Lower-case letters and digits only, accents removed: "Mejía," -> "mejia", "Romero-Campbell?" -> "romerocampbell". */
export function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Abbreviations whose full stop does not end a sentence. */
const ABBREVIATIONS = new Set(["mr", "mrs", "ms", "dr", "jr", "sr", "st", "vs"]);

function endsSentence(raw: string): boolean {
  // A bracketed note stands alone: "(unclear)", "[inaudible]".
  if (/^[([].*[)\]]$/.test(raw)) return true;
  if (!/[.?!]["'”’)\]]*$/.test(raw)) return false;
  return !ABBREVIATIONS.has(plain(raw));
}

/** A transcript prepared for reading: one entry per word in every array. */
export type Tokens = {
  words: Word[];
  /** `plain()` of each word. */
  plain: string[];
  /** True when a sentence ends after this word. */
  end: boolean[];
  /** True when the word is followed by a comma, semicolon or colon. */
  comma: boolean[];
  /** True when the word breaks off with a dash ("Watson—"). */
  dash: boolean[];
  /** True when the word starts with a capital letter. */
  cap: boolean[];
  /** Position of the first word of the sentence each word is in. */
  sentStart: Int32Array;
};

const tokenCache = new WeakMap<Word[], Tokens>();

/** Prepare a transcript once; later calls with the same array reuse the result. */
export function tokenize(words: Word[]): Tokens {
  const cached = tokenCache.get(words);
  if (cached && cached.plain.length === words.length) return cached;
  const count = words.length;
  const plainWords = new Array<string>(count);
  const end = new Array<boolean>(count);
  const comma = new Array<boolean>(count);
  const dash = new Array<boolean>(count);
  const cap = new Array<boolean>(count);
  const sentStart = new Int32Array(count);
  let start = 0;
  for (let i = 0; i < count; i++) {
    const raw = words[i].w;
    plainWords[i] = plain(raw);
    end[i] = endsSentence(raw);
    comma[i] = /[,;:]["'”’)\]]*$/.test(raw);
    dash[i] = /[—–]["'”’)\]]*$/.test(raw) || /--$/.test(raw);
    cap[i] = /^["'“‘([]*[A-Z]/.test(raw);
    sentStart[i] = start;
    if (end[i]) start = i + 1;
  }
  const tokens: Tokens = { words, plain: plainWords, end, comma, dash, cap, sentStart };
  tokenCache.set(words, tokens);
  return tokens;
}

/** Position just past the last word of the sentence that contains `at`. */
export function sentenceEnd(tok: Tokens, at: number): number {
  let i = at;
  while (i < tok.words.length && !tok.end[i]) i++;
  return Math.min(i + 1, tok.words.length);
}

/** True when a sentence starts at this position. */
export function startsSentence(tok: Tokens, at: number): boolean {
  return at === 0 || tok.end[at - 1];
}

/** The stretch of words from `from` up to, not including, `to`. */
export function spanOf(words: Word[], from: number, to: number): Span {
  if (words.length === 0) return { from: 0, to: 0, startMs: 0, endMs: 0 };
  const first = Math.max(0, Math.min(from, words.length - 1));
  const last = Math.max(first, Math.min(to, words.length) - 1);
  if (to <= from) return { from, to: from, startMs: words[first].s, endMs: words[first].s };
  return { from, to, startMs: words[first].s, endMs: words[last].e };
}

/** The words of a stretch as text. */
export function textOf(words: Word[], from: number, to: number): string {
  const parts: string[] = [];
  for (let i = Math.max(0, from); i < Math.min(to, words.length); i++) parts.push(words[i].w);
  return parts.join(" ");
}

/** A word with the punctuation around it removed, capitals kept: "Flynn?" -> "Flynn". */
export function bare(raw: string): string {
  return raw.replace(/^[^A-Za-z0-9À-ÿ]+/, "").replace(/[^A-Za-z0-9À-ÿ]+$/, "");
}

/** Time in a recording as h:mm:ss. */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  return `${h}:${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
};

/** A small whole number written as digits or as a word ("8", "eight"); null for anything else. */
export function smallNumber(plainWord: string): number | null {
  if (/^\d{1,3}$/.test(plainWord)) return Number(plainWord);
  const value = NUMBER_WORDS[plainWord];
  return value === undefined ? null : value;
}

/** The digits of a word: "26-1762." -> "261762". */
export function digitsOf(raw: string): string {
  return raw.replace(/\D/g, "");
}

/** True for a word that is a number as the transcript writes them: "1762", "26-1762.", "6.5", "2515/40". */
export function isNumeric(raw: string): boolean {
  return /^[#(]?\d[\d.,/\-–]*[.,;:?!)]*$/.test(raw);
}

/**
 * A cheap check that a transcript is still the one a cached reading was made from: its length, its
 * first and last words, and how many words are flagged unsure. Callers should still pass a new array
 * when the words change.
 */
export function fingerprint(words: Word[]): string {
  let unsure = 0;
  for (const word of words) if (word.unsure) unsure++;
  const first = words.length > 0 ? words[0].w : "";
  const last = words.length > 0 ? words[words.length - 1].w : "";
  return `${words.length}:${unsure}:${first}:${last}`;
}
