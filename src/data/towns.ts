import type { PoleSummary } from "../../convex/views";

/** A city and its one pole. New paper goes up over old: the latest meeting is on it, the rest are under. */
export type Town = {
  city: PoleSummary["city"];
  /** What its pole shows: the newest meeting that is up or, until there is one, the newest going up. */
  pole: PoleSummary;
  /** Its other meetings that are up, newest first. */
  earlier: PoleSummary[];
  /** Its other meetings that are being put up right now, newest first. */
  goingUp: PoleSummary[];
};

const isUp = ({ stage }: PoleSummary) => stage === "posted";
export const newestFirst = (a: PoleSummary, b: PoleSummary) =>
  b.date.localeCompare(a.date);
const upThenNewest = (a: PoleSummary, b: PoleSummary) =>
  Number(isUp(b)) - Number(isUp(a)) || newestFirst(a, b);

/**
 * The street, city by city, out of every meeting on it. The city with the latest meeting comes first,
 * and one with nothing up yet comes after all of those.
 */
export function townsOn(street: PoleSummary[]): Town[] {
  const towns = new Map<string, Town>();
  for (const meeting of [...street].sort(upThenNewest)) {
    const { city } = meeting;
    const town = towns.get(city.slug);
    if (!town)
      towns.set(city.slug, { city, pole: meeting, earlier: [], goingUp: [] });
    else if (isUp(meeting)) town.earlier.push(meeting);
    else town.goingUp.push(meeting);
  }
  return [...towns.values()];
}

/** Every meeting on a city's pole. */
export const meetingsOf = ({ pole, earlier, goingUp }: Town) => [
  pole,
  ...earlier,
  ...goingUp,
];

/** Its meetings that are up, newest first. */
export const heldBy = ({ pole, earlier }: Town) =>
  [pole, ...earlier].filter(isUp);

/** A list in order of date, cut wherever the month changes. */
export function byMonth<T extends { date: string }>(
  list: T[],
): { month: string; of: T[] }[] {
  const months: { month: string; of: T[] }[] = [];
  for (const one of list) {
    const month = one.date.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.month === month) last.of.push(one);
    else months.push({ month, of: [one] });
  }
  return months;
}

/**
 * As much of a list as there is room for, and the rest of it. Saying that there is more takes up a
 * place itself, so it is never said of only one.
 */
export function few<T>(list: T[], room: number): [T[], T[]] {
  const shown = list.length > room ? room - 1 : room;
  return [list.slice(0, shown), list.slice(shown)];
}
