import type { FlyerView, PoleView } from "../../convex/views";
import { pageOf } from "../data/pages";
import { partsOf } from "../lib/format";
import { Cue } from "./Cue";
import { BlankTab, QuietTab, Tab } from "./Tab";
import { hasVoice } from "./votes";

/** The most tabs that fit side by side on a phone, and on a wider sheet, and still take a thumb. */
const PER_ROW = { narrow: 8, wide: 15 };
const columns = (tabs: number, most: number) =>
  Math.ceil(tabs / Math.ceil(tabs / most));

/** Where a tab is across the sheet: -1 at the left edge, 0 in the middle, 1 at the right. */
const place = (i: number, across: number) =>
  (((i + 0.5) / across) * 2 - 1).toFixed(2);

/** The side of a tab with more pole beside it. */
const roomier = (i: number, across: number) =>
  (i + 0.5) / across > 0.45 ? "left" : "right";

type Props = {
  pole: PoleView;
  flyer: FlyerView;
  torn: ReadonlySet<string>;
  /** The tab the hand-lettered cue points at, and what it says. */
  cue?: { tabId: string; words: string };
};

/** The hand-cut row of tabs along the bottom of a flyer. On a phone a big council takes two rows. */
export function Fringe({ pole, flyer, torn, cue }: Props) {
  const { tabs, voteAtMs } = flyer;
  const narrow = columns(tabs.length, PER_ROW.narrow);
  const wide = columns(tabs.length, PER_ROW.wide);
  // The strips are cut long enough for the longest name to be read across a street.
  const longest = Math.max(
    ...tabs.flatMap((tab) => partsOf(tab.lastName).map((part) => part.length)),
  );
  return (
    <ul
      className="fringe"
      style={{ "--narrow": narrow, "--wide": wide, "--longest": longest }}
    >
      {tabs.map((tab, i) => {
        const page = pageOf(pole, flyer, tab);
        return (
          <li
            key={tab.id}
            style={{
              "--i": i,
              "--at": place(i, wide),
              "--at-narrow": place(i % narrow, narrow),
            }}
          >
            {hasVoice(page) ? (
              <Tab page={page} torn={torn.has(tab.id)} />
            ) : tab.state === "blank" ? (
              <BlankTab tab={tab} atMs={tab.answer?.atMs ?? voteAtMs} />
            ) : (
              <QuietTab tab={tab} />
            )}
            {cue?.tabId === tab.id && (
              <Cue
                narrow={roomier(i % narrow, narrow)}
                wide={roomier(i % wide, wide)}
                apart={
                  ((i % wide) + 0.5) / wide > 0.45 &&
                  ((i % wide) + 0.5) / wide < 0.7
                }
              >
                {cue.words}
              </Cue>
            )}
          </li>
        );
      })}
    </ul>
  );
}
