import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { player } from "../audio/player";
import { rip } from "../audio/rip";
import { MemberSlip } from "../congress/MemberSlip";
import { idOf, inWords, type MemberTab } from "../congress/tab";
import { useTear } from "../data/hooks";
import type { VoicedPage } from "../flyer/votes";
import { putNotesAway } from "../notes/notes";
import { putInPocket, putMemberInPocket } from "../pocket/torn";
import { HeldSlip } from "./HeldSlip";
import {
  InHandContext,
  TearingContext,
  type Grip,
  type Tearing,
} from "./tearing";

/** Either a council member's tab, with a voice, or a tab off Congress's pole, without one. */
type Inside = { page: VoicedPage } | { tab: MemberTab };
type Held = Inside & { key: number; grip?: Grip; leaving: boolean };

/** Holds the tab in the visitor's hand, on every page, and the older ones on their way to the pocket. */
export function TearProvider({ children }: { children: ReactNode }) {
  const [slips, setSlips] = useState<Held[]>([]);
  const recordTear = useTear();

  const tearing = useMemo<Tearing>(() => {
    const drop = (held: Held[]) =>
      held.map((slip) => ({ ...slip, leaving: true }));

    const put = (inside: Inside, grip?: Grip) =>
      setSlips((held) => [
        ...drop(held),
        {
          ...inside,
          key: Math.max(0, ...held.map((slip) => slip.key)) + 1,
          grip,
          leaving: false,
        },
      ]);
    const show = (page: VoicedPage, grip?: Grip) => {
      const { id, clipUrl: url } = page.tab;
      player.play({ id, url });
      put({ page }, grip);
    };
    const showSilent = (tab: MemberTab, grip?: Grip) => {
      player.stop();
      put({ tab }, grip);
    };

    return {
      tear(page, grip) {
        rip();
        show(page, grip);
        putInPocket(page);
        putNotesAway();
        recordTear(page.tab.id);
      },
      hold: show,
      tearSilent(tab, grip) {
        rip();
        showSilent(tab, grip);
        putMemberInPocket(tab);
        putNotesAway();
      },
      holdSilent: showSilent,
      letGo() {
        player.stop();
        setSlips(drop);
      },
    };
  }, [recordTear]);

  // Turning the page stops the voice and pockets whatever was in the hand.
  const { pathname } = useLocation();
  const { letGo } = tearing;
  useEffect(() => letGo, [pathname, letGo]);

  const held = slips.find((slip) => !slip.leaving);
  const inHand = !held
    ? null
    : "page" in held
      ? { id: held.page.tab.id, says: `Playing ${held.page.tab.memberName}.` }
      : { id: idOf(held.tab), says: inWords(held.tab) };

  return (
    <TearingContext value={tearing}>
      <InHandContext value={inHand?.id ?? null}>{children}</InHandContext>
      <p className="sr-only" aria-live="polite">
        {inHand?.says}
      </p>
      {slips.map((slip) => {
        const { key, grip, leaving } = slip;
        const hand = {
          grip,
          leaving,
          onGone: () =>
            setSlips((held) => held.filter((other) => other.key !== key)),
        };
        return "page" in slip ? (
          <HeldSlip key={key} page={slip.page} {...hand} />
        ) : (
          <MemberSlip key={key} tab={slip.tab} {...hand} />
        );
      })}
    </TearingContext>
  );
}
