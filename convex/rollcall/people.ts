// The sitting members of Congress, read from the public-domain list kept by volunteers at
// github.com/unitedstates/congress-legislators. Its ids match both chambers' vote files: `bioguide`
// is the id the House prints, and `lis` is the id the Senate prints.
import type { Chamber } from "./clock";
import type { Cast } from "./types";

export type Person = {
  who: string;
  senateId: string | null;
  chamber: Chamber;
  name: string;
  lastName: string;
  party: string;
  state: string;
  district: number | null;
  phone: string | null;
  office: string | null;
  site: string | null;
  termEnds: string | null;
  seated: boolean;
};

type Listed = {
  id?: { bioguide?: string; lis?: string };
  name?: { first?: string; last?: string; official_full?: string };
  terms?: { type?: string; state?: string; district?: number; party?: string; phone?: string; address?: string; office?: string; url?: string; end?: string }[];
};

const stringOr = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

/** Every sitting member on the list, as a row. An entry with no id or no term is left out. */
export function readPeople(list: unknown): Person[] {
  if (!Array.isArray(list)) throw new Error("The list of members is not a list.");
  return (list as Listed[]).flatMap((listed) => {
    const who = stringOr(listed.id?.bioguide);
    // A member's latest term says where they sit now.
    const term = listed.terms?.[listed.terms.length - 1];
    const state = stringOr(term?.state);
    const lastName = stringOr(listed.name?.last);
    if (!who || !term || !state || !lastName || (term.type !== "sen" && term.type !== "rep")) return [];
    const chamber: Chamber = term.type === "sen" ? "senate" : "house";
    return [
      {
        who,
        senateId: stringOr(listed.id?.lis),
        chamber,
        name: stringOr(listed.name?.official_full) ?? `${listed.name?.first ?? ""} ${lastName}`.trim(),
        lastName,
        party: partyLetter(term.party ?? ""),
        state,
        district: chamber === "house" && typeof term.district === "number" ? term.district : null,
        phone: stringOr(term.phone),
        // The full address when the list has one, else the room.
        office: stringOr(term.address) ?? stringOr(term.office),
        site: stringOr(term.url),
        termEnds: stringOr(term.end),
        seated: true,
      },
    ];
  });
}

/** The letter both chambers print for a party: "Democrat" is D, "Republican" is R, "Independent" is I. */
export const partyLetter = (party: string) => party.trim().charAt(0).toUpperCase();

/** A row for somebody who voted and is not on the list of sitting members, made from the vote file's own line. */
export function personFromVote(chamber: Chamber, line: Cast): Person {
  return {
    who: line.id,
    senateId: chamber === "senate" ? line.id : null,
    chamber,
    name: line.name,
    lastName: line.lastName,
    party: line.party,
    state: line.state,
    district: null,
    phone: null,
    office: null,
    site: null,
    termEnds: null,
    seated: false,
  };
}

/** What a ballot needs from a member already in the database. */
export type Known = { who: string; senateId: string | null; state: string };

/**
 * Turns the lines of a vote file into ballots, given the members the database already knows.
 * A senator's line carries the Senate's id; the ballot carries the House-style id when the list of
 * members has one for them. The state is the member's own on that list, because a vote file can
 * print a placeholder (the House prints "XX" for the delegates and Puerto Rico's Resident
 * Commissioner). Anybody the database does not know comes back as a stranger, to be given a row
 * made from the vote file.
 */
export function rosterOf(known: Known[]) {
  const byWho = new Map(known.map((person) => [person.who, person]));
  const bySenateId = new Map(known.flatMap((person) => (person.senateId ? [[person.senateId, person] as const] : [])));
  return {
    place(chamber: Chamber, cast: Cast[]): { ballots: { who: string; state: string; vote: string }[]; strangers: Person[] } {
      const strangers: Person[] = [];
      const ballots = cast.map((line) => {
        let person = (chamber === "senate" ? bySenateId.get(line.id) : undefined) ?? byWho.get(line.id);
        if (!person) {
          const made = personFromVote(chamber, line);
          strangers.push(made);
          // Known from here on, so the next roll call of this run does not send them again.
          byWho.set(made.who, made);
          if (made.senateId) bySenateId.set(made.senateId, made);
          person = made;
        }
        return { who: person.who, state: person.state, vote: line.vote };
      });
      return { ballots, strangers };
    },
  };
}
