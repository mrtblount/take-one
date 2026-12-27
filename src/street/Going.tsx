import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";
import { useNewestDay } from "../congress/data";
import { useAddress } from "../signs/useAddress";
import { polesOn, standsAt } from "./street";
import { wayTo, type Spot } from "./way";

/**
 * Tells the stylesheet which way the visitor just went, while the browser is still holding the old page
 * up (src/styles/going.css). It draws nothing. It has to be the last thing in the frame, so that by the
 * time it runs the new page is where it will be.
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
  return null;
}
