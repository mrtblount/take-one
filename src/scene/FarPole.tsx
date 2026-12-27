import { Link } from "react-router";
import { usePole } from "../data/hooks";
import { few, type Town } from "../data/towns";
import { cameOut } from "../flyer/caveats";
import { count, duration } from "../lib/format";
import { COUNCIL } from "../street/street";
import { CouncilSays, MeetingSays } from "../tip/says";
import { TipLink } from "../tip/TipLink";
import { widthOnSign } from "../type/signs";
import { Day, GoingUpPlate } from "./Plates";
import { PoleName } from "./PoleName";
import { Wood } from "./Wood";

/** How many plates there is room for under the latest one before the next pole's sign begins. */
const UNDER = 3;

/** A town's pole, further down the street: its name, its latest meeting, and what is under that. */
export function FarPole({ town }: { town: Town }) {
  const { city, pole, earlier, goingUp } = town;
  const [next] = goingUp;
  const [days, more] = few(earlier, UNDER);
  const isUp = pole.stage === "posted";
  const to = `/pole/${pole.key}`;
  const whole = usePole(isUp ? pole.key : undefined);
  return (
    <li className="far-pole" style={{ "--wide": widthOnSign(city).toFixed(2) }}>
      <TipLink to={to} className="far-name" says={<CouncilSays town={town} />}>
        <PoleName
          id={city.slug}
          name={city.name}
          state={city.state}
          body={COUNCIL}
        />
      </TipLink>
      <TipLink
        to={to}
        className="far-latest"
        says={<MeetingSays meeting={pole} />}
      >
        <span className="sr-only">{city.name}, </span>
        <span className="day-plate">
          <Day date={pole.date} />
        </span>{" "}
        {isUp ? (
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
      </TipLink>
      <Wood
        name={pole.key}
        flyers={pole.flyers}
        all={to}
        scraps={whole?.flyers.map((flyer) => ({
          id: flyer.id,
          to: `${to}#${flyer.id}`,
          paper: flyer.paper,
          headline: flyer.headline,
          result: cameOut(flyer),
        }))}
      />
      {next && (
        <TipLink to={`/pole/${next.key}`} says={<MeetingSays meeting={next} />}>
          <span className="sr-only">{city.name}, </span>
          <GoingUpPlate>
            <u>
              <Day date={next.date} under={pole.date} />
            </u>
          </GoingUpPlate>
        </TipLink>
      )}
      {days.length > 0 && (
        <div className="far-earlier">
          <p>Earlier</p>
          <ul>
            {days.map((meeting) => (
              <li key={meeting.key}>
                <TipLink
                  to={`/pole/${meeting.key}`}
                  className="day-plate"
                  says={<MeetingSays meeting={meeting} />}
                >
                  <span className="sr-only">{city.name}, </span>
                  <Day date={meeting.date} under={pole.date} />
                </TipLink>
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
