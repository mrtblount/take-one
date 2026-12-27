// Which way somebody went, from one page to the next, so that the street can be seen to move that way.

export type Spot = {
  /** The two letters of the state it is in. Null on the pages that are in none. */
  state: string | null;
  /** How far along that state's street, counting from 0. Minus one for the whole street, seen at once. */
  stands: number;
  /** The day of the meeting up close. */
  day?: string;
};

/**
 * `on` is to a pole further along the street, `back` to one nearer its start. `newer` and `older` are
 * between two meetings on one pole. `in` is up to something, and `out` is standing back from it.
 */
export type Way = "on" | "back" | "newer" | "older" | "in" | "out";

/** Null where there is no way to see it: to another state's street, or to where they already were. */
export function wayTo(from: Spot, to: Spot): Way | null {
  if (to.state === null) return from.state === null ? null : "out";
  if (from.state === null) return "in";
  if (from.state !== to.state) return null;
  if (from.stands !== to.stands) {
    if (to.stands < 0) return "out";
    if (from.stands < 0) return "in";
    return to.stands > from.stands ? "on" : "back";
  }
  if (!from.day || !to.day || from.day === to.day) return null;
  return to.day > from.day ? "newer" : "older";
}
