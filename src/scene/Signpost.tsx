import { Link } from "react-router";
import { useMyState } from "../congress/data";
import { poleOf } from "../congress/places";
import type { Town } from "../data/towns";
import { widthOnSign } from "../type/signs";

const CAPITAL = { name: "Congress", state: "" };

/** Where the last pole in sight would be, a signpost: the way to the cities that are further along. */
type Props = {
  towns: Town[];
  /** Whether the way to Washington is one of them. */
  congress: boolean;
};

export function Signpost({ towns, congress }: Props) {
  const mine = useMyState();
  return (
    <div className="signpost">
      <p>Further along</p>
      <ul>
        {towns.map(({ city, pole }) => (
          <li key={city.slug}>
            <Link
              to={`/pole/${pole.key}`}
              style={{ "--wide": widthOnSign(city).toFixed(2) }}
            >
              {city.name}&nbsp;<small>{city.state}</small>
            </Link>
          </li>
        ))}
        {congress && (
          <li>
            <Link
              to={mine ? poleOf(mine) : "/congress"}
              style={{ "--wide": widthOnSign(CAPITAL).toFixed(2) }}
            >
              {CAPITAL.name}
            </Link>
          </li>
        )}
      </ul>
    </div>
  );
}
