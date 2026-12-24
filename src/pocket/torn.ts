import { useMemo } from "react";
import type { Paper, Vote } from "../../convex/views";
import { voteWord, type VoicedPage } from "../flyer/votes";
import { persisted } from "../lib/persisted";

/** What a torn tab has printed on it. The sound and the words are fetched again when it is played. */
export type Torn = {
  id: string;
  name: string;
  lastName: string;
  vote: Vote;
  word: string;
  paper: Paper;
  headline: string;
};

const isPocket = (value: unknown): value is Torn[] =>
  Array.isArray(value) &&
  value.every((tab: unknown) => typeof (tab as Torn | null)?.id === "string");

const pocket = persisted<Torn[]>("take-one/pocket", [], isPocket);

/** The tabs this visitor has torn, newest last. */
export const usePocket = pocket.use;

export function useTornIds(): ReadonlySet<string> {
  const tabs = usePocket();
  return useMemo(() => new Set(tabs.map((tab) => tab.id)), [tabs]);
}

export function putInPocket({ tab, flyer }: VoicedPage): void {
  if (pocket.get().some((torn) => torn.id === tab.id)) return;
  const { id, memberName: name, lastName, vote } = tab;
  const { paper, headline } = flyer;
  pocket.set([
    ...pocket.get(),
    { id, name, lastName, vote, word: voteWord(tab), paper, headline },
  ]);
}

/** The tab goes back on its flyer. */
export function putBack(id: string): void {
  pocket.set(pocket.get().filter((torn) => torn.id !== id));
}
