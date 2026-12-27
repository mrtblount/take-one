import { Link } from "react-router";
import { useTowns } from "../data/hooks";
import { EVERY_STATE, statesWithTowns, streetOf } from "../street/street";
import { widthOnSign } from "../type/signs";

/** One way to go. `state` is the two small letters after a town's name. */
export type Blade = { name: string; state?: string; to: string };

/** A signpost by itself at the end of the wires, pointing on to everything that is not in sight. */
export function Signpost({ blades }: { blades: Blade[] }) {
  return (
    <div className="signpost">
      <p>Further along</p>
      <ul>
        {blades.map(({ name, state = "", to }) => (
          <li key={to}>
            <Link
              to={to}
              style={{ "--wide": widthOnSign({ name, state }).toFixed(2) }}
            >
              {name}
              {state && (
                <>
                  &nbsp;<small>{state}</small>
                </>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** From a page that is on no street, the way to the states: the ones with a town, and then all of them. */
export function StatesSignpost() {
  const towns = useTowns();
  if (!towns) return null;
  return (
    <Signpost
      blades={[
        ...statesWithTowns(towns).map(({ place }) => ({
          name: place.name,
          to: streetOf(place),
        })),
        { name: "Every state", to: EVERY_STATE },
      ]}
    />
  );
}
