import { matchPath, useLocation } from "react-router";
import { placeOf } from "./places";
import { isDay } from "./words";

/** The parts of an address in Congress, or null on any other page. */
export function useCongress() {
  const { pathname, search } = useLocation();
  if (pathname !== "/congress" && !pathname.startsWith("/congress/"))
    return null;
  const tab = matchPath("/congress/:state/:key/:who", pathname)?.params;
  const page = matchPath("/congress/:state/:day?", pathname)?.params;
  const onSheet = page?.day === "votes";
  const day = !tab && !onSheet && isDay(page?.day) ? page.day : undefined;
  return {
    place: placeOf(tab?.state ?? page?.state),
    onSheet,
    day,
    /** An address with a day in it that is not one gets the state and nothing under it. */
    lost: !tab && !onSheet && page?.day !== undefined && !day,
    key: tab?.key,
    who: tab?.who ?? new URLSearchParams(search).get("member") ?? undefined,
  };
}
export type Congress = NonNullable<ReturnType<typeof useCongress>>;
