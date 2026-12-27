// The check every roll call gets: count the members' votes in the file and compare them with the
// totals the same file prints. Nothing outside the file is used.

export type Totals = { yeas: number; nays: number; present: number; notVoting: number };

// The words each chamber prints, and the word stored for them. Anything else is kept as printed.
const WORDS: Record<string, "yea" | "nay" | "present" | "not-voting"> = {
  yea: "yea",
  aye: "yea",
  nay: "nay",
  no: "nay",
  present: "present",
  "not voting": "not-voting",
};

/** A vote as it is stored: "yea", "nay", "present", "not-voting", or the printed word when it is none of those. */
export const voteOf = (printed: string): string => WORDS[printed.trim().toLowerCase()] ?? printed.trim();

/**
 * How the members' votes add up. Two printed forms are counted where the Senate itself counts them:
 * in an impeachment trial "Guilty" is a yea and "Not Guilty" a nay, and a senator who is "Present,
 * Giving Live Pair" is present. Any other word is counted under `other`.
 */
export function tally(votes: string[]): Totals & { other: number } {
  const sum = { yeas: 0, nays: 0, present: 0, notVoting: 0, other: 0 };
  for (const vote of votes) {
    if (vote === "yea" || vote === "Guilty") sum.yeas++;
    else if (vote === "nay" || vote === "Not Guilty") sum.nays++;
    else if (vote === "present" || /^present,/i.test(vote)) sum.present++;
    else if (vote === "not-voting") sum.notVoting++;
    else sum.other++;
  }
  return sum;
}

/** True when the members' votes in a file come to exactly the totals the file prints. */
export function addsUp(votes: string[], printed: Totals): boolean {
  const counted = tally(votes);
  return (
    counted.other === 0 &&
    counted.yeas === printed.yeas &&
    counted.nays === printed.nays &&
    counted.present === printed.present &&
    counted.notVoting === printed.notVoting
  );
}

/** The same check for a vote by name, such as electing the Speaker: each name's votes against the file's total for that name. */
export function namesAddUp(votes: string[], printed: { name: string; votes: number }[]): boolean {
  const counted = new Map<string, number>();
  for (const vote of votes) counted.set(vote, (counted.get(vote) ?? 0) + 1);
  const listed = new Map(printed.map((line) => [voteOf(line.name), line.votes]));
  return printed.length > 0 && [...counted].every(([name, n]) => listed.get(name) === n) && [...listed].every(([name, n]) => (counted.get(name) ?? 0) === n);
}
