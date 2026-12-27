import type { ReactNode } from "react";
import { Note } from "../notes/Note";

type Side = "left" | "right";

const COUNCIL = (
  <>
    one tab, <span className="whitespace-nowrap">one member&rsquo;s vote</span>
  </>
);

type Props = {
  children: string;
  /** Which side of the arrow the words go, so that they stay on the pole: on a phone, and on a wider sheet. */
  narrow: Side;
  wide: Side;
  /** On a wide sheet, whether there is more wood on the other side of the arrow than beyond the words. */
  apart: boolean;
  /** What a tab is, beside the words, while the first-visit notes are up. */
  note?: ReactNode;
};

/** Somebody with a paint marker, pointing at the tab to take. Decoration: the tab's own label says it all. */
export function Cue({ children, narrow, wide, apart, note = COUNCIL }: Props) {
  return (
    <span
      aria-hidden
      className="cue"
      data-narrow={narrow}
      data-wide={wide}
      data-apart={apart || undefined}
    >
      <svg className="cue-arrow" viewBox="0 0 64 74" fill="none">
        <path d="M58 68C40 70 22 58 20 34C19 24 21 16 24 8" />
        <path d="M9 23C14 18 20 12 24.500 5C28 11 33 17 39 21" />
      </svg>
      <span className="cue-words">{children}</span>
      <Note of="tab">{note}</Note>
    </span>
  );
}
