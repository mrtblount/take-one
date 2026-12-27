import { useMemo } from "react";
import type { Paper, Vote } from "../../convex/views";
import { idOf, type MemberTab } from "../congress/tab";
import { headlineOf, markFor, paperOf, wordFor } from "../congress/words";
import { voteWord, type VoicedPage } from "../flyer/votes";
import { persisted } from "../lib/persisted";
import { without } from "./back";

/** What a torn tab has printed on it. The sound and the words are fetched again when it is played. */
export type Torn = {
  id: string;
  name: string;
  lastName: string;
  vote: Vote;
  word: string;
  paper: Paper;
  headline: string;
  /** Where it came from, for a tab off Congress's pole. It has a page of its own and no voice. */
  congress?: { state: string; key: string; who: string };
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

export function putMemberInPocket(tab: MemberTab): void {
  const id = idOf(tab);
  if (pocket.get().some((torn) => torn.id === id)) return;
  const { place, rollCall, ballot } = tab;
  const { name, lastName, vote, who } = ballot;
  pocket.set([
    ...pocket.get(),
    {
      id,
      name,
      lastName,
      vote: markFor(vote),
      word: wordFor(vote),
      paper: paperOf(rollCall),
      headline: headlineOf(rollCall),
      congress: { state: place.code, key: rollCall.key, who },
    },
  ]);
}

/** The tabs go back on their flyers. */
export const putBack = (ids: string[]): void =>
  pocket.set(without(pocket.get(), ids));
