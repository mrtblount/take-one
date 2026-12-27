// Where a scrap of paper goes beside the thing it is about, so that all of it stays in the window.

export type Side = "left" | "right";
type Box = { left: number; right: number; top: number; bottom: number };
type Size = { width: number; height: number };

/** Kept between the paper and what it is about, and between it and the edge of the window. */
const GAP = 12;
const EDGE = 8;

const within = (at: number, size: number, room: number) =>
  Math.max(EDGE, Math.min(at, room - size - EDGE));

/**
 * On the side that was asked for, or else on the other one. A narrow window has room on neither, so there
 * it goes under the thing, or over it. It never covers what it is about unless the window is tiny.
 */
export function placeOfTip(
  thing: Box,
  tip: Size,
  window: Size,
  side: Side,
): { left: number; top: number } {
  const at = {
    right: thing.right + GAP,
    left: thing.left - GAP - tip.width,
  };
  const fits = (left: number) =>
    left >= EDGE && left + tip.width <= window.width - EDGE;
  const other = side === "left" ? "right" : "left";
  const beside = [at[side], at[other]].find(fits);
  // Beside it, the top of the paper is level with the top of the thing.
  if (beside !== undefined)
    return {
      left: beside,
      top: within(thing.top - 6, tip.height, window.height),
    };
  const under = thing.bottom + GAP;
  const over = thing.top - GAP - tip.height;
  return {
    left: within(thing.left, tip.width, window.width),
    top:
      under + tip.height <= window.height - EDGE || over < EDGE
        ? within(under, tip.height, window.height)
        : over,
  };
}
