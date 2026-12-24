import type { FlyerView, PoleView, TabView } from "../../convex/views";

const length = ({ remark }: TabView) =>
  remark ? remark.endMs - remark.startMs : 0;
const longest = (tabs: TabView[]) =>
  tabs.reduce<TabView | null>(
    (a, b) => (a && length(a) >= length(b) ? a : b),
    null,
  );

/** The flyer that carries the tab to tear first. */
export function leadFlyer({
  flyers,
  takeFirst,
}: PoleView): FlyerView | undefined {
  return (
    flyers.find(({ tabs }) => tabs.some((tab) => tab.id === takeFirst)) ??
    flyers[0]
  );
}

/**
 * The tab the hand-lettered cue points at: the one the data names, or else the first with a remark,
 * or else the first there is. Once a visitor has taken one, it points at somebody who voted the
 * other way, so that they hear both sides. `torn` lists tabs in the order they were taken.
 */
export function nextToTake(
  { tabs }: FlyerView,
  torn: ReadonlySet<string>,
  takeFirst: string | null,
): TabView | null {
  const left = tabs.filter(
    (tab) => tab.state === "posted" && tab.clipUrl && !torn.has(tab.id),
  );
  const speakers = left.filter((tab) => tab.remark);
  const last = [...torn]
    .reverse()
    .find((id) => tabs.some((tab) => tab.id === id));
  if (!last)
    return (
      left.find((tab) => tab.id === takeFirst) ?? speakers[0] ?? left[0] ?? null
    );

  const heard = tabs.find((tab) => tab.id === last)?.vote;
  return (
    longest(speakers.filter((tab) => tab.vote !== heard)) ?? longest(speakers)
  );
}
