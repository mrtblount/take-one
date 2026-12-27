import { matchPath, useLocation } from "react-router";
import type { FlyerView, PoleSummary, TabPage } from "../../convex/views";
import { useCongress, type Congress } from "../congress/address";
import { useMyState } from "../congress/data";
import { placeOf, type Place } from "../congress/places";
import { usePole, useTab, useTowns } from "../data/hooks";
import { meetingsOf, type Town } from "../data/towns";
import { COUNCIL, WASHINGTON } from "../street/street";

/**
 * Where the reader is, from the widest part to the narrowest: a state, the body that votes there, one
 * of its meetings, one decision, one member's vote. A part the page has not got to is undefined.
 */
export type Address = {
  /** The state this page is in. Null on a page that is in none, and undefined until it is known. */
  place: Place | null | undefined;
  /** The street seen from here: this page's own state's or, on a page in none, the one last walked. */
  street: Place | null | undefined;
  /** Which of the poles on that street is up close here. */
  standsHere: string | undefined;
  /** What the sign on that pole says. */
  sign: { name: string; state: string; body: string } | undefined;
  /** The parts below Congress, on Congress's pages. */
  congress: Congress | null;
  towns: Town[] | undefined;
  town: Town | undefined;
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
  const mine = useMyState();
  const congress = useCongress();
  const state = matchPath("/state/:state", pathname)?.params.state;
  const poleKey = matchPath("/pole/:key", pathname)?.params.key;
  const tabId = matchPath("/tab/:id", pathname)?.params.id;
  const sheetOf = matchPath("/votes/:city", pathname)?.params.city;
  const tab = useTab(tabId);

  const key = poleKey ?? tab?.meeting.key;
  const has = (town: Town) =>
    sheetOf
      ? town.city.slug === sheetOf
      : meetingsOf(town).some((meeting) => meeting.key === key);
  const town = towns?.find(has);
  const meeting = sheetOf
    ? undefined
    : town && meetingsOf(town).find((candidate) => candidate.key === key);
  const pole = usePole(meeting?.key ?? town?.pole.key);

  const city = tab?.city ?? town?.city;
  const waiting = tabId
    ? tab === undefined
    : (poleKey ?? sheetOf) !== undefined && towns === undefined;
  const place = congress
    ? congress.place
    : waiting
      ? undefined
      : placeOf(state ?? city?.state);

  return {
    place,
    // The landing page is for choosing a state, so it shows the way to all of them.
    street: place === null && pathname !== "/" ? mine : place,
    standsHere: congress?.place ? "congress" : city?.slug,
    sign: congress?.place
      ? WASHINGTON
      : city && {
          name: city.name,
          state: city.state,
          body: tab?.city.body ?? pole?.city.body ?? COUNCIL,
        },
    congress,
    towns,
    town,
    meeting,
    decisions: pole?.flyers,
    tab: tab ?? undefined,
    onSheet: congress ? congress.onSheet : sheetOf !== undefined,
    member: sheetOf && (new URLSearchParams(search).get("member") ?? undefined),
  };
}
