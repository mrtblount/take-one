import { Link } from "react-router";
import { useStreet } from "../data/hooks";
import { shortDate } from "../lib/format";
import { FarPole } from "./FarPole";
import { Wires } from "./Wires";

/** How many poles can be made out from here. Any beyond them are only named. */
const IN_SIGHT = 3;

/** The next poles along the wires. On a phone this is a photocopied picture, stapled up like the rest. */
export function Distance({ here }: { here?: string }) {
  const others = useStreet()?.filter((pole) => pole.key !== here) ?? [];
  const further = others.slice(IN_SIGHT);
  return (
    <nav className="distance" aria-label="Other poles on this street">
      <Wires />
      {others.slice(0, IN_SIGHT).map((pole) => (
        <FarPole key={pole.key} pole={pole} />
      ))}
      {further.length > 0 && (
        <div className="further">
          <p>Further along</p>
          <ul>
            {further.map(({ key, city, date }) => (
              <li key={key}>
                <Link to={`/pole/${key}`}>
                  {city.name}, {shortDate(date)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </nav>
  );
}
