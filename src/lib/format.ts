// Meeting dates arrive as plain days ("2026-12-14"). They are read and written as UTC so that a
// visitor west of London does not see the day before.
const day = (date: string) => new Date(`${date}T00:00:00Z`);
const written = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });

const WEEKDAY = written({ weekday: "long" });
const LONG = written({
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});
const SHORT = written({ month: "long", day: "numeric", year: "numeric" });

const WEEKDAY_AND_DAY = written({
  weekday: "long",
  month: "long",
  day: "numeric",
});

/** "Monday" */
export const weekday = (date: string) => WEEKDAY.format(day(date));
/** "Monday, December 14": the day of a meeting, said the same way however long ago it was. */
export const weekdayAndDay = (date: string) =>
  WEEKDAY_AND_DAY.format(day(date));
/** "Monday, December 14, 2026" */
export const longDate = (date: string) => LONG.format(day(date));
/** "December 14, 2026" */
export const shortDate = (date: string) => SHORT.format(day(date));

const MONTH_AND_DAY = written({ month: "short", day: "numeric" });

/** "Dec 14" and "2026", for a sign with no room to spare. */
export const dayAndYear = (date: string) => ({
  day: MONTH_AND_DAY.format(day(date)),
  year: date.slice(0, 4),
});

const ON_SIGN = written({
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const MONTH = written({ month: "long", year: "numeric" });

/** "Mon Dec 21, 2026": a whole day in as few letters as a street sign would use. */
export const signDate = (date: string) =>
  ON_SIGN.format(day(date)).replace(",", "");
/** "December 2026" */
export const monthOf = (date: string) => MONTH.format(day(date));

/** "1 tab", "13 tabs" */
export const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** A last name in two parts is printed on two lines. */
export const partsOf = (name: string) => name.split(/[\s-]/);

/** "3 hours 47 minutes" */
export function duration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [
    hours && count(hours, "hour"),
    (rest || !hours) && count(rest, "minute"),
  ]
    .filter(Boolean)
    .join(" ");
}

/** Where something falls in a recording: "1:01:07". */
export function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours
    ? `${hours}:${two(minutes)}:${two(seconds % 60)}`
    : `${minutes}:${two(seconds % 60)}`;
}
