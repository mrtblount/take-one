// A state is a street. On it stand the poles of whoever votes there: its towns, its legislature, and at
// the far end Washington. This is the order they stand in, and the few words that name them.
import { placeOf, type Place } from "../congress/places";
import type { Town } from "../data/towns";

/** One body that votes, in one place. */
export type Pole =
  { of: "council"; town: Town } | { of: "legislature" } | { of: "congress" };

/** What every town's pole says under its name. The list of meetings does not carry it, only a meeting does. */
export const COUNCIL = "City Council";
export const WASHINGTON = { name: "Washington", state: "DC", body: "Congress" };

/** The address of a state's street. */
export const streetOf = ({ code }: Pick<Place, "code">) =>
  `/state/${code.toLowerCase()}`;
/** What the browser follows a street's name by, from a signpost to the street and back. */
export const streetNamed = ({ code }: Pick<Place, "code">) =>
  `street-${code.toLowerCase()}`;
/** Where every state is listed, on the landing page. */
export const EVERY_STATE = "/#where";

/** The state a town is in. Null for a town whose state nobody has heard of. */
export const placeOfTown = ({ city }: Pick<Town, "city">) =>
  placeOf(city.state);

/** A state's towns, from A to Z, however lately each of them met. */
export const townsIn = ({ code }: Pick<Place, "code">, towns: Town[]) =>
  towns
    .filter((town) => placeOfTown(town)?.code === code)
    .sort((a, b) => a.city.name.localeCompare(b.city.name));

/**
 * The poles on a state's street, always in this order: its towns, its legislature, Washington. D.C. and
 * the territories are not states, so no state legislature stands on theirs.
 */
export function polesOn(place: Place, towns: Town[]): Pole[] {
  return [
    ...townsIn(place, towns).map((town) => ({ of: "council" as const, town })),
    ...(place.isState ? [{ of: "legislature" as const }] : []),
    { of: "congress" },
  ];
}

/** What tells one pole on a street from the others: a town's slug, or the body itself. */
export const idOf = (pole: Pole) =>
  pole.of === "council" ? pole.town.city.slug : pole.of;

/** How far along the street a pole stands, counting from 0. Minus one for a pole that is not on it. */
export const standsAt = (poles: Pole[], id: string | undefined) =>
  poles.findIndex((pole) => idOf(pole) === id);

/**
 * As many poles as can be seen from a pole, in street order, and the ones further on. A pole with nothing
 * on it is left out: there is nowhere to go to there. It stands on the street's own page and nowhere else.
 */
export function inSight(poles: Pole[], room: number): [Pole[], Pole[]] {
  const seen = poles.filter(({ of }) => of !== "legislature");
  return [seen.slice(0, room), seen.slice(room)];
}

/** The states that have a town with a pole, from A to Z, each with its towns. */
export function statesWithTowns(
  towns: Town[],
): { place: Place; towns: Town[] }[] {
  const places = new Map<string, Place>();
  for (const town of towns) {
    const place = placeOfTown(town);
    if (place) places.set(place.code, place);
  }
  return [...places.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((place) => ({ place, towns: townsIn(place, towns) }));
}

const owner = (name: string) => `${name}${/Islands$/.test(name) ? "’" : "’s"}`;
/** "Colorado’s", for a sign. */
export const signOf = ({ name }: Pick<Place, "name">) => owner(name);
/** "Colorado’s" or "the District of Columbia’s", inside a sentence. */
export const whose = ({ said }: Pick<Place, "said">) => owner(said);

/** "How Colorado’s 10 members voted", and until it is known how many there are, "How Colorado voted". */
export function howTheyVoted(
  place: Pick<Place, "said">,
  members: number | undefined,
): string {
  if (!members) return `How ${place.said} voted`;
  return `How ${whose(place)} ${members === 1 ? "one member" : `${members} members`} voted`;
}

/** "Denver", "Aurora and Denver", "Aurora, Boulder and Denver". */
export function inWords([...names]: string[]): string {
  const last = names.pop() ?? "";
  return names.length ? `${names.join(", ")} and ${last}` : last;
}

/** Towns, as `inWords` has them. */
export const named = (towns: Pick<Town, "city">[]): string =>
  inWords(towns.map(({ city }) => city.name));
