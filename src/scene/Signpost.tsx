import { Link } from "react-router";
import type { Town } from "../data/towns";
import { widthOnSign } from "../type/signs";

/** Where the last pole in sight would be, a signpost: the way to the cities that are further along. */
export function Signpost({ towns }: { towns: Town[] }) {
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
      </ul>
    </div>
  );
}
