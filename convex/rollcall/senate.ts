// One roll call of the Senate, read from the Senate's own file, and the list of a session's votes.
import { measureOf } from "./bill";
import { congressOf, easternToUtc, isoDay, monthOf, sessionOf, yearOf } from "./clock";
import { addsUp, voteOf } from "./count";
import { kindOf, passedOf, senateNeeds } from "./kinds";
import { cut, type Cast, type Read } from "./types";
import { field, kid, kids, root } from "./xml";

const LIS = "https://www.senate.gov/legislative/LIS";

/** The Senate's list of every roll call in a year's session. */
export const senateListUrl = (year: number) => `${LIS}/roll_call_lists/vote_menu_${congressOf(year)}_${sessionOf(year)}.xml`;

/** Where the Senate keeps one roll call: five digits. */
export function senateUrl(year: number, number: number): string {
  const session = `${congressOf(year)}_${sessionOf(year)}`;
  return `${LIS}/roll_call_votes/vote${session.replace("_", "")}/vote_${session}_${String(number).padStart(5, "0")}.xml`;
}

/** The highest roll call number on the Senate's list. null when the file is not that list. */
export function newestListed(xml: string): number | null {
  const top = root(xml);
  if (!top || top.name !== "vote_summary") return null;
  const votes = kid(xml, top, "votes");
  if (!votes) return 0;
  return Math.max(0, ...[...kids(xml, votes)].map((vote) => Number(field(xml, vote, "vote_number")) || 0));
}

const ABOUT_MOST = 500;

/** Reads a Senate roll call. null when the file is not one. Throws when a real roll call is missing a part. */
export function readSenate(xml: string, sourceUrl: string): Read | null {
  const top = root(xml);
  if (!top || top.name !== "roll_call_vote") return null;
  const congress = Number(field(xml, top, "congress"));
  const session = Number(field(xml, top, "session"));
  const number = Number(field(xml, top, "vote_number"));
  // "December 20, 2026,  03:17 AM"
  const when = /^([A-Za-z]+) (\d{1,2}), (\d{4}),\s*(\d{1,2}):(\d{2}) (AM|PM)$/.exec(field(xml, top, "vote_date"));
  const members = kid(xml, top, "members");
  if (!congress || !session || !number || !when || !monthOf(when[1]) || !members) throw new Error("A Senate roll call has no number, date, time or votes.");
  const date = { year: Number(when[3]), month: monthOf(when[1]), day: Number(when[2]) };
  const hour = (Number(when[4]) % 12) + (when[6] === "PM" ? 12 : 0);
  const year = yearOf(congress, session);

  const question = field(xml, top, "question");
  const title = field(xml, top, "vote_title");
  const result = field(xml, top, "vote_result");
  const kind = kindOf("senate", question, title);
  const about = field(xml, top, "vote_document_text");

  // The bill a vote is about is named in one of two places: on its own, or as what an amendment would change.
  const document = kid(xml, top, "document");
  const amendment = kid(xml, top, "amendment");
  const amendmentNumber = amendment ? field(xml, amendment, "amendment_number") : "";
  const printed = (document && field(xml, document, "document_name")) || (amendment && field(xml, amendment, "amendment_to_document_number")) || "";
  const named = measureOf(printed, (document && Number(field(xml, document, "document_congress"))) || congress);
  const purpose = amendment ? field(xml, amendment, "amendment_purpose") : "";

  const cast: Cast[] = [...kids(xml, members)].flatMap((member) => {
    if (member.name !== "member") return [];
    const lastName = field(xml, member, "last_name");
    return [{ id: field(xml, member, "lis_member_id"), name: `${field(xml, member, "first_name")} ${lastName}`.trim(), lastName, party: field(xml, member, "party"), state: field(xml, member, "state"), vote: voteOf(field(xml, member, "vote_cast")) }];
  });
  if (cast.length === 0 || cast.some((line) => !line.id || !line.vote)) throw new Error("A Senate roll call has a vote with no member or no answer.");

  const counts = kid(xml, top, "count");
  const count = (name: string) => (counts ? Number(field(xml, counts, name)) || 0 : 0);
  const totals = { yeas: count("yeas"), nays: count("nays"), present: count("present"), notVoting: count("absent") };
  const tie = kid(xml, top, "tie_breaker");
  const brokenBy = tie ? field(xml, tie, "by_whom") : "";

  return {
    rollCall: {
      key: `senate-${year}-${number}`,
      chamber: "senate",
      congress,
      session,
      year,
      number,
      date: isoDay(date),
      at: easternToUtc(date, hour, Number(when[5])),
      question,
      kind,
      needs: senateNeeds(field(xml, top, "majority_requirement")),
      result,
      passed: passedOf(result, kind),
      measure: named?.measure ?? (printed || null),
      billKey: named?.billKey ?? null,
      title,
      about: about ? cut(about, ABOUT_MOST) : null,
      amendment: amendmentNumber
        ? { number: amendmentNumber, by: offeredBy(title), purpose: purpose && !/^no statement of purpose/i.test(purpose) ? cut(purpose, ABOUT_MOST) : null }
        : null,
      ...totals,
      // When the Senate ties, the Vice President may vote. That vote is printed apart from the count.
      tieBreaker: tie && brokenBy ? { by: brokenBy, vote: field(xml, tie, "tie_breaker_vote") } : null,
      addsUp: addsUp(cast.map((line) => line.vote), totals),
      sourceUrl,
    },
    cast,
  };
}

/** Whose amendment it is, from "Motion to Table Lee Amdt. No. 4236". null when no name comes just before "Amdt. No.". */
export function offeredBy(title: string): string | null {
  const before = /^(.*?),? ?Amdt\. No\./.exec(title.trim())?.[1] ?? "";
  // The name is what follows the last lead-in: "Re:", "Table", "Cloture on", or a colon.
  const name = before.replace(/^.*(?:Re:|Table|Cloture on|:)\s*/, "").trim();
  return /^[A-Z][\p{L}'’.-]+(?: [A-Z][\p{L}'’.-]+)*(?: \([A-Z]{2}\))?$/u.test(name) ? name : null;
}
