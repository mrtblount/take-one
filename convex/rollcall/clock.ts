// Congress keeps its clocks on Eastern time. This file turns a time printed in Eastern time into the
// moment it was, and says which Congress, which session and which lists of votes a year belongs to.
// The time zone is worked out here by rule, so it does not depend on what the machine knows about zones.

const HOUR = 60 * 60 * 1000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export type Chamber = "house" | "senate";
export type Day = { year: number; month: number; day: number };

/** The first Congress met in 1789 and each one lasts two years. */
export const congressOf = (year: number) => Math.floor((year - 1789) / 2) + 1;

/** A Congress has two sessions: the first in the odd year, the second in the even one. */
export const sessionOf = (year: number): 1 | 2 => (year % 2 === 1 ? 1 : 2);

/** The year a session's votes are numbered under. */
export const yearOf = (congress: number, session: number) => 1789 + (congress - 1) * 2 + (session - 1);

/** The day of the month of the first Sunday of a month (0 is January). */
const firstSunday = (year: number, month: number) => 1 + ((7 - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7);

/** The stretch of a year in which clocks are an hour ahead, as times on the wall: from, and up to. */
function summer(year: number): [number, number] {
  // Since 2007: the second Sunday of March to the first Sunday of November, changing at 2 in the morning.
  if (year >= 2007) return [Date.UTC(year, 2, firstSunday(year, 2) + 7, 2), Date.UTC(year, 10, firstSunday(year, 10), 2)];
  // 1987 to 2006: the first Sunday of April to the last Sunday of October. The files do not go back further.
  const lastSundayOfOctober = 31 - new Date(Date.UTC(year, 9, 31)).getUTCDay();
  return [Date.UTC(year, 3, firstSunday(year, 3), 2), Date.UTC(year, 9, lastSundayOfOctober, 2)];
}

/** The moment, in UTC milliseconds, of a time printed in Eastern time. */
export function easternToUtc({ year, month, day }: Day, hour: number, minute: number): number {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const [from, upTo] = summer(year);
  return wall + (wall >= from && wall < upTo ? 4 : 5) * HOUR;
}

/** The date in Washington at a moment. */
export function easternDay(at: number): Day {
  // The clocks never change near New Year, so standard time gives the right year.
  const [from, upTo] = summer(new Date(at - 5 * HOUR).getUTCFullYear());
  const ahead = at >= from + 5 * HOUR && at < upTo + 4 * HOUR;
  const wall = new Date(at - (ahead ? 4 : 5) * HOUR);
  return { year: wall.getUTCFullYear(), month: wall.getUTCMonth() + 1, day: wall.getUTCDate() };
}

/** "2026-12-21", the way every date is stored. */
export const isoDay = ({ year, month, day }: Day) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** A month's number from its name or the first three letters of it. Zero when it is not a month. */
export const monthOf = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/**
 * The lists of votes to look at now: this year's in each chamber. A session can run a few days into
 * January, so for the first ten days of a year last year's lists are looked at as well.
 */
export function seriesToWatch(at: number): { chamber: Chamber; year: number }[] {
  const { year, month, day } = easternDay(at);
  const years = month === 1 && day <= 10 ? [year - 1, year] : [year];
  return years.flatMap((each) => [
    { chamber: "house" as const, year: each },
    { chamber: "senate" as const, year: each },
  ]);
}
