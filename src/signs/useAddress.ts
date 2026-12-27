import { matchPath, useLocation } from "react-router";
import type { FlyerView, PoleSummary, TabPage } from "../../convex/views";
import { usePole, useTab, useTowns } from "../data/hooks";
import { meetingsOf, type Town } from "../data/towns";

/**
 * Where the reader is, from the widest part to the narrowest: a place, the body that votes for it, one
 * of its meetings, one decision, one member's vote. A part the page has not got to is undefined. The
 * parts are the same for a statehouse or for Congress: only what is written on them would change.
 */
export type Address = {
  towns: Town[] | undefined;
  town: Town | undefined;
  /** "City Council" */
  body: string | undefined;
  meeting: PoleSummary | undefined;
  /** This meeting's decisions, in the order they hang. */
  decisions: FlyerView[] | undefined;
  /** One tab, on its own page: whose vote it is, and on what. */
  tab: TabPage | undefined;
  /** On the sheet of every vote: all of a council's meetings at once. */
  onSheet: boolean;
  /** The member that sheet is narrowed to, by slug. */
  member: string | undefined;
};

/** Reads the address off the page's own URL, so that no page has to say it twice. */
export function useAddress(): Address {
  const { pathname, search } = useLocation();
  const towns = useTowns();
  const poleKey = matchPath("/pole/:key", pathname)?.params.key;
  const tabId = matchPath("/tab/:id", pathname)?.params.id;
  const sheetOf = matchPath("/votes/:city", pathname)?.params.city;
  const tab = useTab(tabId) ?? undefined;

  const key = poleKey ?? tab?.meeting.key;
  const has = (town: Town) =>
    sheetOf
      ? town.city.slug === sheetOf
      : meetingsOf(town).some((meeting) => meeting.key === key);
  const town = pathname === "/" ? towns?.[0] : towns?.find(has);
  const meeting = sheetOf
    ? undefined
    : pathname === "/"
      ? town?.pole
      : town && meetingsOf(town).find((candidate) => candidate.key === key);
  const pole = usePole(meeting?.key ?? town?.pole.key);

  return {
    towns,
    town,
    body: pole?.city.body,
    meeting,
    decisions: pole?.flyers,
    tab,
    onSheet: sheetOf !== undefined,
    member: sheetOf && (new URLSearchParams(search).get("member") ?? undefined),
  };
}
