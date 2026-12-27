import { Link } from "react-router";
import { useTowns } from "../data/hooks";
import { count } from "../lib/format";
import { keepMyState, useMyState, useSeats } from "./data";
import { PLACES, poleOf, sheetOfVotes, tabOf, type Place } from "./places";
import {
  cameOut,
  headlineOf,
  inOrder,
  isProcedure,
  wordFor,
  type Ballot,
  type RollCall,
} from "./words";

// What the sign opens on Congress's pages, in the same lists as a council's.

/** Goes to a state, and remembers it as this visitor's own. */
export function StateLink({
  place,
  onSheet = false,
  here,
}: {
  place: Place;
  onSheet?: boolean;
  here?: Place | null;
}) {
  const seats = useSeats()?.find(({ state }) => state === place.code);
  return (
    <Link
      to={onSheet ? sheetOfVotes(place) : poleOf(place)}
      aria-current={place.code === here?.code || undefined}
      onClick={() => keepMyState(place)}
    >
      <b>{place.name}</b>{" "}
      {seats && (
        <span>
          {count(seats.senators + seats.representatives, "member")} sitting now
        </span>
      )}
    </Link>
  );
}

/** Every state, the one this visitor chose before all the others, and then the towns with a council's pole. */
export function StateList({
  here,
  onSheet,
}: {
  here: Place | null;
  onSheet: boolean;
}) {
  const mine = useMyState();
  const towns = useTowns() ?? [];
  const states = [
    ...(mine ? [mine] : []),
    ...PLACES.filter(({ code }) => code !== mine?.code),
  ];
  return (
    <>
      <ul>
        {states.map((place) => (
          <li key={place.code}>
            <StateLink place={place} onSheet={onSheet} here={here} />
          </li>
        ))}
      </ul>
      <section>
        <h2>City councils</h2>
        <ul>
          {towns.map(({ city, pole }) => (
            <li key={city.slug}>
              <Link to={`/pole/${pole.key}`}>
                <b>
                  {city.name} <small>{city.state}</small>
                </b>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

type RollCallsProps = {
  place: Place;
  date: string;
  rollCalls: RollCall[];
  here?: string;
};

/** The votes on the pole in the order they hang, and then the ones on procedure. */
export function RollCallList({ place, date, rollCalls, here }: RollCallsProps) {
  const steps = rollCalls.filter(isProcedure);
  const lines = (list: RollCall[]) => (
    <ol>
      {list.map((rollCall) => (
        <li key={rollCall.key}>
          <Link
            to={{ pathname: poleOf(place, date), hash: rollCall.key }}
            aria-current={rollCall.key === here || undefined}
          >
            <b>{headlineOf(rollCall)}</b> <span>{cameOut(rollCall)}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
  return (
    <>
      {lines(rollCalls.filter((rollCall) => !isProcedure(rollCall)))}
      {steps.length > 0 && (
        <section>
          <h2>On procedure</h2>
          {lines(steps)}
        </section>
      )}
    </>
  );
}

type BallotsProps = {
  place: Place;
  rollCall: string;
  ballots: Ballot[];
  here: string;
};

/** How each of a state's members voted on one roll call. */
export function BallotList({ place, rollCall, ballots, here }: BallotsProps) {
  return (
    <ul>
      {inOrder(ballots).map(({ who, name, vote }) => (
        <li key={who}>
          <Link
            to={tabOf(place, rollCall, who)}
            aria-current={who === here || undefined}
          >
            <b>{name}</b> <span>{wordFor(vote)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

type PeopleProps = {
  place: Place;
  people: Ballot[];
  here: string | undefined;
};

/** A state's members on its sheet of votes, to see one of them alone. */
export function PeopleList({ place, people, here }: PeopleProps) {
  const sheet = sheetOfVotes(place);
  return (
    <ul>
      <li>
        <Link to={sheet} aria-current={!here || undefined}>
          <b>Every member</b>
        </Link>
      </li>
      {people.map(({ who, name, chamber }) => (
        <li key={who}>
          <Link
            to={{ pathname: sheet, search: `?member=${who}` }}
            aria-current={who === here || undefined}
          >
            <b>{name}</b>{" "}
            <span>{chamber === "senate" ? "Senate" : "House"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
