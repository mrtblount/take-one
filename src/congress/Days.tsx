import { Link, useNavigate } from "react-router";
import { useState } from "react";
import { byMonth } from "../data/towns";
import { count, monthOf, signDate } from "../lib/format";
import { Note } from "../notes/Note";
import { Day } from "../scene/Plates";
import { DaySays } from "../tip/says";
import { TipLink } from "../tip/TipLink";
import { useNewest, useStretches } from "./data";
import { poleOf, type Place } from "./places";
import { byDay, isDay, type RollCall } from "./words";

/** How many days there is room for beside the pole. The sign has the rest. */
const ROOM = 2;

/** The latest days Congress voted, to move between, and the day being read if it is an older one. */
export function DayPlates({ place, here }: { place: Place; here: string }) {
  const { rollCalls } = useStretches(place, 1);
  const latest = byDay(rollCalls).map(({ date }) => date);
  if (!latest.length) return null;
  const days = latest.slice(0, ROOM);
  if (!days.includes(here)) days[ROOM - 1] = here;
  return (
    <nav className="days" aria-label="Days in Washington">
      <p>Days in Washington</p>
      <ul>
        {days.map((date) => {
          const words = (
            <>
              <Day date={date} under={latest[0]} />
              {date === latest[0] && (
                <>
                  {" "}
                  <small>latest</small>
                </>
              )}
            </>
          );
          return (
            <li key={date}>
              {date === here ? (
                <span className="day-plate" aria-current="true">
                  {words}
                </span>
              ) : (
                <TipLink
                  to={poleOf(place, date)}
                  className="day-plate"
                  says={<DaySays place={place} date={date} />}
                >
                  {words}
                </TipLink>
              )}
            </li>
          );
        })}
        {days[days.length - 1] !== here && (
          <li aria-hidden>
            <Note of="meeting" points="left" on="wide">
              other days
            </Note>
          </li>
        )}
      </ul>
    </nav>
  );
}

const inShort = (rollCalls: RollCall[]) => {
  const house = rollCalls.filter(({ chamber }) => chamber === "house").length;
  const senate = rollCalls.length - house;
  return [
    house && `House ${count(house, "vote")}`,
    senate && `Senate ${count(senate, "vote")}`,
  ]
    .filter(Boolean)
    .join(", ");
};

/** Every day there was a vote, newest first, a stretch at a time, or straight to any one day. */
export function DayList({ place, here }: { place: Place; here?: string }) {
  const [stretches, setStretches] = useState(1);
  const { rollCalls, here: isIn, ended } = useStretches(place, stretches);
  const newest = useNewest();
  const go = useNavigate();
  const days = byDay(rollCalls);
  // The last day may go on into the stretch that is not here yet, so it is not counted until it is.
  const whole = ended ? days : days.slice(0, -1);
  const last = [newest?.house?.date, newest?.senate?.date].sort().pop();
  return (
    <>
      {byMonth(whole).map(({ month, of }) => (
        <section key={month}>
          <h2>{monthOf(of[0].date)}</h2>
          <ul>
            {of.map(({ date, of: votes }) => (
              <li key={date}>
                <Link
                  to={poleOf(place, date)}
                  viewTransition
                  aria-current={date === here || undefined}
                >
                  <b>{signDate(date)}</b> <span>{inShort(votes)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!ended && (
        <button
          type="button"
          className="sign-list-more"
          disabled={!isIn}
          onClick={() => setStretches(stretches + 1)}
        >
          {isIn ? "Show earlier days" : "Looking further back"}
        </button>
      )}
      <form
        className="sign-list-other"
        onSubmit={(event) => {
          event.preventDefault();
          const day = new FormData(event.currentTarget).get("day");
          if (typeof day !== "string" || !isDay(day)) return;
          event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
          void go(poleOf(place, day), { viewTransition: true });
        }}
      >
        <label>
          Or any day{" "}
          <input
            type="date"
            name="day"
            required
            min="2026-01-01"
            max={last}
            defaultValue={here}
          />
        </label>
        <button type="submit">Go</button>
      </form>
    </>
  );
}
