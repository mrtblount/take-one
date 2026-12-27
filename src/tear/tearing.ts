import { createContext, use } from "react";
import type { MemberTab } from "../congress/tab";
import type { VoicedPage } from "../flyer/votes";

/** Where a strip of paper was on the screen, and how far it had turned, when it came away. */
export type Place = {
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
};

/** The visitor's hand, while it still holds the strip it is tearing. Moved in place, never rendered. */
export type Hand = { x: number; y: number; down: boolean };

export type Grip = { place: Place; hand: Hand };

export type Tearing = {
  /** Takes a tab off its flyer: it plays, and it is the visitor's to keep. */
  tear: (page: VoicedPage, grip?: Grip) => void;
  /** Holds up a tab that was torn earlier and plays it again. */
  hold: (page: VoicedPage) => void;
  /** The same two for a member of Congress. There is no voice behind these, so nothing plays. */
  tearSilent: (tab: MemberTab, grip?: Grip) => void;
  holdSilent: (tab: MemberTab) => void;
  /** Stops the voice and drops the tab into the pocket. */
  letGo: () => void;
};

export const TearingContext = createContext<Tearing | null>(null);

/** The id of the tab in the hand right now. It is in the pocket's store already, but not yet in the pocket. */
export const InHandContext = createContext<string | null>(null);

export function useTearing(): Tearing {
  const tearing = use(TearingContext);
  if (!tearing) throw new Error("useTearing needs a TearProvider above it.");
  return tearing;
}
