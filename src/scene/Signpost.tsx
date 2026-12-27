import type { ReactNode } from "react";
import { useTowns } from "../data/hooks";
import {
  EVERY_STATE,
  statesWithTowns,
  streetNamed,
  streetOf,
} from "../street/street";
import { StatesSays, StreetSays } from "../tip/says";
import { TipLink } from "../tip/TipLink";
import { widthOnSign } from "../type/signs";

/** One way to go. `state` is the two small letters after a town's name. */
export type Blade = {
  name: string;
  state?: string;
  to: string;
  /** What the browser follows it by, for the name of a street. */
  follow?: string;
  /** What is there, for a pointer that rests on it. */
  says: ReactNode;
};

/** A signpost by itself at the end of the wires, pointing on to everything that is not in sight. */
export function Signpost({ blades }: { blades: Blade[] }) {
  return (
    <div className="signpost">
      <p>Further along</p>
      <ul>
        {blades.map(({ name, state = "", to, follow, says }) => (
          <li key={to}>
            <TipLink
              to={to}
              side="left"
              says={says}
              style={{
                "--wide": widthOnSign({ name, state }).toFixed(2),
                viewTransitionName: follow,
                viewTransitionClass: follow && "travels",
              }}
            >
              {name}
              {state && (
                <>
                  &nbsp;<small>{state}</small>
                </>
              )}
            </TipLink>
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
        ...statesWithTowns(towns).map(({ place, towns: its }) => ({
          name: place.name,
          to: streetOf(place),
          follow: streetNamed(place),
          says: <StreetSays place={place} towns={its} />,
        })),
        { name: "Every state", to: EVERY_STATE, says: <StatesSays /> },
      ]}
    />
  );
}
