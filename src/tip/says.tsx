// What each thing on a pole says when a pointer rests on it: what it is, and where pressing it leads.
import type { ReactNode } from "react";
import type { PoleSummary } from "../../convex/views";
import { useDay, useMembers, useNewestDay } from "../congress/data";
import type { Place } from "../congress/places";
import {
  asHung,
  cameOut as rollCallCameOut,
  headlineOf,
  howOften,
} from "../congress/words";
import { usePole } from "../data/hooks";
import { heldBy, type Town } from "../data/towns";
import { cameOut } from "../flyer/caveats";
import { count, duration, weekdayAndDay } from "../lib/format";
import { COUNCIL, howTheyVoted, whose } from "../street/street";

/** How many of a day's decisions are named before the rest are only counted. */
const NAMED = 3;

type Line = { id: string; headline: string; result: string };

/** The first few decisions of a day by name, each with how it came out. */
function Lines({ lines }: { lines: Line[] }) {
  if (!lines.length) return null;
  const more = lines.length - NAMED;
  return (
    <ul>
      {lines.slice(0, NAMED).map(({ id, headline, result }) => (
        <li key={id}>
          <b>{headline}</b> <span>{result}</span>
        </li>
      ))}
      {more > 0 && <li>and {more} more</li>}
    </ul>
  );
}

const Go = ({ children }: { children: ReactNode }) => (
  <p className="tip-go">{children}</p>
);

/** One flyer: what was decided, and how it came out. */
export function FlyerSays({
  headline,
  result,
  to = "this flyer",
}: Omit<Line, "id"> & { to?: string }) {
  return (
    <>
      <h2>{headline}</h2>
      <p>{result}</p>
      <Go>Go to {to}</Go>
    </>
  );
}

type Meeting = Pick<PoleSummary, "key" | "date" | "stage"> &
  Partial<Pick<PoleSummary, "durationMs" | "flyers">>;

/** One meeting: the day, how long it was, and what was decided. The decisions are asked for only now. */
export function MeetingSays({ meeting }: { meeting: Meeting }) {
  const { key, date, durationMs, flyers = 0, stage } = meeting;
  const pole = usePole(key);
  return (
    <>
      <h2>{weekdayAndDay(date)}</h2>
      <p>
        {stage !== "posted"
          ? "Somebody is putting this meeting up now."
          : `${duration(durationMs ?? 0)}, ${count(flyers, "decision")}`}
      </p>
      <Lines
        lines={(pole?.flyers ?? []).map((flyer) => ({
          id: flyer.id,
          headline: flyer.headline,
          result: cameOut(flyer),
        }))}
      />
    </>
  );
}

/** A council's pole, by its name: where that goes, and what is newest there. */
export function CouncilSays({ town }: { town: Town }) {
  const { city, pole } = town;
  const up = heldBy(town).length;
  return (
    <>
      <h2>
        {city.name} {COUNCIL}
      </h2>
      <p>
        {up
          ? `${count(up, "meeting")} on this pole. The newest is ${weekdayAndDay(pole.date)}, with ${count(pole.flyers, "decision")}.`
          : "Its first meeting is going up now."}
      </p>
      <Go>Go to this pole</Go>
    </>
  );
}

/** Congress's pole, by its name. */
export function CongressSays({ place }: { place: Place }) {
  const members = useMembers(place);
  const newest = useNewestDay();
  return (
    <>
      <h2>Congress</h2>
      <p>
        {howTheyVoted(place, members)} in the House and the Senate.
        {newest &&
          place.isState &&
          ` The newest votes are from ${weekdayAndDay(newest)}.`}
      </p>
      <Go>Go to this pole</Go>
    </>
  );
}

/** One day in Washington: how often each chamber voted, and on what. */
export function DaySays({ place, date }: { place: Place; date: string }) {
  const { rollCalls } = useDay(place, date);
  return (
    <>
      <h2>{weekdayAndDay(date)}</h2>
      {rollCalls.length > 0 && <p>{howOften(rollCalls)}</p>}
      <Lines
        lines={asHung(rollCalls).map((rollCall) => ({
          id: rollCall.key,
          headline: headlineOf(rollCall),
          result: rollCallCameOut(rollCall),
        }))}
      />
    </>
  );
}

/** A state's street: who has a pole on it. */
export function StreetSays({ place, towns }: { place: Place; towns: Town[] }) {
  return (
    <>
      <h2>{place.name}</h2>
      <p>
        Every pole on {whose(place)} street:{" "}
        {[
          ...towns.map(({ city }) => `${city.name} ${COUNCIL}`),
          "Congress",
        ].join(", ")}
        .
      </p>
      <Go>Go to this street</Go>
    </>
  );
}

/** The list of all the states. */
export function StatesSays() {
  return (
    <>
      <h2>Where do you live?</h2>
      <p>All 50 states, D.C. and the territories, on one sheet.</p>
      <Go>Go and pick one</Go>
    </>
  );
}
