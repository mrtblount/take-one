import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";
import { useNewestDay } from "../congress/data";
import { useAddress } from "../signs/useAddress";
import { HELD_AT_MOST, letGo, startsEarly, whenDrawing } from "./held";
import { polesOn, standsAt } from "./street";
import { wayTo, type Spot } from "./way";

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
  // In a browser that starts its clock early (held.ts), a move is held at its first frame so that it is
  // seen from its beginning. The stylesheet holds it, and it is let go by playing each animation. The word
  // that held it is taken off the page later, when nothing is moving: taking it off at once made a long
  // frame of its own in Safari.
  useLayoutEffect(() => {
    if (!startsEarly()) return;
    const root = document.documentElement;
    root.dataset.held = "";
    const stop = whenDrawing(
      () => letGo(moving()),
      () => moving().length > 0,
    );
    // Whatever becomes of the frames, a move is never left held.
    const atMost = setTimeout(() => {
      stop();
      letGo(moving());
      delete root.dataset.held;
    }, HELD_AT_MOST * 2);
    return () => {
      stop();
      clearTimeout(atMost);
      letGo(moving());
    };
  }, [key]);
  return null;
}
