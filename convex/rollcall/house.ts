// One roll call of the House, read from the Clerk's own file (https://clerk.house.gov/evs/<year>/roll<number>.xml).
import { measureOf } from "./bill";
import { easternToUtc, isoDay, monthOf, yearOf } from "./clock";
import { addsUp, namesAddUp, voteOf } from "./count";
import { houseNeeds, kindOf, passedOf } from "./kinds";
import type { Cast, Read } from "./types";
import { attr, field, kid, kids, root, text, type El } from "./xml";

/** Where the Clerk keeps a roll call: three digits, four past 999. */
export const houseUrl = (year: number, number: number) => `https://clerk.house.gov/evs/${year}/roll${String(number).padStart(3, "0")}.xml`;

/**
 * Reads a House roll call. null when the file is not a roll call: the Clerk answers a number that
 * does not exist yet with a short note, not with an error. Throws when a real roll call is missing a part.
 */
export function readHouse(xml: string, sourceUrl: string): Read | null {
  const top = root(xml);
  if (!top || top.name !== "rollcall-vote") return null;
  const meta = kid(xml, top, "vote-metadata");
  const data = kid(xml, top, "vote-data");
  if (!meta || !data) throw new Error("A House roll call has no heading or no votes.");

  const congress = Number(field(xml, meta, "congress"));
  const session = parseInt(field(xml, meta, "session"), 10);
  const number = Number(field(xml, meta, "rollcall-num"));
  const day = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(field(xml, meta, "action-date"));
  // The time is printed twice. The attribute is the one on a 24-hour clock, in Eastern time.
  const clock = kid(xml, meta, "action-time");
  const time = clock ? /^(\d{1,2}):(\d{2})$/.exec(attr(clock, "time-etz")) : null;
  if (!congress || !session || !number || !day || !monthOf(day[2]) || !time) throw new Error("A House roll call has no number, date or time.");
  const date = { year: Number(day[3]), month: monthOf(day[2]), day: Number(day[1]) };
  const year = yearOf(congress, session);

  const question = field(xml, meta, "vote-question");
  const result = field(xml, meta, "vote-result");
  const offered = field(xml, meta, "amendment-author");
  // A vote on an amendment has no description of its own: the line that names the amendment is the description.
  const title = field(xml, meta, "vote-desc") || offered;
  const voteType = field(xml, meta, "vote-type");
  // The Clerk marks a call of the roll by its type as well as its question. Either is enough.
  const kind = /^quorum$/i.test(voteType) ? "quorum" : kindOf("house", question, title);
  const named = measureOf(field(xml, meta, "legis-num"), congress);
  const amendmentNumber = field(xml, meta, "amendment-num");

  const cast: Cast[] = [...kids(xml, data)].flatMap((line) => {
    const member = kid(xml, line, "legislator");
    if (line.name !== "recorded-vote" || !member) return [];
    const name = text(xml, member);
    return [{ id: attr(member, "name-id"), name, lastName: lastNameOf(name), party: attr(member, "party"), state: attr(member, "state"), vote: voteOf(field(xml, line, "vote")) }];
  });
  if (cast.length === 0 || cast.some((line) => !line.id || !line.vote)) throw new Error("A House roll call has a vote with no member or no answer.");

  const votes = cast.map((line) => line.vote);
  const totals = kid(xml, meta, "vote-totals");
  const printed = totals ? kid(xml, totals, "totals-by-vote") : null;
  const count = (el: El | null, name: string) => (el ? Number(field(xml, el, name)) || 0 : 0);
  // Electing the Speaker is a vote by name. The file totals each name, and "Present" and "Not Voting" among them.
  const byName = totals ? [...kids(xml, totals)].filter((el) => el.name === "totals-by-candidate").map((el) => ({ name: field(xml, el, "candidate"), votes: count(el, "candidate-total") })) : [];
  const forName = (name: string) => byName.find((line) => line.name === name)?.votes ?? 0;
  const yeas = count(printed, "yea-total");
  const nays = count(printed, "nay-total");
  const present = printed ? count(printed, "present-total") : forName("Present");
  const notVoting = printed ? count(printed, "not-voting-total") : forName("Not Voting");

  return {
    rollCall: {
      key: `house-${year}-${number}`,
      chamber: "house",
      congress,
      session,
      year,
      number,
      date: isoDay(date),
      at: easternToUtc(date, Number(time[1]), Number(time[2])),
      question,
      kind,
      needs: houseNeeds(voteType, kind),
      result,
      passed: passedOf(result, kind),
      measure: named?.measure ?? null,
      billKey: named?.billKey ?? null,
      title,
      about: null,
      amendment: amendmentNumber ? { number: amendmentNumber, by: offeredBy(offered), purpose: null } : null,
      yeas,
      nays,
      present,
      notVoting,
      tieBreaker: null,
      addsUp: printed ? addsUp(votes, { yeas, nays, present, notVoting }) : namesAddUp(votes, byName),
      sourceUrl,
    },
    cast,
  };
}

/** The House prints "Smith (NJ)" and "Scott, David" to tell members apart. This is the family name alone. */
export const lastNameOf = (printed: string) => printed.replace(/\s*\([A-Z]{2}\)$/, "").replace(/,.*$/, "").trim();

/** Who offered an amendment, from "Roy of Texas Part B Amendment No. 1". null when the line is written another way. */
export function offeredBy(line: string): string | null {
  const match = /^(.+? of [A-Z].*?)(?: Part [A-Z0-9]+)? Amendment(?: No\. \d+)?$/.exec(line.trim());
  return match ? match[1] : null;
}
