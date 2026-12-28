// Where the signpost at the end of the street stands, so that the pocket in the corner is never over it.
// Everything here is in pixels down the page as it is before anybody has scrolled. Scrolling only takes
// the signpost further up from the pocket.

/** The signpost as it would be with so many poles in sight before it. */
export type Tried = {
  /** Where its top is when nothing is in its way. */
  stands: number;
  /** The furthest up it can be moved before it is over the signs on those poles. */
  highest: number;
  /** From its top to its first blade: the tip of the post, and "Further along". */
  head: number;
  /** How tall each of its blades is, in order, and the one that says how many more there are. */
  blades: number[];
  more: number;
  /** Between one blade and the next. */
  gap: number;
};

export type Standing = {
  /** How many poles are in sight. The ones that are not have a blade each. */
  poles: number;
  /** How many blades there is height for. The rest are folded into one that says how many. */
  room: number;
  /** How far the signpost is moved up from where it would stand. */
  raise: number;
};

const tall = (blades: number[], gap: number) =>
  blades.reduce((sum, blade) => sum + blade + gap, -gap);

/** How many blades fit in this much height. When that is not all of them, one more has to fit: "and 3 more". */
export function howMany(
  { blades, more, gap }: Pick<Tried, "blades" | "more" | "gap">,
  height: number,
): number {
  if (tall(blades, gap) <= height) return blades.length;
  let fit = blades.length - 1;
  while (fit > 0 && tall([...blades.slice(0, fit), more], gap) > height) fit--;
  return Math.max(fit, 0);
}

/**
 * As many poles as leave room for a signpost that says something: every blade, or one and how many more.
 * `full` is the lowest it may reach over a pocket with tabs in it, and `now` over the pocket as it is.
 * How many poles there are goes by `full`, so that none comes or goes because a tab was torn.
 */
export function standAt(
  most: number,
  tryOn: (poles: number) => Tried,
  { now, full }: { now: number; full: number },
): Standing {
  let poles = most;
  let tried = tryOn(poles);
  const downTo = (lowest: number) => lowest - tried.highest - tried.head;
  while (poles > 0 && howMany(tried, downTo(full)) < 1) tried = tryOn(--poles);

  const room = howMany(tried, downTo(now));
  const up =
    room === tried.blades.length
      ? tried.blades
      : [...tried.blades.slice(0, room), tried.more];
  const foot = tried.stands + tried.head + tall(up, tried.gap);
  return {
    poles,
    room,
    raise: Math.ceil(
      Math.min(Math.max(0, foot - now), tried.stands - tried.highest),
    ),
  };
}
