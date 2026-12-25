import { Link } from "react-router";
import type { PoleSummary } from "../../convex/views";
import { doing } from "../going-up/made";
import { count, dayAndYear, duration } from "../lib/format";
import { random, seedOf } from "../paper/random";

const PAPERS = ["canary", "pink", "green", "white", "blue"] as const;

/** Another meeting's pole, further down the street: a sign with its name and day, and whatever is stapled to it. */
export function FarPole({ pole }: { pole: PoleSummary }) {
  const next = random(seedOf(pole.key));
  return (
    <Link to={`/pole/${pole.key}`} className="far-pole">
      <Crossarm />
      <span aria-hidden className="far-papers">
        {Array.from({ length: Math.min(pole.flyers, 9) }, (_, i) => (
          <i
            key={i}
            data-paper={PAPERS[i % PAPERS.length]}
            style={{
              rotate: `${(next() - 0.5) * 14}deg`,
              translate: `${(next() - 0.5) * 30}% 0`,
            }}
          />
        ))}
      </span>
      <span className="far-signs">
        <span className="blade">
          {pole.city.name} <small>{pole.city.state}</small>
        </span>{" "}
        <DayPlate date={pole.date} />{" "}
        {pole.stage === "posted" ? (
          <span className="plate">
            {duration(pole.durationMs)}
            <br />
            <u>
              {pole.flyers ? count(pole.flyers, "flyer") : "No flyers up yet"}
            </u>
          </span>
        ) : (
          <GoingUpPlate />
        )}
      </span>
    </Link>
  );
}

/** The day of a meeting, bolted under the name. Two poles in one city differ by nothing else. */
export function DayPlate({ date }: { date: string }) {
  const { day, year } = dayAndYear(date);
  return (
    <time className="day-plate" dateTime={date}>
      {day} <small>{year}</small>
    </time>
  );
}

/** Somebody is at this pole with a staple gun right now, so the road crew put its boards out. */
export function GoingUpPlate({ step }: { step?: string }) {
  return (
    <span className="plate plate-going-up">
      <b>Going up now</b> {step && doing(step)}
    </span>
  );
}

/** The arm and insulators that carry the wires. */
export function Crossarm() {
  return (
    <svg aria-hidden className="far-arm" viewBox="0 0 160 60">
      <path d="M4 34H156" stroke="currentColor" strokeWidth="9" />
      <path
        d="M50 38L80 66L110 38"
        stroke="currentColor"
        strokeWidth="4"
        fill="none"
      />
      <path
        d="M14 30V19M48 30V19M112 30V19M146 30V19"
        stroke="currentColor"
        strokeWidth="7"
      />
      <path
        d="M14 19V14M48 19V14M112 19V14M146 19V14"
        stroke="currentColor"
        strokeWidth="11"
      />
    </svg>
  );
}
