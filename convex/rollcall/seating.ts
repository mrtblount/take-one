// Who is sitting in Congress, decided by rule from three lists. Each chamber's own list of its members
// decides who sits in it and gives their name, party, district, office and phone. The list volunteers
// keep fills in what those do not carry: a member's website, the day their term ends, and above all
// the Senate's own id for each senator, which is the only thing that ties a senator's votes to them.
//
// When the lists disagree:
// - On a chamber's list and not on the volunteers': sitting. The chamber knows its own members.
// - On the volunteers' list and not on the chamber's: sitting only when their term began on or after
//   the day the chamber's list was printed, so that list cannot know them yet. Otherwise the chamber's
//   list, printed after they took the seat, does not have them: not sitting.
// - On the chamber's list, gone from the volunteers', and their term ended after the chamber's list
//   was printed: not sitting. The chamber's list is too old to know the term is over, as in the first
//   days of a new Congress.
// - Nobody stops sitting because a list could not be read. That takes the chamber's list and the
//   volunteers' list, both read the same day.
import type { Chamber } from "./clock";
import type { Listed, Person } from "./people";
import type { Roster, Sitting } from "./rosters";

export type Sources = {
  /** Each chamber's own list, or null when it could not be read today. */
  house: Roster | null;
  senate: Roster | null;
  /** The volunteers' list, or null when it could not be read today. */
  listed: Listed[] | null;
  /** The newest Senate roll call stored: its day, and the ids that are in it. Who sits there now, by the Senate's own count. */
  lastSenateVote: { date: string; voters: string[] } | null;
  /** The day in Washington, as "2026-12-27". */
  today: string;
};

/** What one person's row should be now, and why. `was` is the id their row is stored under, or null when they have none yet. */
export type Decision = { was: string | null; now: Person; why: string };

/** A senator's two ids, tied together by the volunteers' list: votes stored under `from` are votes of `to`. */
export type Tie = { from: string; to: string };

const NAMES: Record<Chamber, string> = { house: "the House's list", senate: "the Senate's list" };

/** A last name without accents, capitals or spaces, so "Hernández" and "Hernandez" are one name. */
const plainName = (name: string) =>
  name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

/**
 * Decides every member's row from what is stored and the lists read today. Returns a decision for
 * each person, the ties between senators' ids that the volunteers' list confirms, and in `notes`
 * anything that was not believed or could not be settled.
 */
export function seating(stored: Person[], sources: Sources): { decisions: Decision[]; ties: Tie[]; notes: string[] } {
  const notes: string[] = [];
  const seatedNow = (chamber: Chamber) => stored.filter((row) => row.seated && row.chamber === chamber).length;
  // A list far shorter than the chamber it describes is not believed: it must name nine in ten of those seated now.
  const believed = (roster: Roster | null): Roster | null => {
    if (!roster || roster.sitting.length >= 0.9 * seatedNow(roster.chamber)) return roster;
    notes.push(`${NAMES[roster.chamber]} names ${roster.sitting.length} members and ${seatedNow(roster.chamber)} are seated here: it was not believed.`);
    return null;
  };
  const rosters: Record<Chamber, Roster | null> = { house: believed(sources.house), senate: believed(sources.senate) };
  const listed = sources.listed;

  const onList = new Map((listed ?? []).map((person) => [person.who, person]));
  const listBySenateId = new Map((listed ?? []).flatMap((person) => (person.senateId ? [[person.senateId, person] as const] : [])));
  // If somebody is on both chambers' lists, the list printed later knows better.
  const onRoster = new Map<string, { member: Sitting; roster: Roster }>();
  for (const roster of [rosters.house, rosters.senate]) {
    for (const member of roster?.sitting ?? []) {
      const other = onRoster.get(member.who);
      if (roster && (!other || other.roster.printed < roster.printed)) onRoster.set(member.who, { member, roster });
    }
  }
  const left = new Map((rosters.house?.left ?? []).map((gone) => [gone.who, gone]));

  // Who each stored row is. A senator first met in a vote file is stored under the Senate's id. Once the
  // volunteers' list ties that id to the id used everywhere else, the same row takes that id.
  const rowOf = new Map<string, Person>();
  for (const row of stored) {
    const tied = row.senateId === row.who ? listBySenateId.get(row.who) : undefined;
    if (tied && stored.some((other) => other.who === tied.who)) {
      notes.push(`${row.name} has two rows, ${row.who} and ${tied.who}. The second is theirs; the first was left as it is.`);
    } else rowOf.set(tied?.who ?? row.who, row);
  }

  // A senator on the Senate's list whom the volunteers' list does not have yet has no tie to their votes.
  // When the newest roll call is no older than that list, and exactly one such senator and exactly one
  // untied voter in it share a state and a last name, the Senate's own two files say they are one person.
  // The voter's row is seated with the list's details. No id is changed: only the volunteers' list does that.
  // A row seated this way stays so while the Senate's list still has that senator, votes or no votes since.
  const untied = (rosters.senate?.sitting ?? []).filter((member) => !rowOf.has(member.who) && !onList.has(member.who));
  const vote = sources.lastSenateVote;
  const votingNow = vote !== null && rosters.senate !== null && vote.date >= rosters.senate.printed ? vote.voters : [];
  const voters = stored.filter((row) => row.senateId === row.who && row.chamber === "senate" && !listBySenateId.has(row.who) && (row.seated || votingNow.includes(row.who)));
  const paired = new Map<string, Sitting>();
  for (const member of untied) {
    const same = (state: string, lastName: string) => state === member.state && plainName(lastName) === plainName(member.lastName);
    const theirs = voters.filter((row) => same(row.state, row.lastName));
    if (theirs.length === 1 && untied.filter((other) => same(other.state, other.lastName)).length === 1) paired.set(theirs[0].who, member);
    else notes.push(`${member.name} (${member.who}) is on the Senate's list, and nothing ties them to a Senate id yet. They are seated once the volunteers' list has them, or once they vote.`);
  }

  const decisions: Decision[] = [];
  for (const who of new Set([...rowOf.keys(), ...onRoster.keys(), ...onList.keys()])) {
    const row = rowOf.get(who);
    const on = onRoster.get(who);
    const list = onList.get(who);
    const senateId = list?.senateId ?? row?.senateId ?? null;
    const fromList = (): Person => {
      const { termBegan: _began, ...person } = list!;
      return person;
    };

    if (on && !row && !list && on.roster.chamber === "senate") continue; // A senator with no tie yet: settled on the row their votes are under, or noted above.
    if (on) {
      const { member, roster } = on;
      const kept = row?.chamber === roster.chamber ? row : undefined;
      // A list printed before a term ended cannot know it is over. When the volunteers' list, read today, no
      // longer has the member, the term's own last day settles it.
      const ended = listed && !list && kept?.termEnds && roster.printed < kept.termEnds && kept.termEnds <= sources.today ? kept.termEnds : null;
      if (kept && ended) {
        decisions.push({ was: kept.who, now: { ...kept, seated: false }, why: `their term ended ${ended}, after ${NAMES[roster.chamber]} was printed (${roster.printed}), and the volunteers' list no longer has them` });
        continue;
      }
      // On their chamber's own list: sitting, with what that list prints. The volunteers' list adds the rest.
      const now = { ...member, who, senateId, chamber: roster.chamber, site: list?.site ?? member.site ?? kept?.site ?? null, termEnds: list?.termEnds ?? kept?.termEnds ?? null, seated: true };
      decisions.push({ was: row?.who ?? null, now, why: `on ${NAMES[roster.chamber]}, printed ${roster.printed}` });
      continue;
    }

    const pairedWith = row ? paired.get(row.who) : undefined;
    if (row && pairedWith) {
      const { who: _theirId, district: _none, ...printed } = pairedWith;
      const why = `${NAMES.senate}, printed ${rosters.senate!.printed}, has one senator of this state and last name, and this is who votes under that name now`;
      decisions.push({ was: row.who, now: { ...row, ...printed, site: printed.site ?? row.site, seated: true }, why });
      continue;
    }

    const chamber = list?.chamber ?? row!.chamber;
    const roster = rosters[chamber];
    if (!roster || !listed) {
      // One of the two lists that together say somebody has left was not read. Nobody loses a seat over that,
      // and the volunteers' list still seats whoever it has, as it did before the chambers' lists were read.
      const missing = !roster ? NAMES[chamber] : "the volunteers' list";
      if (!list) decisions.push({ was: row!.who, now: row!, why: `left as it was: ${missing} was not read` });
      else if (!row || !row.seated) decisions.push({ was: row?.who ?? null, now: fromList(), why: `on the volunteers' list, and ${missing} was not read` });
      else decisions.push({ was: row.who, now: { ...row, who, senateId, site: list.site ?? row.site, termEnds: list.termEnds ?? row.termEnds }, why: `left as it was: ${missing} was not read` });
      continue;
    }
    if (list && list.termBegan !== null && list.termBegan >= roster.printed) {
      decisions.push({ was: row?.who ?? null, now: fromList(), why: `on the volunteers' list with a term that began ${list.termBegan}; ${NAMES[chamber]} was printed ${roster.printed}, too early to have them` });
      continue;
    }
    if (!row) continue; // Not sitting, and no votes stored: nobody to keep a row for.
    // The House's list names whoever left a seat during this Congress, with the day. For somebody who has gone, that is the last word.
    const gone = row.chamber === "house" ? left.get(who) : undefined;
    const known = gone ? { name: gone.name, lastName: gone.lastName, state: gone.state, district: gone.district, termEnds: gone.on } : {};
    const why = gone
      ? `${NAMES.house}, printed ${roster.printed}, says they left the seat on ${gone.on}`
      : `not on ${NAMES[chamber]}, printed ${roster.printed}, ${list ? "though the volunteers' list still has them" : "and not on the volunteers' list"}`;
    decisions.push({ was: row.who, now: { ...row, who, senateId, ...known, seated: false }, why });
  }

  // Every tie the volunteers' list confirms, so votes still stored under a Senate id can be moved to their member.
  const ties = (listed ?? []).flatMap((person) => (person.senateId && person.senateId !== person.who ? [{ from: person.senateId, to: person.who }] : []));
  return { decisions, ties, notes };
}
