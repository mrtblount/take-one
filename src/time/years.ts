// A pole gathers meetings for years. Its days are kept the way anyone would look for one: the year, then
// the month, then the day.
import { byMonth } from "../data/towns";
import { monthOf } from "../lib/format";

/** From this many days on, the ones that are not being read are folded away under their month and year. */
export const MANY = 7;

type Dated = { date: string };
export type Month<T> = { month: string; name: string; of: T[] };
export type Year<T> = { year: string; count: number; months: Month<T>[] };

const nameOf = (date: string) => monthOf(date).split(" ")[0];

/** A list in order of date, by year and in each year by month. The order it came in is kept. */
export function yearsOf<T extends Dated>(list: T[]): Year<T>[] {
  const years: Year<T>[] = [];
  for (const { month, of } of byMonth(list)) {
    const year = month.slice(0, 4);
    const one = { month, name: nameOf(of[0].date), of };
    const last = years[years.length - 1];
    if (last?.year === year) {
      last.months.push(one);
      last.count += of.length;
    } else years.push({ year, count: of.length, months: [one] });
  }
  return years;
}

/** The same months in one list, each with what to call it: the year is said once, where it changes. */
export const monthsOf = <T extends Dated>(list: T[]): Month<T>[] =>
  yearsOf(list).flatMap(({ year, months }) =>
    months.map((month, i) =>
      i ? month : { ...month, name: `${month.name} ${year}` },
    ),
  );
