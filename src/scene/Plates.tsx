import type { ReactNode } from "react";
import { dayAndYear } from "../lib/format";

type DayProps = {
  date: string;
  /** The day on the plate this one hangs under. A year is not said twice. */
  under?: string;
};

/** The day of a meeting, the way a sign says it. */
export function Day({ date, under = "" }: DayProps) {
  const { day, year } = dayAndYear(date);
  return (
    <time dateTime={date}>
      {day}
      {!under.startsWith(year) && (
        <>
          {" "}
          <small>{year}</small>
        </>
      )}
    </time>
  );
}

/** Somebody is at this pole with a staple gun right now, so the road crew put its boards out. */
export function GoingUpPlate({ children }: { children?: ReactNode }) {
  return (
    <span className="plate plate-going-up">
      <b>Going up now</b> {children}
    </span>
  );
}
