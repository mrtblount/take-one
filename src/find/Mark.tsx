import { useEffect, useState } from "react";
import { useLocation } from "react-router";

/** Long enough to be drawn, seen and faded. The stylesheet's animation runs for the same time. */
const SHOWN_MS = 8000;

/** Links that have been pointed out already. Going back to one is not following it again. */
const shown = new Set<string>();

/**
 * A loop of marker round a headline, for a flyer that a link pointed at: somebody showing the reader
 * which one they meant. It is drawn, it stays long enough to be seen, and it goes. `id` is the anchor.
 */
export function Mark({ id }: { id: string }) {
  const { hash, key } = useLocation();
  // Keyed, so that following the same link again draws it again.
  return hash === `#${id}` && <Loop key={key} link={key} />;
}

/** Written over the flyer that the page's own address names, for as long as it does. */
export function ThisOne({ id }: { id: string }) {
  const { hash } = useLocation();
  return (
    hash === `#${id}` && (
      <p className="this-one">
        this one
        <svg aria-hidden viewBox="0 0 40 60">
          <path d="M30 4C12 14 12 34 19 54" />
          <path d="M5 40C10 45 14 50 19 55C22 49 26 43 32 38" />
        </svg>
      </p>
    )
  );
}

function Loop({ link }: { link: string }) {
  const [gone, setGone] = useState(() => shown.has(link));
  useEffect(() => {
    const timer = setTimeout(() => {
      shown.add(link);
      setGone(true);
    }, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [link]);
  return (
    !gone && (
      <svg
        aria-hidden
        className="mark"
        viewBox="0 0 400 160"
        preserveAspectRatio="none"
      >
        <path
          pathLength="1"
          d="M46 26C130 2 300 -4 372 26C414 46 402 128 330 146C230 168 74 164 24 130C-14 102 4 38 70 18C104 8 150 4 196 6"
        />
      </svg>
    )
  );
}
