import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { FlyerView, PoleView } from "../../convex/views";
import { player } from "../audio/player";
import { staple } from "../audio/staple";
import { prefersStillness } from "../lib/media";
import { decisionsIn } from "./made";

/** The least time between one sheet going up and the next: about as fast as a hand with a staple gun. */
const BEAT_MS = 720;
/** How long a finished flyer is kept in hand for the ones that hang below it. They are cut side by side. */
const PATIENCE_MS = 2500;

export type GoingUp = {
  /** The flyers that are up, in their order down the pole. */
  flyers: FlyerView[];
  /** The ones that went up while the visitor stood here. */
  arrived: ReadonlySet<string>;
  /** Somebody is still at the pole with a staple gun. */
  busy: boolean;
};

/**
 * A pole as the visitor sees it. The clips of eight flyers can be finished in the same second, but
 * one person with one staple gun is putting them up, so they go up one at a time and from the bottom:
 * each lands on top, where the visitor is looking, and the most divided vote goes up last.
 */
export function useGoingUp({ flyers, stage, made }: PoleView): GoingUp {
  // Whatever was up when the visitor came is simply there.
  const [before] = useState(() => new Set(flyers.map(({ id }) => id)));
  const [arrived, setArrived] = useState<ReadonlySet<string>>(new Set());
  const waiting = flyers.filter(
    ({ id }) => !before.has(id) && !arrived.has(id),
  );
  const last = useRef(-Infinity);
  const finished = useRef(new Map<string, number>());

  const next = waiting[waiting.length - 1] as FlyerView | undefined;
  const below = (order: number) =>
    flyers.filter((flyer) => flyer.order > order).length;
  const isEarly =
    next !== undefined &&
    stage !== "posted" &&
    below(next.order) < (decisionsIn(made) ?? 0) - 1 - next.order;

  useEffect(() => {
    const now = performance.now();
    for (const { id } of flyers)
      if (!finished.current.has(id)) finished.current.set(id, now);
    if (!next) return;
    const { id } = next;
    const wait = prefersStillness()
      ? 0
      : Math.max(
          0,
          last.current + BEAT_MS - now,
          isEarly ? (finished.current.get(id) ?? now) + PATIENCE_MS - now : 0,
        );
    const timer = setTimeout(() => {
      last.current = performance.now();
      if (player.isQuiet()) staple();
      setArrived((up) => new Set(up).add(id));
    }, wait);
    return () => clearTimeout(timer);
  }, [flyers, next, isEarly]);

  return {
    flyers: flyers.filter(({ id }) => before.has(id) || arrived.has(id)),
    arrived,
    busy: stage !== "posted" || waiting.length > 0,
  };
}

/** Somebody who has scrolled this far past the top of the stack is reading, not watching. */
const READING_PX = 260;

/**
 * When a flyer goes up above others, they slide down the pole to make room for it. For a visitor who
 * is reading further down, the page moves instead, so that the words stay where they are.
 */
export function useMakingRoom(
  stack: RefObject<HTMLElement | null>,
  up: string,
): void {
  const tops = useRef(new Map<HTMLElement, number>());
  useLayoutEffect(() => {
    if (!stack.current) return;
    const hung = [...stack.current.querySelectorAll<HTMLElement>(".hung")];
    const were = tops.current;
    tops.current = new Map(hung.map((sheet) => [sheet, sheet.offsetTop]));
    const moved = hung.flatMap((sheet) => {
      const by = sheet.offsetTop - (were.get(sheet) ?? sheet.offsetTop);
      return by ? [{ sheet, by }] : [];
    });
    if (!moved.length) return;
    if (stack.current.getBoundingClientRect().top < -READING_PX) {
      const reading = moved.find(
        ({ sheet, by }) => sheet.getBoundingClientRect().bottom - by > 0,
      );
      window.scrollBy({ top: reading?.by ?? 0, behavior: "instant" });
      return;
    }
    if (prefersStillness()) return;
    for (const { sheet, by } of moved) {
      // The sheet and the old paper under it, but not what holds them: that must not come between flyers.
      for (const part of sheet.children) {
        part.animate(
          [{ transform: `translateY(${-by}px)` }, { transform: "none" }],
          { duration: 460, easing: "cubic-bezier(.45, 0, .15, 1)" },
        );
      }
    }
  }, [stack, up]);
}
