import { Link } from "react-router";
import type { PoleSummary } from "../../convex/views";
import { count, duration, shortDate } from "../lib/format";
import { random, seedOf } from "../paper/random";

const PAPERS = ["canary", "pink", "green", "white", "blue"] as const;

/** Another city's pole, further down the street: a sign with its name, and whatever is stapled to it. */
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
      <span className="blade">
        {pole.city.name} <small>{pole.city.state}</small>
      </span>
      <span className="far-note">
        {shortDate(pole.date)}
        <br />
        {duration(pole.durationMs)}
        <br />
        <u>{pole.flyers ? count(pole.flyers, "flyer") : "No flyers up yet"}</u>
      </span>
    </Link>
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
