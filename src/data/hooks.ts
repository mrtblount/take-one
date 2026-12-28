// Everything the pages know about the world comes through these hooks. `undefined` means it is still
// on its way; `null` means it does not exist. Each one is a live Convex query or a mutation: when a
// flyer is posted, a tab is torn or someone walks up to a pole, every open page hears about it.
//
// Poles, tabs and the street are "kept": their live queries stay open for a few minutes after a reader
// turns the page. Going back to a long pole shows it at once, at the flyer they left, and still live.
import usePresence from "@convex-dev/presence/react";
import { useQueries as useKeptQueries, useQuery as useKeptQuery } from "convex-helpers/react/cache";
import { useConvex, useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo } from "react";
import { api } from "../../convex/_generated/api";
import type { FoundFlyer, PoleSummary, PoleView, Rulebook, Score, TabPage, TornCounts, WaitingMeeting } from "../../convex/views";
import { announcedOn } from "../flyer/votes";
import { persisted } from "../lib/persisted";
import { askAhead } from "./ahead";
import { townsOn, type Town } from "./towns";
import type { Flag, FlagReply } from "./types";

// A visitor is an id this browser makes up for itself. It is only used to count them once: once per
// tab they tear, once at a pole, once per town they ask for. There are no accounts.
const isVisitor = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value);
const visitorId = persisted<string>("take-one/visitor", "", isVisitor);
if (!visitorId.get()) visitorId.set(crypto.randomUUID());
const visitor = () => visitorId.get();

/** Every meeting on the street: the finished ones, newest first, and then any being put up right now. */
export function useStreet(): PoleSummary[] | undefined {
  return useKeptQuery(api.poles.street, {});
}

/** The same meetings by city, since a city has one pole. The one to show first is at the front. */
export function useTowns(): Town[] | undefined {
  const street = useStreet();
  return useMemo(() => street && townsOn(street), [street]);
}

/** One meeting and all of its flyers. Without a key there is nothing to look for, and it stays undefined. */
export function usePole(key: string | undefined): PoleView | null | undefined {
  return useKeptQuery(api.poles.pole, key === undefined ? "skip" : { key });
}

/**
 * A press on the way to a pole asks for what hangs there before the press is over, so that the move that
 * follows seldom has to wait for it (ahead.ts). Every link on the page is listened to at once.
 */
export function useAskAhead() {
  const convex = useConvex();
  useEffect(() => {
    const ask = (event: PointerEvent) => {
      // A finger that comes down may only be about to scroll.
      if (event.pointerType === "touch" || event.button !== 0) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link instanceof HTMLAnchorElement && link.origin === location.origin) askAhead(convex, link.pathname);
    };
    document.addEventListener("pointerdown", ask, { capture: true, passive: true });
    return () => document.removeEventListener("pointerdown", ask, { capture: true });
  }, [convex]);
}

/** Several meetings with all of their flyers: the ones that are here so far, and whether that is all of them. */
export function usePoles(keys: string[]): { poles: PoleView[]; here: boolean } {
  const all = keys.join(" ");
  const wanted = useMemo(
    () => Object.fromEntries(all.split(" ").flatMap((key) => (key ? [[key, { query: api.poles.pole, args: { key } }]] : []))),
    [all],
  );
  const answers = useKeptQueries(wanted) as Record<string, PoleView | null | undefined | Error>;
  return useMemo(() => {
    const known = all.split(" ").flatMap((key) => (key ? [answers[key]] : []));
    return {
      poles: known.filter((pole): pole is PoleView => !!pole && !(pole instanceof Error)),
      here: known.every((pole) => pole !== undefined),
    };
  }, [all, answers]);
}

/** The count the clerk read out for one flyer, such as "12 ayes". Null when none was made out, undefined until it is known. */
export function useAnnounced(key: string, flyerId: string): string | null | undefined {
  // A tab's own page does not carry it. The pole does, and it is where most readers of a tab go next.
  const pole = usePole(key);
  const flyer = pole?.flyers.find(({ id }) => id === flyerId);
  return pole && flyer && announcedOn(flyer, pole.city);
}

/**
 * The file number of the bill a tab is about, once it is known. Null for a tab off several items that
 * passed together: they have a number each, and the tab does not say which one it is.
 */
export function useFile({ meeting, flyer }: TabPage): string | null {
  const whole = usePole(meeting.key)?.flyers.find(({ id }) => id === flyer.id);
  return whole && !whole.together ? whole.fileNumber : null;
}

/** Fewer letters than this find everything, which is to say nothing. */
export const SHORTEST_SEARCH = 2;

/** The flyers, on any pole, that have these words on them. Words that are too short are not looked for. */
export function useSearch(text: string): FoundFlyer[] | undefined {
  const wanted = text.trim();
  return useQuery(api.poles.search, wanted.length < SHORTEST_SEARCH ? "skip" : { text: wanted });
}

/** How many tabs visitors have torn from a pole, live. Apart from the pole, so that a tear is a small update. */
export function useTornCounts(key: string): TornCounts | undefined {
  return useKeptQuery(api.counts.onPole, { key });
}

/** How many people are looking at this pole right now. */
export function usePeopleHere(key: string): number | undefined {
  const present = usePresence(api.presence, key, visitor());
  return present?.filter((person) => person.online).length;
}

/** One tab, with the flyer and meeting it belongs to. */
export function useTab(id: string | undefined): TabPage | null | undefined {
  return useKeptQuery(api.poles.tab, id === undefined ? "skip" : { id });
}

/** Tells the backend that this visitor tore a tab, for the counts everyone sees. */
export function useTear(): (tabId: string) => void {
  const tear = useMutation(api.counts.tear);
  return useCallback(
    (tabId: string) => {
      // The tab is already in the visitor's hand. If the count cannot be told, nothing on the page changes.
      tear({ tabId, visitor: visitor() }).catch(() => {});
    },
    [tear],
  );
}

/** Says that something on a flyer or a tab is wrong. */
export function useFlag(): (flag: Flag) => Promise<FlagReply> {
  const flag = useMutation(api.tabs.flag);
  return useCallback((input: Flag) => flag({ ...input, visitor: visitor() }), [flag]);
}

/** How many towns have been asked for, and a way to ask for one more. */
export function useAsk(): {
  count: number | undefined;
  ask: (town: string, note?: string) => Promise<void>;
} {
  const asked = useQuery(api.towns.asked, {});
  const send = useMutation(api.towns.ask);
  const ask = useCallback(
    async (town: string, note?: string) => {
      const reply = await send({ town, note, visitor: visitor() });
      if (!reply.ok) throw new Error(reply.why ?? "That did not go through.");
    },
    [send],
  );
  return { count: asked?.towns, ask };
}

/** Meetings that have happened and whose recordings nobody has brought yet. */
export function useWaiting(): WaitingMeeting[] | undefined {
  return useQuery(api.poles.waiting, {});
}

/** The rules a flyer lives by, and how many flyers are at each stage. */
export function useRulebook(): Rulebook | undefined {
  return useQuery(api.poles.rules, {}) ?? undefined;
}

/** The measured result against the clerks' records, once there is one. */
export function useScore(): Score | undefined {
  return useQuery(api.poles.scorecard, {}) ?? undefined;
}
