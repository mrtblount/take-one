import { Link, useParams } from "react-router";
import { placeOf, type Place } from "../congress/places";
import { useTowns } from "../data/hooks";
import { Rooftops } from "../scene/Rooftops";
import { PoleAlong } from "../street/PoleAlong";
import {
  EVERY_STATE,
  idOf,
  named,
  polesOn,
  signOf,
  streetNamed,
  townsIn,
  whose,
} from "../street/street";
import { WoodType } from "../type/WoodType";
import { Nothing } from "./Nothing";

/** A state's street, from far enough back to see all of it: every pole on it, in the order they stand. */
export function Street() {
  const { state } = useParams();
  const place = placeOf(state);
  if (!place) return <Nothing title="No state goes by that name." />;
  return <WholeStreet place={place} />;
}

function WholeStreet({ place }: { place: Place }) {
  const towns = useTowns();
  const here = towns && townsIn(place, towns);
  return (
    <div className="whole-street" aria-busy={!towns}>
      <title>{`${signOf(place)} street | Take One`}</title>
      <Rooftops />
      <div className="street-words">
        <div
          style={{
            viewTransitionName: streetNamed(place),
            viewTransitionClass: "travels",
          }}
        >
          <WoodType as="h1" height={0.54} largest={0.4}>
            {place.name}
          </WoodType>
        </div>
        {here && (
          <p>
            {here.length > 0 ? (
              <>
                <b>
                  {named(here)} {here.length === 1 ? "is" : "are"} on this
                  street so far.
                </b>{" "}
              </>
            ) : (
              <>
                <b>No town here has a pole yet.</b>{" "}
              </>
            )}
            Congress stands at the end of it.
          </p>
        )}
        <p>
          Your town is not here? <Link to="/ask">Ask for it.</Link>
        </p>
        <p>
          <Link to={EVERY_STATE} viewTransition>
            Other states
          </Link>
        </p>
      </div>
      {towns && (
        <nav aria-label={`The poles on ${whose(place)} street`}>
          <ul className="street-poles">
            {polesOn(place, towns).map((pole) => (
              <PoleAlong key={idOf(pole)} pole={pole} place={place} />
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
