import { Link } from "react-router";
import type { PoleSummary } from "../../convex/views";
import { few, type Town } from "../data/towns";
import { count, duration } from "../lib/format";
import { random, seedOf } from "../paper/random";
import { Span } from "../street/Span";
import { COUNCIL } from "../street/street";
import { widthOnSign } from "../type/signs";
import { Day, GoingUpPlate } from "./Plates";
import { PoleName } from "./PoleName";

const PAPERS = ["canary", "pink", "green", "white", "blue"] as const;

/** How many plates there is room for under the latest one before the next pole's sign begins. */
const UNDER = 3;

/** A town's pole, further down the street: its name, its latest meeting, and what is under that. */
export function FarPole({ town }: { town: Town }) {
  const { city, pole, earlier, goingUp } = town;
  const [next] = goingUp;
  const [days, more] = few(earlier, UNDER);
  return (
    <li className="far-pole" style={{ "--wide": widthOnSign(city).toFixed(2) }}>
      <Link to={`/pole/${pole.key}`} className="far-latest">
        <Wood pole={pole} />
        <PoleName name={city.name} state={city.state} body={COUNCIL} />{" "}
        <span className="day-plate">
          <Day date={pole.date} />
        </span>{" "}
        {pole.stage === "posted" ? (
          <span className="plate">
            {/* It may break between the hours and the minutes, but not inside either. */}
            {duration(pole.durationMs).replace(/(\d) /g, "$1\u00a0")}
            <br />
            <u>
              {pole.flyers
                ? `See its ${count(pole.flyers, "decision").replace(" ", "\u00a0")}`
                : "No decisions up yet"}
            </u>
          </span>
        ) : (
          <GoingUpPlate />
        )}
      </Link>
      {next && (
        <Link to={`/pole/${next.key}`}>
          <span className="sr-only">{city.name}, </span>
          <GoingUpPlate>
            <u>
              <Day date={next.date} under={pole.date} />
            </u>
          </GoingUpPlate>
        </Link>
      )}
      {days.length > 0 && (
        <div className="far-earlier">
          <p>Earlier</p>
          <ul>
            {days.map(({ key, date }) => (
              <li key={key}>
                <Link to={`/pole/${key}`} className="day-plate">
                  <span className="sr-only">{city.name}, </span>
                  <Day date={date} under={pole.date} />
                </Link>
              </li>
            ))}
          </ul>
          {more.length > 0 && (
            <Link to={`/pole/${pole.key}`}>
              {more.length} more
              <span className="sr-only"> from {city.name}</span>
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

/** The pole itself, with whatever is stapled to it: one scrap of colour for each flyer. */
export function Wood({
  pole: { key, flyers },
}: {
  pole: Pick<PoleSummary, "key" | "flyers">;
}) {
  const next = random(seedOf(key));
  return (
    <span aria-hidden className="far-wood">
      <Crossarm />
      {/* Drawn only where the whole street is seen. Elsewhere one picture has all the wires in it. */}
      <Span />
      <span className="far-papers">
        {Array.from({ length: Math.min(flyers, 9) }, (_, i) => (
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
