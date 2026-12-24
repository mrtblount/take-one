// The checks. Plain functions: no database, no network, no model. Each one takes what a flyer claims
// and what the recording says, and answers yes or no. A model may propose a headline or pick out a
// quote, but a flyer reaches the pole only if every check here says yes (the guards in flyers.ts call
// them), and a tab that fails is printed blank instead of guessed.

export type TimedWord = { w: string; s: number; e: number };
export type Vote = "aye" | "no" | "absent" | "abstain" | "excused" | "recused";
export type Verdict = { ok: boolean; why: string | null };

const yes: Verdict = { ok: true, why: null };
const no = (why: string): Verdict => ({ ok: false, why });

/** A word reduced to its letters and digits, so "Aye." and "aye" compare equal. */
export function plain(word: string): string {
  return word
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * The words are there. Finds `quote` word for word in the transcript, looking only between two
 * moments (the member's own turn). Returns the stretch it matched, or null when the recording does
 * not contain those words in that order.
 */
export function findQuote(
  words: TimedWord[],
  quote: string,
  fromMs: number,
  toMs: number,
): { startMs: number; endMs: number; words: TimedWord[] } | null {
  const wanted = quote.split(/\s+/).map(plain).filter(Boolean);
  if (wanted.length === 0) return null;
  // Words that are only punctuation carry no sound, so they are skipped on both sides.
  const heard = words.filter((word) => word.s >= fromMs && word.e <= toMs && plain(word.w) !== "");
  for (let start = 0; start + wanted.length <= heard.length; start++) {
    let matched = 0;
    while (matched < wanted.length && plain(heard[start + matched].w) === wanted[matched]) matched++;
    if (matched === wanted.length) {
      const stretch = heard.slice(start, start + wanted.length);
      return { startMs: stretch[0].s, endMs: stretch[stretch.length - 1].e, words: stretch };
    }
  }
  return null;
}

/** A quote has to be long enough to mean something and short enough to listen to. */
export function quoteIsPlayable(startMs: number, endMs: number, wordCount: number): Verdict {
  const seconds = (endMs - startMs) / 1000;
  if (wordCount < 6) return no("The quote is under six words.");
  if (seconds < 2) return no("The quote is under two seconds.");
  if (seconds > 30) return no("The quote runs over thirty seconds.");
  return yes;
}

/**
 * The count adds up. Every seat has a tab, and the ayes heard agree with the number the clerk
 * announced out loud. A blank tab is an answer nobody could hear, so the announced count may be
 * higher than the ayes heard by at most the number of blanks, and never lower.
 */
export function countAddsUp(votes: (Vote | null)[], seats: number, announcedAyes: number | null): Verdict {
  if (votes.length !== seats) return no(`There are ${votes.length} tabs for ${seats} seats.`);
  const ayes = votes.filter((vote) => vote === "aye").length;
  const blanks = votes.filter((vote) => vote === null).length;
  if (announcedAyes === null) return yes;
  if (ayes > announcedAyes) return no(`${ayes} ayes were heard and the clerk announced ${announcedAyes}.`);
  if (ayes + blanks < announcedAyes) {
    return no(`${ayes} ayes were heard, ${blanks} answers were unclear, and the clerk announced ${announcedAyes}.`);
  }
  return yes;
}

/** Every number written in digits, with separators removed: "$52,000" gives "52000", "26-1762" gives "26" and "1762". */
export function numbersIn(text: string): string[] {
  const found = text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return found.map((number) => number.replace(/,/g, "").replace(/\.$/, ""));
}

/**
 * The headline invents nothing. Every number in the text a model wrote appears in something a
 * person wrote or said: the agenda, the item's own page, or the transcript of the debate.
 */
export function numbersAreSourced(text: string, sources: string[]): Verdict {
  const known = new Set(sources.flatMap(numbersIn));
  const invented = numbersIn(text).filter((number) => !known.has(number));
  if (invented.length === 0) return yes;
  return no(`The number ${invented[0]} is not in the agenda or the recording.`);
}

/** The headline describes; it does not report the vote. Votes come from the roll call, never from a model. */
export function saysNothingAboutVotes(text: string): Verdict {
  const hit = text.match(/\b(ayes?|nays?|voted|votes? (for|against)|unanimous(ly)?|\d+\s*(to|-|–)\s*\d+)\b/i);
  return hit ? no(`The text talks about the vote (“${hit[0]}”).`) : yes;
}

/**
 * The clerk agrees. Where a clerk publishes how each member voted, compare. null means there is
 * nothing to compare with; false means the recording and the record differ, and both are shown.
 */
export function clerkAgrees(vote: Vote | null, clerkVote: Vote | null): boolean | null {
  if (vote === null || clerkVote === null) return null;
  const same = (a: Vote, b: Vote) => a === b || (isAway(a) && isAway(b)) || (isSittingOut(a) && isSittingOut(b));
  return same(vote, clerkVote);
}
const isAway = (vote: Vote) => vote === "absent" || vote === "excused";
const isSittingOut = (vote: Vote) => vote === "abstain" || vote === "recused";

/** What the tally comes to. */
export function tally(votes: (Vote | null)[]) {
  const count = (wanted: (vote: Vote | null) => boolean) => votes.filter(wanted).length;
  return {
    ayes: count((vote) => vote === "aye"),
    noes: count((vote) => vote === "no"),
    absent: count((vote) => vote !== null && isAway(vote)),
    abstain: count((vote) => vote !== null && isSittingOut(vote)),
    blank: count((vote) => vote === null),
  };
}

/** What a clerk's record calls an item that a passing motion did not adopt. */
const NOT_ADOPTED = /\b(no action taken|not adopted|continued|withdrawn|tabled|postponed|referred)\b/i;

/**
 * The clerk agrees about what was decided. A motion can pass and still not adopt every item before
 * it ("Not Adopted", "No Action Taken"), and a recording alone does not always show which. Returns
 * what the clerk's record says differently, one sentence a row; empty when it agrees.
 */
export function clerkSaysOtherwise(passed: boolean, rows: { fileNumber: string | null; action: string; passed: boolean | null }[]): string[] {
  const said: string[] = [];
  for (const row of rows) {
    const file = row.fileNumber ? `File ${row.fileNumber}` : "this item";
    if (row.passed !== null && row.passed !== passed) said.push(`The clerk's record says the vote on ${file} ${row.passed ? "passed" : "failed"}.`);
    else if (passed && NOT_ADOPTED.test(row.action)) said.push(`The clerk's record says “${row.action}” for ${file}.`);
  }
  return said;
}
