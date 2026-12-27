// What Congress printed, set for a flyer. Nothing here is written by a model, and hardly anything is
// written at all: a headline is the chamber's own short line with the legal wrapping cut off it. Only a
// vote on procedure gets a few words in front, because the line alone would read as if the bill had passed.
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { Paper, Vote } from "../../convex/views";
import { easternToUtc } from "../../convex/rollcall/clock";

/** One roll call, with how one state's members voted. */
export type RollCall = FunctionReturnType<typeof api.uscongress.pole>[number];
export type Ballot = RollCall["ballots"][number];
type Printed = Pick<RollCall, "chamber" | "kind" | "question" | "title" | "about" | "measure" | "amendment">;

/** The longest a headline gets before it is cut. Longer, and the letters are too small to be one. */
const LONGEST = 84;

const WORDS: Record<string, string> = { yea: "Yea", nay: "Nay", "not-voting": "Not voting", present: "Present" };
/** The word on a tab. A vote that is none of the usual four is printed as the chamber printed it. */
export const wordFor = (vote: string) => WORDS[vote] ?? vote;

/** Which of the flyers' own ways of printing a vote this one takes: a nay is reversed out of black. */
export const markFor = (vote: string): Vote => (vote === "yea" ? "aye" : vote === "nay" ? "no" : vote === "not-voting" ? "absent" : "abstain");

export const CHAMBER = {
  house: { name: "House", full: "U.S. House", one: "representative", file: "House Clerk’s file" },
  senate: { name: "Senate", full: "U.S. Senate", one: "senator", file: "Senate’s file" },
};

/** A step on the way to a decision, such as whether to start or end debate. It passes nothing. */
export const isProcedure = ({ kind }: Pick<RollCall, "kind">) => kind === "procedure" || kind === "quorum";

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A legal title without its wrapping: "A bill to extend …, and for other purposes." is "extend …". */
export function bare(title: string): string {
  return title
    .trim()
    .replace(/[.;,\s]+$/, "")
    .replace(/,? and for other purposes$/i, "")
    .replace(/^(?:(?:an?|the) (?:original |executive |joint |concurrent )*(?:bill|act|resolution) )+(?:to (?=\S))?/i, "")
    .replace(/^to (?=[a-z])/i, "")
    // Which section of which law it is done under. The file has it in full.
    .replace(/,? (?:pursuant to|under) (?:section|chapter) [^,]+(?:, United States Code)?,(?= )/i, "")
    .replace(/\bbills? \([^)]+\) (?:the |to )?/i, "")
    .replace(/^(?:directing|setting forth|making|providing|authorizing|disapproving) /i, (word) => word.toLowerCase());
}

/** Cut at the end of a word, never on a small one, and marked so that nobody takes it for the whole. */
export function clipped(text: string, most = LONGEST): string {
  if (text.length <= most) return text;
  const kept = text
    .slice(0, most)
    .replace(/\s+\S*$/, "")
    .replace(/(?:[\s,;:(]+(?:a|an|and|as|at|by|for|from|in|of|on|or|the|to|with|its|certain|such))+$/i, "")
    .replace(/[\s,;:(]+$/, "");
  return `${kept}…`;
}

/** "Brian S. Meyers", out of the line a nomination is printed on. */
const nominee = (line: string) => line.replace(/^.*?(?:confirmation|cloture):\s*/i, "").split(/,? (?:of [A-Z]|to be )/)[0].replace(/,$/, "");

/** Lines that say nothing about what an amendment does. */
const SAYS_NOTHING = /^(?:in the nature of a substitute|to improve the (?:bill|resolution)|of a perfecting nature)\W*$/i;

function amendmentLine({ amendment, measure }: Printed): string {
  const whose = amendment?.by ? `${amendment.by} amendment` : "An amendment";
  return measure ? `${whose} to ${measure}` : whose;
}

/** What a vote was about, in as few of the chamber's own words as will do. */
function about(rollCall: Printed): string {
  const { chamber, title, about: line, measure, amendment } = rollCall;
  if (amendment) return amendment.purpose && !SAYS_NOTHING.test(amendment.purpose) ? bare(amendment.purpose) : amendmentLine(rollCall);
  // The House prints one line. The Senate puts the bill's number on the first and what it is on the second.
  if (chamber === "house") return bare(title) || rollCall.question;
  if (measure?.startsWith("PN")) return line && /en bloc/i.test(title) ? "several nominations at once" : nominee(line ?? title);
  return bare(line ?? "") || title;
}

// What a vote on procedure asks, by the question the chamber printed. The first that fits is used.
const ASKS: [RegExp, (what: string) => string][] = [
  [/^on ordering the previous question/i, (what) => `End debate on ${what}`],
  [/^on motion to (?:re)?commit/i, (what) => `Send back to committee: ${what}`],
  [/^on motion to refer/i, (what) => `Send to a committee: ${what}`],
  [/^on (?:the )?motion to table/i, (what) => `Set aside: ${what}`],
  [/^on (?:the )?motion to discharge/i, (what) => `Take out of committee: ${what}`],
  [/^on motion to adjourn/i, () => "Adjourn"],
  [/^on agreeing to the resolution/i, (what) => `Set the terms of debate: ${what}`],
  [/^on cloture on the motion to proceed/i, (what) => `End debate on taking up: ${what}`],
  [/^on the cloture motion/i, (what) => `End debate: ${what}`],
  [/^on the motion to proceed/i, (what) => `Take up: ${what}`],
];

/** The headline of a roll call's flyer. */
export function headlineOf(rollCall: Printed): string {
  if (rollCall.kind === "quorum") return "A call of the roll";
  if (rollCall.kind === "nomination") {
    // Who, and to be what: the state somebody comes from is in the sentence under it.
    if (/en bloc/i.test(rollCall.title)) return "Several nominations at once";
    const lines = [rollCall.title, rollCall.about ?? rollCall.title].map((line) =>
      line.replace(/^confirmation:\s*/i, "").replace(/, of [^,]+(?=, to be )/i, "").replace(/ for (?:a|the) (?:remainder of the )?term .*$/i, "").replace(/\.$/, ""),
    );
    return clipped(lines[1].length < lines[0].length ? lines[1] : lines[0]);
  }
  const what = about(rollCall);
  if (/objections of the president|overriding the veto/i.test(rollCall.question)) return clipped(`Override the President’s veto: ${what}`);
  if (rollCall.kind !== "procedure") return capital(clipped(what));
  const ask = ASKS.find(([question]) => question.test(rollCall.question));
  // The rules do not know this question, so the chamber's own line stands as it is.
  if (!ask) return capital(clipped(rollCall.title || rollCall.question));
  const terms = what.replace(/^(?:providing for|relating to) (?:further )?(?:the )?consideration of (?:the )?/i, "");
  return capital(clipped(ask[1](terms)));
}

const ENDINGS = /(not agreed to|agreed to|rejected|confirmed|passed|failed|veto overridden|veto sustained|not well taken|well taken|not sustained|sustained)$/i;

/** The word to stamp: how the printed result ends. "Cloture Motion Agreed to" is stamped AGREED TO. */
export const stampOf = (result: string) => (ENDINGS.exec(result.trim())?.[1] ?? result).toUpperCase();

/** Copy paper by chamber, so that a long pole can be scanned. The top line of each flyer says it in words. */
export function paperOf(rollCall: Pick<RollCall, "chamber" | "kind" | "number">): Paper {
  if (isProcedure(rollCall)) return "white";
  const [one, other]: Paper[] = rollCall.chamber === "house" ? ["canary", "green"] : ["pink", "blue"];
  // By twos, because the Senate often takes a step and a decision by turns.
  return Math.floor(rollCall.number / 2) % 2 ? one : other;
}

/** The page about a bill that Congress keeps for readers, from the key it is stored under: "119-hr-6504". */
export function billPage(billKey: string | null): string | null {
  const [, congress, type, number] = /^(\d+)-([a-z]+)-(\d+)$/.exec(billKey ?? "") ?? [];
  const kind = {
    hr: "house-bill", s: "senate-bill", hres: "house-resolution", sres: "senate-resolution",
    hjres: "house-joint-resolution", sjres: "senate-joint-resolution", hconres: "house-concurrent-resolution", sconres: "senate-concurrent-resolution",
  }[type];
  return kind ? `https://www.congress.gov/bill/${congress}th-congress/${kind}/${number}` : null;
}

/** The start of a bill's official summary, as many whole sentences as fit. Its first line is only the title. */
export function summaryOf(summary: string, most = 420): string {
  const lines = summary.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const text = (lines.length > 1 && !/[.:]$/.test(lines[0]) ? lines.slice(1) : lines).join(" ");
  if (text.length <= most) return text;
  const whole = /^.*[.](?=\s)/s.exec(text.slice(0, most))?.[0];
  return whole && whole.length > most / 4 ? whole : clipped(text, most);
}

const PARTIES: Record<string, string> = { D: "Democrat", R: "Republican", I: "Independent", ID: "Independent" };

/** "Democrat, Colorado’s 6th district", or as much of that as the record has. */
export function seatOf({ party, chamber, district }: Pick<Ballot, "party" | "chamber" | "district">, place: string): string {
  const seat = chamber === "senate" ? `senator from ${place}` : district ? `${place}’s ${ordinal(district)} district` : `representative from ${place}`;
  return [PARTIES[party] ?? party, seat].filter(Boolean).join(", ");
}

function ordinal(n: number): string {
  const last = n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${last}`;
}

/** Whether a day is written the way the record writes it, and is a real one. */
export const isDay = (day: string | undefined): day is string => /^\d{4}-\d\d-\d\d$/.test(day ?? "") && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day as string);

/** The moment a day ends in Washington, for asking what came before it. */
export function endOf(day: string): number {
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000);
  return easternToUtc({ year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() }, 0, 0);
}

/** The roll calls of each day, in the order they come. */
export function byDay<T extends Pick<RollCall, "date">>(rollCalls: T[]): { date: string; of: T[] }[] {
  const days: { date: string; of: T[] }[] = [];
  for (const rollCall of rollCalls) {
    const last = days[days.length - 1];
    if (last?.date === rollCall.date) last.of.push(rollCall);
    else days.push({ date: rollCall.date, of: [rollCall] });
  }
  return days;
}

const byName = (a: Ballot, b: Ballot) => a.lastName.localeCompare(b.lastName) || a.name.localeCompare(b.name);
/** A state's tabs on one flyer, by last name, which is how a reader looks for one. */
export const inOrder = (ballots: Ballot[]) => [...ballots].sort(byName);

/** Everyone with a vote on any of these, the senators first, and then by last name. */
export function peopleOn(rollCalls: Pick<RollCall, "ballots">[]): Ballot[] {
  const people = new Map<string, Ballot>();
  for (const { ballots } of rollCalls) for (const ballot of ballots) if (!people.has(ballot.who)) people.set(ballot.who, ballot);
  return [...people.values()].sort((a, b) => Number(b.chamber === "senate") - Number(a.chamber === "senate") || byName(a, b));
}

const ORDER = ["yea", "nay", "present", "not-voting"];
const rank = (vote: string) => (ORDER.includes(vote) ? ORDER.indexOf(vote) : ORDER.length);

/** One roll call's ballots sorted by how they voted, each pile by last name. */
export function pilesOf(ballots: Ballot[]): { vote: string; of: Ballot[] }[] {
  const piles = new Map<string, Ballot[]>();
  for (const ballot of inOrder(ballots)) piles.set(ballot.vote, [...(piles.get(ballot.vote) ?? []), ballot]);
  return [...piles].map(([vote, of]) => ({ vote, of })).sort((a, b) => rank(a.vote) - rank(b.vote));
}

/** A day's roll calls in the order they hang: what was decided, then the steps. On top, the ones with a tab. */
export function asHung<T extends Pick<RollCall, "kind" | "ballots">>(rollCalls: T[]): T[] {
  const low = (rollCall: T) => Number(isProcedure(rollCall)) * 2 + Number(!rollCall.ballots.length);
  return [...rollCalls].sort((a, b) => low(a) - low(b));
}

/** How often one member cast each vote on these. */
export function tallyOf(rollCalls: Pick<RollCall, "ballots">[], who: string): [vote: string, times: number][] {
  const cast = rollCalls.flatMap(({ ballots }) => ballots.filter((ballot) => ballot.who === who));
  return pilesOf(cast).map(({ vote, of }) => [vote, of.length]);
}

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
/** "The House voted 3 times and the Senate once." */
export function howOften(rollCalls: Pick<RollCall, "chamber">[]): string {
  const house = rollCalls.filter(({ chamber }) => chamber === "house").length;
  const senate = rollCalls.length - house;
  if (!senate) return `The House voted ${times(house)}.`;
  if (!house) return `The Senate voted ${times(senate)}.`;
  return `The House voted ${times(house)} and the Senate ${times(senate)}.`;
}

/** The tab a newcomer is pointed at: somebody who voted, and voted the way fewer of these members did. */
export function nextToTake(ballots: Ballot[], isTorn: (ballot: Ballot) => boolean, lastRow: number): Ballot | null {
  // Of so many tabs that they take several rows, only the last has bare wood under it for the words.
  const within = ballots.slice(-lastRow);
  const voted = within.filter((ballot) => (ballot.vote === "yea" || ballot.vote === "nay") && !isTorn(ballot));
  const same = (ballot: Ballot) => ballots.filter(({ vote }) => vote === ballot.vote).length;
  const middle = (within.length - 1) / 2;
  const off = (ballot: Ballot) => Math.abs(within.indexOf(ballot) - middle);
  return [...voted].sort((a, b) => same(a) - same(b) || off(a) - off(b))[0] ?? within.find((ballot) => !isTorn(ballot)) ?? null;
}

/** How a roll call came out, in one line of a list: "House: failed, 182 to 150". */
export const cameOut = ({ chamber, result, yeas, nays }: RollCall) =>
  `${CHAMBER[chamber].name}: ${stampOf(result).toLowerCase()}${yeas + nays ? `, ${yeas}\u00a0to\u00a0${nays}` : ""}`;

