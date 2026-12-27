import { Link } from "react-router";
import { Wood } from "../scene/FarPole";
import { Day } from "../scene/Plates";
import { PoleName } from "../scene/PoleName";
import { howTheyVoted, WASHINGTON } from "../street/street";
import { widthOnSign } from "../type/signs";
import { useMembers, useNewest } from "./data";
import { poleOf, type Place } from "./places";

/** Enough paper on it to say that there is a lot. */
const SCRAPS = 9;

/** The last pole on every state's street: Congress, and how that state's own members voted in it. */
export function WashingtonPole({ place }: { place: Place }) {
  const newest = useNewest();
  const members = useMembers(place);
  // A member who can vote on hardly anything seldom had a vote on the newest day, so no day is promised.
  const last = place.isState
    ? [newest?.house?.date, newest?.senate?.date].sort().pop()
    : undefined;
  return (
    <li
      className="far-pole"
      style={{ "--wide": widthOnSign(WASHINGTON).toFixed(2) }}
    >
      <Link to={poleOf(place)} className="far-latest">
        <Wood pole={{ key: "washington", flyers: SCRAPS }} />
        <PoleName {...WASHINGTON} />{" "}
        {last && (
          <span className="day-plate">
            <Day date={last} />
          </span>
        )}{" "}
        <span className="plate">
          <u>{howTheyVoted(place, members)}</u>
        </span>
      </Link>
    </li>
  );
}
