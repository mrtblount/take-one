import { Link } from "react-router";
import { Wood } from "../scene/FarPole";
import { Day } from "../scene/Plates";
import { widthOnSign } from "../type/signs";
import { useMyState, useNewest } from "./data";
import { poleOf } from "./places";

/** Enough paper on it to say that there is a lot. */
const SCRAPS = 9;
const WASHINGTON = { name: "Washington", state: "DC" };

/** The furthest pole on every council's street: Congress, by way of the state this visitor lives in. */
export function WashingtonPole() {
  const mine = useMyState();
  const newest = useNewest();
  const last = [newest?.house?.date, newest?.senate?.date].sort().pop();
  return (
    <li
      className="far-pole"
      style={{ "--wide": widthOnSign(WASHINGTON).toFixed(2) }}
    >
      <Link to={mine ? poleOf(mine) : "/congress"} className="far-latest">
        <Wood pole={{ key: "washington", flyers: SCRAPS }} />
        <span className="blade">
          {WASHINGTON.name}&nbsp;<small>{WASHINGTON.state}</small>
        </span>{" "}
        {last && (
          <span className="day-plate">
            <Day date={last} />
          </span>
        )}{" "}
        <span className="plate">
          Congress
          <br />
          <u>{mine ? `How ${mine.said} voted` : "How your state voted"}</u>
        </span>
      </Link>
    </li>
  );
}
