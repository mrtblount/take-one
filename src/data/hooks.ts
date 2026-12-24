// Everything the pages know about the world comes through these hooks. `undefined` means it is still
// on its way; `null` means it does not exist. Each one is a live Convex query or a mutation: when a
// flyer is posted, a tab is torn or someone walks up to a pole, every open page hears about it.
import usePresence from "@convex-dev/presence/react";
import { useMutation, useQuery } from "convex/react";
import { useCallback } from "react";
import { api } from "../../convex/_generated/api";
import type { PoleSummary, PoleView, Rulebook, Score, TabPage, TornCounts, WaitingMeeting } from "../../convex/views";
import { persisted } from "../lib/persisted";
import type { Flag, FlagReply } from "./types";

// A visitor is an id this browser makes up for itself. It is only used to count them once: once per
// tab they tear, once at a pole, once per town they ask for. There are no accounts.
const isVisitor = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value);
const visitorId = persisted<string>("take-one/visitor", "", isVisitor);
if (!visitorId.get()) visitorId.set(crypto.randomUUID());
const visitor = () => visitorId.get();

/** Every pole on the street, the one to show first at the front. */
export function useStreet(): PoleSummary[] | undefined {
  return useQuery(api.poles.street, {});
}

/** One meeting and all of its flyers. */
export function usePole(key: string): PoleView | null | undefined {
  return useQuery(api.poles.pole, { key });
}

/** How many tabs visitors have torn from a pole, live. Apart from the pole, so that a tear is a small update. */
export function useTornCounts(key: string): TornCounts | undefined {
  return useQuery(api.counts.onPole, { key });
}

/** How many people are looking at this pole right now. */
export function usePeopleHere(key: string): number | undefined {
  const present = usePresence(api.presence, key, visitor());
  return present?.filter((person) => person.online).length;
}

/** One tab, with the flyer and meeting it belongs to. */
export function useTab(id: string): TabPage | null | undefined {
  return useQuery(api.poles.tab, { id });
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
