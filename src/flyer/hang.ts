// How one flyer hangs on the pole. Different hands put these up on different days: some are cut
// smaller, some went up crooked, some have hung in the sun for a month. All of it is worked out from
// the flyer's id and its place, so a pole looks the same every time it is drawn.
import type { FlyerView } from "../../convex/views";
import { random, seedOf } from "../paper/random";

/** Where a staple went in, in hundredths of the flyer's width, and which way it was turned. */
type Pin = { x: number; y: number; turn: number };

/** An older flyer still showing from underneath. */
export type Under = {
  seed: number;
  at: "beside" | "below";
  side: "left" | "right";
  turn: number;
};

export type Hang = {
  /** The side of the pole it hangs towards. The other side is where whatever is under it shows. */
  side: "left" | "right";
  tilt: number;
  /** Its width, as a share of the widest there is. */
  width: number;
  /** How far its top is hidden by the tabs of the flyer above, in pixels. */
  tuck: number;
  /** How much of the dye the sun has taken, in percent. */
  fade: number;
  /** The line across the top, which every copy shop does its own way. */
  top: "rule" | "double" | "band";
  /** The result printed on the left and the words on the right. */
  flipped: boolean;
  /** A corner that came loose and folded down over the sheet. */
  ear: boolean;
  /** The creases from when it was folded to be carried here, as percentages across and down. */
  creases: { x: number; y: number };
  stampTurn: number;
  pins: Pin[];
  under: Under[];
};

const TOPS = ["rule", "double", "rule", "band", "rule"] as const;

/** Which side each flyer down the pole hangs towards. Never regular, and never three in a row. */
const SIDES = "LRLRRLRLLRLRRLLR";

export function hangOf(
  { id, kind }: Pick<FlyerView, "id" | "kind">,
  place: number,
): Hang {
  const seed = seedOf(id);
  const next = random(seed);
  const between = (least: number, most: number) =>
    least + next() * (most - least);

  const isFirst = place === 0;
  const isLong = kind === "together";
  const right = SIDES[place % SIDES.length] === "R";
  const side = right ? "right" : "left";
  const other = right ? "left" : "right";
  // Neighbours lean apart more often than not, which is what makes a crowded pole look crowded.
  const leansOut = next() < 0.75;
  const tilt =
    (leansOut === right ? 1 : -1) *
    (isLong
      ? between(0.3, 0.7)
      : isFirst
        ? between(0.6, 1.2)
        : between(0.7, 2));

  const pins: Pin[] = [
    { x: between(2.6, 4), y: between(1.1, 2), turn: between(-52, -16) },
    { x: between(92.5, 94), y: between(1, 1.9), turn: between(12, 48) },
  ];
  // Whoever did it was not sure the first one held. Only where the paper under it is blank.
  if (!isFirst && next() < 0.45)
    pins.push({
      x: pins[right ? 1 : 0].x + between(-2, 1.6),
      y: between(3.8, 5.2),
      turn: between(-70, 70),
    });

  const under: Under[] = [];
  if (next() < 0.8 || isFirst)
    under.push({
      seed: seed + 1,
      at: "beside",
      side: other,
      turn: (right ? -1 : 1) * between(1.5, 5),
    });
  if (next() < 0.7)
    under.push({
      seed: seed + 2,
      at: "below",
      side: next() < 0.6 ? other : side,
      turn: between(-4, 4),
    });

  return {
    side,
    tilt,
    width: isFirst ? 1 : isLong ? between(0.96, 1) : between(0.88, 0.985),
    tuck: isFirst ? 0 : Math.round(between(38, 84)),
    fade: isFirst ? 0 : Math.round(next() ** 1.4 * 26),
    top: isFirst ? "rule" : TOPS[Math.floor(next() * TOPS.length)],
    flipped: !isFirst && !isLong && next() < 0.45,
    ear: !isFirst && next() < 0.34,
    creases: { x: between(46, 54), y: between(38, 64) },
    stampTurn: next() < 0.75 ? between(-7, -2.5) : between(2, 4.5),
    pins,
    under,
  };
}
