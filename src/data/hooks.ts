// Everything the pages know about the world comes through these hooks. `undefined` means it is still
// on its way; `null` means it does not exist. The bodies read a fixture for now: swapping them for
// Convex queries changes nothing outside this folder.
import { useCallback } from "react";
import type {
  PoleSummary,
  PoleView,
  TabPage,
  TornCounts,
} from "../../convex/views";
import { persisted } from "../lib/persisted";
import { poles, street, tabPages } from "./fixture";
import { rulebook } from "./rulebook.fixture";
import type { Flag, FlagReply, Rulebook, Score, WaitingMeeting } from "./types";

/** Every pole on the street, the one to show first at the front. */
export function useStreet(): PoleSummary[] | undefined {
  return street;
}

/** One meeting and all of its flyers. */
export function usePole(key: string): PoleView | null | undefined {
  return poles.find((pole) => pole.meeting.key === key) ?? null;
}

const NOTHING_TORN: TornCounts = { total: 0, flyers: {}, tabs: {} };

/** How many tabs visitors have torn from a pole, live. Apart from the pole, so that a tear is a small update. */
export function useTornCounts(_key: string): TornCounts | undefined {
  return NOTHING_TORN;
}

/** How many people are looking at this pole right now. */
export function usePeopleHere(_key: string): number | undefined {
  return undefined;
}

/** One tab, with the flyer and meeting it belongs to. */
export function useTab(id: string): TabPage | null | undefined {
  return tabPages.get(id) ?? null;
}

/** Tells the backend that this visitor tore a tab, for the counts everyone sees. */
export function useTear(): (tabId: string) => void {
  return useCallback(() => {}, []);
}

/** Says that something on a flyer or a tab is wrong. */
export function useFlag(): (flag: Flag) => Promise<FlagReply> {
  return useCallback(async () => ({ ok: true, why: null }), []);
}

type Ask = { town: string; note?: string };
const isAsks = (value: unknown): value is Ask[] =>
  Array.isArray(value) &&
  value.every((ask: unknown) => typeof (ask as Ask | null)?.town === "string");
const asks = persisted<Ask[]>("take-one/asks", [], isAsks);

/** How many towns have been asked for, and a way to ask for one more. */
export function useAsk(): {
  count: number | undefined;
  ask: (town: string, note?: string) => Promise<void>;
} {
  const saved = asks.use();
  const ask = useCallback(
    async (town: string, note?: string) =>
      asks.set([...asks.get(), { town, note }]),
    [],
  );
  return { count: saved.length, ask };
}

/** Meetings that have happened and whose recordings nobody has brought yet. */
export function useWaiting(): WaitingMeeting[] | undefined {
  return undefined;
}

/** The rules a flyer lives by, and how many flyers are at each stage. */
export function useRulebook(): Rulebook | undefined {
  return rulebook;
}

/** The measured result against the clerks' records, once there is one. */
export function useScore(): Score | undefined {
  return undefined;
}
