import { useRef } from "react";
import { poleOf, type Place } from "../congress/places";
import { useTowns } from "../data/hooks";
import { Note } from "../notes/Note";
import { PoleAlong } from "../street/PoleAlong";
import {
  EVERY_STATE,
  idOf,
  inSight,
  signOf,
  statesWithTowns,
  streetNamed,
  streetOf,
  townsIn,
  WASHINGTON,
  whose,
  type Pole,
} from "../street/street";
import { CongressSays, CouncilSays, StatesSays, StreetSays } from "../tip/says";
import { Signpost, type Blade } from "./Signpost";
import { useStanding } from "./useStanding";
import { Wires } from "./Wires";

/** The most street that can be seen from here: two poles, and a signpost to everything else. */
const ROOM = 2;

type Props = {
  place: Place;
  /** The other poles on this state's street, in the order they stand. */
  poles: Pole[];
};

const bladeTo = (pole: Pole, place: Place): Blade =>
  pole.of === "council"
    ? {
        ...pole.town.city,
        to: `/pole/${pole.town.pole.key}`,
        says: <CouncilSays town={pole.town} />,
      }
    : {
        ...WASHINGTON,
        to: poleOf(place),
        says: <CongressSays place={place} />,
      };

/** The next poles along the wires. On a phone this is a photocopied picture, stapled up like the rest. */
export function Distance({ place, poles }: Props) {
  const towns = useTowns() ?? [];
  const street = useRef<HTMLElement>(null);
  const [near, further] = inSight(poles, ROOM);
  const { poles: seen, ...stands } = useStanding(street, near.length);
  return (
    <nav
      ref={street}
      className="distance"
      data-poles={seen}
      aria-label={`Also on ${whose(place)} street`}
    >
      <Wires poles={seen} />
      {seen > 0 && (
        <Note of="town" points="left">
          also on {whose(place)} street
        </Note>
      )}
      <ul>
        {near.map((pole) => (
          <PoleAlong key={idOf(pole)} pole={pole} place={place} />
        ))}
      </ul>
      <Signpost
        {...stands}
        here={place}
        poles={seen}
        blades={[
          ...[...near, ...further].map((pole) => bladeTo(pole, place)),
          {
            name: `${signOf(place)} street`,
            to: streetOf(place),
            follow: streetNamed(place),
            says: <StreetSays place={place} towns={townsIn(place, towns)} />,
          },
          { name: "Other states", to: EVERY_STATE, says: <StatesSays /> },
        ]}
      />
    </nav>
  );
}

/**
 * What is beyond a page that is on nobody's street: the way to the states, the ones with a town first and
 * then all of them.
 */
export function OpenRoad() {
  const towns = useTowns();
  const street = useRef<HTMLElement>(null);
  const { poles: _, ...stands } = useStanding(street, 0);
  return (
    <nav ref={street} className="distance" data-poles={0} aria-label="States">
      <Wires poles={0} />
      {towns && (
        <Signpost
          {...stands}
          here={null}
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
      )}
    </nav>
  );
}
