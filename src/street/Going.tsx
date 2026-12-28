import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";
import { useNewestDay } from "../congress/data";
import { persisted } from "../lib/persisted";
import { useAddress } from "../signs/useAddress";
import { polesOn, standsAt } from "./street";
import { wayTo, type Spot } from "./way";

/** How many frames a move's animations are looked for before it is taken that nothing is going to move. */
const LOOKS = 6;
/**
 * Two frames no further apart than this, in milliseconds, and the browser is drawing at its own pace again.
 * It is more than a frame at 30 a second, which is all a phone saving its battery draws.
 */
const FLOWING = 50;
/** The longest a move is held at its first frame, in milliseconds. */
const HELD_AT_MOST = 600;

/**
 * Whether this browser starts the clock of a move as the move is made, and not with the frame that first
 * shows it. Safari does. The first frame of a move takes a while to draw (a pole has a dozen flyers on it),
 * so in about half of Safari's moves the paper was well on its way, or all but there, before anything was
 * seen. Such a browser's moves are held at their first frame (src/styles/going.css) until it is drawing
 * again. Chrome starts the clock as the frame is shown, and is left alone.
 *
 * Which kind a browser is shows in the first move it makes: its animations are met already started, where
 * Chrome's are met not started yet. That is kept in the browser, so the first move of a later visit is held too.
 */
const startsEarly = persisted<boolean>(
  "take-one/moves-start-early",
  false,
  (value): value is boolean => typeof value === "boolean",
);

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
  // A move is seen from its beginning (see `startsEarly`). The stylesheet holds it, and it is let go by
  // playing each animation. The word that held it is taken off the page later, when nothing is moving:
  // taking it off at once made a long frame of its own in Safari.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const isHeld = startsEarly.get();
    if (isHeld) root.dataset.held = "";
    const letGo = () => moving().forEach((animation) => animation.play());
    const began = performance.now();
    let before = began;
    let looks = 0;
    let next = requestAnimationFrame(function look() {
      const now = performance.now();
      const isFlowing = now - before <= FLOWING;
      before = now;
      const met = moving();
      if (!met.length) {
        if (++looks < LOOKS) next = requestAnimationFrame(look);
      } else if (!isHeld) {
        if (met.some(({ startTime }) => startTime !== null))
          startsEarly.set(true);
      } else if (isFlowing || now - began > HELD_AT_MOST) letGo();
      else next = requestAnimationFrame(look);
    });
    // Whatever becomes of the frames, a move is never left held.
    const atMost = setTimeout(() => {
      letGo();
      delete root.dataset.held;
    }, HELD_AT_MOST * 2);
    return () => {
      cancelAnimationFrame(next);
      clearTimeout(atMost);
      letGo();
    };
  }, [key]);
  return null;
}
