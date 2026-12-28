import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { player } from "../audio/player";
import { prefersStillness } from "../lib/media";
import { tornSheet } from "../paper/edges";
import { seedOf } from "../paper/random";
import { glide, keepInSight, more, movedByHand, type Sheet } from "./follow";

type Props = {
  /** The clip whose words are on it. */
  id: string;
  /** What it is, for somebody who comes to it with the keyboard or hears the page read out. */
  says: string;
  children: ReactNode;
};

/** The keys that move a sheet that has the focus. */
const MOVES = /^(Arrow(Up|Down)|Page(Up|Down)|Home|End| )$/;

const sheetOf = (el: HTMLElement): Sheet => ({
  at: el.scrollTop,
  shows: el.clientHeight,
  long: el.scrollHeight,
});

/** How far down a sheet something on it is. The card is held at a slant, so its box on the screen will not do. */
function lineOf(word: HTMLElement, sheet: HTMLElement) {
  let top = 0;
  for (
    let el: Element | null = word;
    el instanceof HTMLElement && el !== sheet;
    el = el.offsetParent
  )
    top += el.offsetTop;
  return { top, bottom: top + word.offsetHeight };
}

/**
 * Part of a card that may be longer than there is room for. While it fits it is only what is on it. When it
 * does not, it moves under a torn edge, by wheel, finger or keyboard, and by itself to keep up with the
 * voice, until somebody moves it by hand. Then it is theirs until the clip is next played.
 */
export function Roll({ id, says, children }: Props) {
  const sheet = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(false);
  const [below, setBelow] = useState(false);
  const rolls = above || below;

  useLayoutEffect(() => {
    const el = sheet.current!;
    const look = () => {
      const seen = more(sheetOf(el));
      setAbove(seen.above);
      setBelow(seen.below);
    };
    look();
    const changed = new ResizeObserver(look);
    changed.observe(el);
    for (const part of el.children) changed.observe(part);
    el.addEventListener("scroll", look, { passive: true });
    return () => {
      changed.disconnect();
      el.removeEventListener("scroll", look);
    };
  }, []);

  useEffect(() => {
    if (!rolls) return;
    const el = sheet.current!;
    let theirs = false;
    let put = el.scrollTop;
    let last = 0;

    const byHand = () => {
      theirs = true;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target === el && MOVES.test(event.key)) byHand();
    };
    // The bar beside it can be dragged too, and that is seen only by where the sheet ends up.
    const onScroll = () => {
      if (movedByHand(put, sheetOf(el))) byHand();
    };
    const onStatus = () => {
      if (player.statusOf(id) !== "loading") return;
      theirs = false;
      put = el.scrollTop;
    };
    const onTime = () => {
      const now = performance.now();
      const ms = Math.min(50, now - last);
      last = now;
      const word = el.querySelector<HTMLElement>("[data-now]");
      if (theirs || !word) return;
      const to = keepInSight(lineOf(word, el), { ...sheetOf(el), at: put });
      if (to === put) return;
      put = prefersStillness() ? to : glide(put, to, ms);
      el.scrollTop = put;
    };

    el.addEventListener("wheel", byHand, { passive: true });
    el.addEventListener("touchmove", byHand, { passive: true });
    el.addEventListener("keydown", onKeyDown);
    el.addEventListener("scroll", onScroll, { passive: true });
    const offStatus = player.onStatus(onStatus);
    const offTime = player.onTime(onTime);
    return () => {
      el.removeEventListener("wheel", byHand);
      el.removeEventListener("touchmove", byHand);
      el.removeEventListener("keydown", onKeyDown);
      el.removeEventListener("scroll", onScroll);
      offStatus();
      offTime();
    };
  }, [rolls, id]);

  return (
    <div
      className="roll"
      data-rolls={rolls || undefined}
      data-above={above || undefined}
      data-below={below || undefined}
    >
      <div
        ref={sheet}
        className="roll-sheet"
        {...(rolls && { tabIndex: 0, role: "group", "aria-label": says })}
      >
        {children}
      </div>
      {rolls && <TornEdge id={`${id} above`} side="bottom" />}
      {rolls && <TornEdge id={`${id} below`} side="top" />}
    </div>
  );
}

/** The torn edge of the paper that the rest of the words are under. */
function TornEdge({ id, side }: { id: string; side: "top" | "bottom" }) {
  return (
    <span aria-hidden className="roll-edge" data-torn={side}>
      <span
        className="sheet"
        style={{ clipPath: tornSheet(seedOf(id), side, 7, 34) }}
      />
    </span>
  );
}
