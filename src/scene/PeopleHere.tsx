import { usePeopleHere } from "../data/hooks";

/** Said only when there is company: one person at a pole is just the visitor. `pole` is the city's slug. */
export function PeopleHere({ pole }: { pole: string }) {
  const people = usePeopleHere(pole) ?? 0;
  return (
    people >= 2 && (
      <p className="people-here">{people} people at this pole now.</p>
    )
  );
}
