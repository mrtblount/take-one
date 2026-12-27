import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { player } from "../audio/player";
import { rip } from "../audio/rip";
import { useTear } from "../data/hooks";
import type { VoicedPage } from "../flyer/votes";
import { putNotesAway } from "../notes/notes";
import { putInPocket } from "../pocket/torn";
import { HeldSlip } from "./HeldSlip";
import {
  InHandContext,
  TearingContext,
  type Grip,
  type Tearing,
} from "./tearing";

type Held = { key: number; page: VoicedPage; grip?: Grip; leaving: boolean };

/** Holds the tab in the visitor's hand, on every page, and the older ones on their way to the pocket. */
export function TearProvider({ children }: { children: ReactNode }) {
  const [slips, setSlips] = useState<Held[]>([]);
  const recordTear = useTear();

  const tearing = useMemo<Tearing>(() => {
    const drop = (held: Held[]) =>
      held.map((slip) => ({ ...slip, leaving: true }));

    const show = (page: VoicedPage, grip?: Grip) => {
      const { id, clipUrl: url } = page.tab;
      player.play({ id, url });
      setSlips((held) => [
        ...drop(held),
        {
          key: Math.max(0, ...held.map((slip) => slip.key)) + 1,
          page,
          grip,
          leaving: false,
        },
      ]);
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

  const inHand = slips.find((slip) => !slip.leaving)?.page.tab;

  return (
    <TearingContext value={tearing}>
      <InHandContext value={inHand?.id ?? null}>{children}</InHandContext>
      <p className="sr-only" aria-live="polite">
        {inHand && `Playing ${inHand.memberName}.`}
      </p>
      {slips.map(({ key, page, grip, leaving }) => (
        <HeldSlip
          key={key}
          page={page}
          grip={grip}
          leaving={leaving}
          onGone={() =>
            setSlips((held) => held.filter((slip) => slip.key !== key))
          }
        />
      ))}
    </TearingContext>
  );
}
