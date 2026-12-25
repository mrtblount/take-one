import type { FlyerView, PoleView, TabPage, TabView } from "../../convex/views";

/** A tab together with the flyer and the meeting it hangs on. */
export function pageOf(
  { city, meeting }: PoleView,
  flyer: FlyerView,
  tab: TabView,
): TabPage {
  const { id, fileNumber, headline, gist, paper, outcome } = flyer;
  return {
    tab,
    flyer: { id, fileNumber, headline, gist, paper, outcome },
    city,
    meeting,
  };
}
