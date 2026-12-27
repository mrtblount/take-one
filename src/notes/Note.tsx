import { useState, type ReactNode } from "react";
import { putNotesAway, putNotesUp, useNotes } from "./notes";

// Where each arrow goes from its words. Drawn by the same hand as the one that says "take one".
const ARROWS = {
  right: {
    box: "0 0 74 40",
    d: ["M4 30C22 12 44 10 68 17", "M52 5C58 9 63 13 69 17C64 22 59 28 55 35"],
  },
  down: {
    box: "0 0 40 60",
    d: ["M30 4C12 14 12 34 19 54", "M5 40C10 45 14 50 19 55C22 49 26 43 32 38"],
  },
  left: {
    box: "0 0 50 40",
    d: ["M45 10C32 6 18 12 7 26", "M10 9C9 15 7 21 6 27C12 27 18 28 24 30"],
  },
};

type Props = {
  children: ReactNode;
  /** The part it names, which is also where the stylesheet puts it. */
  of: "flyer" | "tab" | "meeting" | "town";
  points?: keyof typeof ARROWS;
  /** Where it goes when a wide screen and a phone have different places for it. */
  on?: "wide" | "narrow";
};

/** One note, and an arrow to what it names. Everything it says is also said in type beside the pole. */
export function Note({ children, of, points, on }: Props) {
  const arrow = points && ARROWS[points];
  const up = useNotes();
  // It leaves as a tab is torn. Nothing may move under the hand that is tearing, so its place is kept
  // until the page is turned.
  const [hasBeenUp, setHasBeenUp] = useState(up);
  if (up && !hasBeenUp) setHasBeenUp(true);
  if (!up && !hasBeenUp) return null;
  return (
    <span
      aria-hidden
      className="note"
      data-of={of}
      data-on={on}
      data-gone={!up || undefined}
    >
      <span>{children}</span>
      {arrow && (
        <svg viewBox={arrow.box} data-points={points}>
          {arrow.d.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      )}
    </span>
  );
}

/** Puts the notes away, and brings them back. */
export function NotesSwitch() {
  const up = useNotes();
  return (
    <button
      type="button"
      className="notes-switch"
      onClick={up ? putNotesAway : putNotesUp}
    >
      {up ? "Hide the notes" : "Show the notes"}
    </button>
  );
}
