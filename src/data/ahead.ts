// Asking ahead. A move to a pole is only seen whole if what hangs on the pole is here when the move begins.
// So the router waits for that before it goes (src/App.tsx), and a press on the way there asks for it early
// (useAskAhead in hooks.ts). Nothing in here touches the page; tests/ahead.test.ts covers it.
import type { FunctionReference } from "convex/server";
import type { Value } from "convex/values";
import { matchPath } from "react-router";
import { api } from "../../convex/_generated/api";
import { stretchOf } from "../congress/asked";
import { placeOf } from "../congress/places";
import { endOf, isDay } from "../congress/words";

/**
 * The longest a move waits for what it is going to show, in milliseconds. Most answers are here within a
 * tenth of a second. On a slow line the move still starts, with the pole bare, and the paper comes on
 * after it (src/styles/going.css). Much longer than this, and a press that nothing has answered looks like
 * one that was not felt.
 */
export const WAIT = 600;
/** How long an answer that was asked for ahead is kept for the page that wanted it. */
export const HELD = 30_000;

/** One question to the backend. */
export type Asked = {
  query: FunctionReference<"query">;
  args: Record<string, Value>;
};

/** As much of the backend as asking ahead needs. */
export type Asks = {
  watchQuery: (
    query: FunctionReference<"query">,
    args: Record<string, Value>,
  ) => {
    onUpdate: (callback: () => void) => () => void;
    localQueryResult: () => unknown;
  };
};

/**
 * What a page shows first, by its address: the questions it cannot be drawn without. A pole's is the meeting
 * on it, and Washington's is that day's roll calls. A page that is drawn at once asks for nothing here.
 */
export function shownFirstAt(pathname: string): Asked[] {
  const key = matchPath("/pole/:key", pathname)?.params.key;
  if (key) return [{ query: api.poles.pole, args: { key } }];
  const congress = matchPath("/congress/:state/:day?", pathname)?.params;
  const place = placeOf(congress?.state);
  if (!place) return [];
  if (congress?.day === undefined) return [stretchOf(place.code)];
  return isDay(congress.day)
    ? [stretchOf(place.code, endOf(congress.day))]
    : [];
}

type Waiting = {
  /** How long to wait at most. Nothing at all asks without waiting. */
  limit?: number;
  /** Whoever wanted it has gone somewhere else. */
  signal?: AbortSignal;
};

/**
 * Asks for all of it now, and is over when all of it is here, or at the limit, whichever comes first. What
 * was asked for stays asked for a while after, so the page that wanted it finds it already here.
 */
export function whenHere(
  backend: Asks,
  asked: Asked[],
  { limit = WAIT, signal }: Waiting = {},
): Promise<null> {
  if (!asked.length) return Promise.resolve(null);
  return new Promise((over) => {
    const watches = asked.map(({ query, args }) =>
      backend.watchQuery(query, args),
    );
    const isHere = () =>
      watches.every((watch) => {
        try {
          return watch.localQueryResult() !== undefined;
        } catch {
          // An answer that is an error is still an answer. The page says what went wrong.
          return true;
        }
      });
    const atLimit = setTimeout(() => done(), Math.max(0, limit));
    const done = () => {
      clearTimeout(atLimit);
      signal?.removeEventListener("abort", done);
      over(null);
    };
    const look = () => {
      if (isHere()) done();
    };
    const letGo = watches.map((watch) => watch.onUpdate(look));
    setTimeout(() => letGo.forEach((stop) => stop()), HELD);
    signal?.addEventListener("abort", done);
    if (limit <= 0 || signal?.aborted) done();
    else look();
  });
}

/** Asks for what a page shows first, without waiting for it. */
export function askAhead(backend: Asks, pathname: string) {
  void whenHere(backend, shownFirstAt(pathname), { limit: 0 });
}
