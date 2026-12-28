// Who is seated on a given day.
//
// A council changes: a member resigns, a seat stands empty for a season, somebody is sworn in. A list
// of today's members is the wrong list for last year's meeting: it prints a tab for a member who was
// not seated yet, it has no name for a member who was, and it cannot tell a seated member who was
// away all night from one who had not arrived on the council.
//
// So a council's list (data/cities.json, and the app's `members` table) holds everyone who sat since
// the start of 2025, and a member may carry two days:
//
//   from   the first day seated. Not given: seated since before the list begins.
//   until  the last day seated. Not given: still seated.
//
// Both days count as seated. The days were learned from who appears in each clerk's roll, meeting by
// meeting: `from` is the first meeting whose roll has the name, `until` the last. That says who was
// on the council, and nothing about how anyone voted.
//
// This file has no imports, so the scripts that run under plain Node can use it as it is.

/** The two days a member may carry. */
export type Seated = { from?: string; until?: string };

/** The day in a date as records write it: "2026-11-16", "2026-11-16T00:00:00". Null when it has none. */
export function dayOf(date: string | null | undefined): string | null {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(date ?? "");
  return day ? day[0] : null;
}

/**
 * Whether `member` is seated on `date`. A date with no day in it cannot place anybody in the past, so
 * it is read as today: the members who are still seated.
 */
export function seatedOn(member: Seated, date: string | null | undefined): boolean {
  const day = dayOf(date);
  if (day === null) return member.until === undefined;
  return (member.from === undefined || member.from <= day) && (member.until === undefined || day <= member.until);
}

/** The members of `council` seated on `date`, in the order the council lists them. The one place a roster is taken. */
export function rosterOn<M extends Seated>(council: { members: M[] }, date: string | null | undefined): M[] {
  return council.members.filter((member) => seatedOn(member, date));
}
