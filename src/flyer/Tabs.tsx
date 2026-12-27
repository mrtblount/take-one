import type { ReactNode } from "react";
import { partsOf } from "../lib/format";
import { Cue } from "./Cue";

/** The most tabs that fit side by side on a phone, and on a wider sheet, and still take a thumb. */
const PER_ROW = { narrow: 8, wide: 15 };
/** From here on there are so many that they are cut narrower, or the flyer would be all tabs. */
const MANY = 31;
const PER_ROW_OF_MANY = { narrow: 9, wide: 17 };

const columns = (tabs: number, most: number) =>
  Math.ceil(tabs / Math.ceil(tabs / most));

/** How many tabs there are side by side, on a phone and on a wider sheet. */
export const across = (tabs: number) => {
  const most = tabs < MANY ? PER_ROW : PER_ROW_OF_MANY;
  return { narrow: columns(tabs, most.narrow), wide: columns(tabs, most.wide) };
};

/** Where a tab is across the sheet: -1 at the left edge, 0 in the middle, 1 at the right. */
const place = (i: number, across: number) =>
  (((i + 0.5) / across) * 2 - 1).toFixed(2);

/** The side of a tab with more pole beside it. */
const roomier = (i: number, across: number) =>
  (i + 0.5) / across > 0.45 ? "left" : "right";

/** Near enough to the middle for a note to go on the other side of the arrow from its words. */
const nearMiddle = (i: number, across: number) =>
  (i + 0.5) / across > 0.45 && (i + 0.5) / across < 0.7;

type Props = {
  tabs: { id: string; lastName: string; tab: ReactNode }[];
  /** The tab the hand-lettered cue points at, and what it says. */
  cue?: { tabId: string; words: string; note?: ReactNode };
};

/** The hand-cut row of tabs along the bottom of a flyer. A big council takes two rows on a phone. */
export function Tabs({ tabs, cue }: Props) {
  const { narrow, wide } = across(tabs.length);
  // The strips are cut long enough for the longest name to be read across a street.
  const longest = Math.max(
    ...tabs.flatMap(({ lastName }) =>
      partsOf(lastName).map((part) => part.length),
    ),
  );
  return (
    <ul
      className="fringe"
      data-many={tabs.length >= MANY || undefined}
      style={{ "--narrow": narrow, "--wide": wide, "--longest": longest }}
    >
      {tabs.map(({ id, tab }, i) => (
        <li
          key={id}
          style={{
            "--i": i,
            "--at": place(i % wide, wide),
            "--at-narrow": place(i % narrow, narrow),
          }}
        >
          {tab}
          {cue?.tabId === id && (
            <Cue
              narrow={roomier(i % narrow, narrow)}
              wide={roomier(i % wide, wide)}
              apart={nearMiddle(i % wide, wide)}
              note={cue.note}
            >
              {cue.words}
            </Cue>
          )}
        </li>
      ))}
    </ul>
  );
}
