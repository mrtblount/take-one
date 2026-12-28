import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";
import { useNewestDay } from "../congress/data";
import { useAddress } from "../signs/useAddress";
import { polesOn, standsAt } from "./street";
import { wayTo, type Spot } from "./way";

/** How many frames a move's animations are looked for before it is taken that nothing is going to move. */
const LOOKS = 6;
/** A move that is further along than this when it is first met, in milliseconds, is begun again. Less is one frame. */
const LATE = 20;

/** The animations of the pictures the browser is holding up, while a move is being shown. */
const moving = () =>
  document
    .getAnimations()
    .filter(
      ({ effect }) =>
        effect instanceof KeyframeEffect &&
        effect.pseudoElement?.startsWith("::view-transition"),
    );

/**
 * Tells the stylesheet which way the visitor just went, while the browser is still holding the old page
 * up (src/styles/going.css), and sees that the move is shown from its beginning. It draws nothing. It has
 * to be the last thing in the frame, so that by the time it runs the new page is where it will be.
 */
export function Going() {
  const { key } = useLocation();
  const { place, standsHere, towns, meeting, tab, congress } = useAddress();
  const newest = useNewestDay();
  const isKnown = place === null || (place !== undefined && !!towns);
  const state = place?.code ?? null;
  const stands =
    place && towns ? standsAt(polesOn(place, towns), standsHere) : -1;
  const day = congress
    ? (congress.day ?? newest)
    : (meeting?.date ?? tab?.meeting.date);

  const last = useRef<Spot | null>(null);
  const was = useRef(0);
  // The old page's place is read as it is taken down, before the new one is scrolled to its own.
  useLayoutEffect(
    () => () => {
      was.current = window.scrollY;
    },
    [key],
  );
  useLayoutEffect(() => {
    if (!isKnown) return;
    const spot = { state, stands, day };
    const way = last.current && wayTo(last.current, spot);
    last.current = spot;
    if (way) document.documentElement.dataset.going = way;
    else delete document.documentElement.dataset.going;
  }, [key, isKnown, state, stands, day]);
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--scrolled",
      `${window.scrollY - was.current}px`,
    );
  }, [key]);
  // A move is seen from its beginning. Safari starts the clock of a move before it has drawn the first
  // frame of the new page, and a pole with a dozen flyers on it takes a while to draw: in about half of
  // its moves the paper was well on its way, or all but there, before anything was seen. So if a move is
  // more than a frame along the first time its animations are met, which is as that first frame is
  // done, they are put back to their start. Chrome starts the clock as the frame is shown, and is always
  // met at the start.
  useLayoutEffect(() => {
    let looks = 0;
    let next = requestAnimationFrame(function look() {
      const met = moving();
      if (!met.length) {
        if (++looks < LOOKS) next = requestAnimationFrame(look);
        return;
      }
      const along = Math.max(
        ...met.map(({ currentTime }) => Number(currentTime ?? 0)),
      );
      if (along > LATE) for (const animation of met) animation.currentTime = 0;
    });
    return () => cancelAnimationFrame(next);
  }, [key]);
  return null;
}
