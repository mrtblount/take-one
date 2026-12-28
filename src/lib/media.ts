import { useCallback, useSyncExternalStore } from "react";

/** Whether a media query matches, kept up to date. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
  );
}

/** A phone, upright or on its side: the screens that src/styles/phone.css sets the first flyer closer for. */
export const SMALL_SCREEN =
  "(width < 48rem), (width < 900px) and (height < 500px)";

/** For code that animates: true when the visitor has asked for less movement. */
export const prefersStillness = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
