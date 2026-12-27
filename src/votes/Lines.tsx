import { Link } from "react-router";
import type { FlyerView, TabView } from "../../convex/views";
import { caveatsOn } from "../flyer/caveats";
import { Reasons } from "../flyer/Reasons";
import { count, duration, longDate } from "../lib/format";
import type { Day } from "./sheet";

/** The day a meeting was held, and the way to its pole. */
export function DayLine({ day }: { day: Day }) {
  return (
    <>
      <h2 id={day.key}>{longDate(day.date)}</h2>
      <p>
        {duration(day.durationMs)}, {count(day.rows.length, "decision")}
      </p>
      <Link to={`/pole/${day.key}`}>See its flyers</Link>
    </>
  );
}

type DecisionProps = {
  flyer: FlyerView;
  on: string;
  /** Whose tabs are on this line, which are the ones there may be something to say about. */
  tabs: TabView[];
};

/** A decision's headline, and whatever has to be said beside its votes. */
export function DecisionLine({ flyer, on, tabs }: DecisionProps) {
  const caveats = caveatsOn(tabs);
  return (
    <>
      <Link to={`/pole/${on}#${flyer.id}`} className="tally-headline">
        {flyer.headline}
      </Link>
      {flyer.state === "flagged" && (
        <p className="tally-flagged">a reader says something here is wrong</p>
      )}
      {caveats.length > 0 && (
        <details className="tally-caveats">
          <summary>{caveats.join(", ")}</summary>
          <Reasons
            id={`why ${flyer.id}`}
            tabs={tabs}
            voteAtMs={flyer.voteAtMs}
          />
        </details>
      )}
    </>
  );
}

/** How it came out, in the type it is stamped in. */
export function Outcome({ outcome }: Pick<FlyerView, "outcome">) {
  return (
    <span className="tally-outcome">
      {outcome.word}{" "}
      <span className="whitespace-nowrap">
        {outcome.ayes} <small>to</small> {outcome.noes}
      </span>
    </span>
  );
}

/** A decision that is not on the pole. It has no votes here, only the reason. */
export function HeldLine({ held }: { held: Day["held"][number] }) {
  return (
    <>
      <s>{held.title}</s>
      <p>Not on the pole. {held.reasons.join(" ")}</p>
    </>
  );
}
