// Holding a movement at its start until the browser is drawing again. Safari starts the clock of an
// animation as the animation is made, and not with the frame that first shows it. The first frame of a
// pole takes a while to draw (it has a dozen flyers on it), so without this the paper was well on its way,
// or all but there, before anything was seen. Chrome starts the clock as the frame is shown.
import { useLayoutEffect, type RefObject } from "react";

/**
 * Two frames no further apart than this, in milliseconds, and the browser is drawing at its own pace again.
 * It is more than a frame at 30 a second, which is all a phone saving its battery draws.
 */
const FLOWING = 50;
/** The longest anything is held at its first frame, in milliseconds. */
export const HELD_AT_MOST = 600;
/** How many frames a thing is looked for before it is taken that it is not coming. */
const LOOKS = 6;

/**
 * Calls `then` in the first frame in which `isThere` says that what is looked for is on the page. After a
 * few frames without it, the looking is given up. Returns a way to stop looking.
 */
export function whenMet(isThere: () => boolean, then: () => void) {
  let looks = 0;
  let next = requestAnimationFrame(function look() {
    if (isThere()) then();
    else if (++looks < LOOKS) next = requestAnimationFrame(look);
  });
  return () => cancelAnimationFrame(next);
}

/**
 * Calls `then` once the browser is drawing frames one after the other again, or after `HELD_AT_MOST`. While
 * `isThere` says that what is waited for is not on the page, nothing is called, and after a few frames of
 * that the wait is given up. Returns a way to stop waiting.
 */
export function whenDrawing(
  then: () => void,
  isThere: () => boolean = () => true,
) {
  const began = performance.now();
  let before = began;
  let looks = 0;
  let next = requestAnimationFrame(function look() {
    const now = performance.now();
    const isFlowing = now - before <= FLOWING;
    before = now;
    if (!isThere()) {
      if (++looks < LOOKS) next = requestAnimationFrame(look);
    } else if (isFlowing || now - began > HELD_AT_MOST) then();
    else next = requestAnimationFrame(look);
  });
  return () => cancelAnimationFrame(next);
}

/** Lets go whichever of these are being held. One that has run its course is left alone: playing it would run it again. */
export function letGo(animations: Animation[]) {
  for (const animation of animations)
    if (animation.playState === "paused") animation.play();
}

/**
 * Holds whatever animation a thing has as it is put on the page at its start, until the thing has been
 * drawn. For paper that comes on by itself, after the move to its pole was over (src/styles/going.css).
 */
export function useHeldStart(of: RefObject<HTMLElement | null>, when: boolean) {
  useLayoutEffect(() => {
    if (!when) return;
    const coming = of.current?.getAnimations() ?? [];
    coming.forEach((animation) => animation.pause());
    const stop = whenDrawing(() => letGo(coming));
    // Whatever becomes of the frames, nothing is left held.
    const atMost = setTimeout(() => letGo(coming), HELD_AT_MOST * 2);
    return () => {
      stop();
      clearTimeout(atMost);
      letGo(coming);
    };
  }, [of, when]);
}
