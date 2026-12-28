// Holding a movement at its start until the browser is drawing again. Safari starts the clock of an
// animation as the animation is made, and not with the frame that first shows it. The first frame of a
// pole takes a while to draw (it has a dozen flyers on it), so without this the paper was well on its way,
// or all but there, before anything was seen. Chrome starts the clock as the frame is shown.
import { useLayoutEffect, type RefObject } from "react";

/**
 * Whether this browser starts the clock early: Safari, and every browser on an iPhone or an iPad, which
 * are Safari underneath. They are the browsers that give Apple as their vendor. The HTML standard fixes
 * that word for them, and gives it to no other.
 *
 * Learning it from how a browser's first move went was tried first. In 7 runs of 30 that move was met
 * before its clock had started, which told nothing, and then the move after it went unheld as well.
 */
export const startsEarly = () => navigator.vendor === "Apple Computer, Inc.";

/**
 * Two frames no further apart than this, in milliseconds, and the browser is drawing at its own pace again.
 * It is more than a frame at 30 a second, which is all a phone saving its battery draws.
 */
const FLOWING = 50;
/** The longest anything is held at its first frame, in milliseconds. */
export const HELD_AT_MOST = 600;

/**
 * Calls `then` once the browser is drawing frames one after the other again, or after `HELD_AT_MOST`, and
 * not before `isThere` says that what is waited for is on the page. It goes on looking until it has called
 * or is stopped. Returns the way to stop it.
 */
export function whenDrawing(
  then: () => void,
  isThere: () => boolean = () => true,
) {
  const began = performance.now();
  let before = began;
  let next = requestAnimationFrame(function look() {
    const now = performance.now();
    const isFlowing = now - before <= FLOWING;
    before = now;
    if (isThere() && (isFlowing || now - began > HELD_AT_MOST)) then();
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
    const atMost = setTimeout(() => {
      stop();
      letGo(coming);
    }, HELD_AT_MOST * 2);
    return () => {
      stop();
      clearTimeout(atMost);
      letGo(coming);
    };
  }, [of, when]);
}
