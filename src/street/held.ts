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
 * A frame that comes no later than this after the one before, in milliseconds, came at the browser's own
 * pace. It is more than a frame at 30 a second, which is all a phone saving its battery draws.
 */
const FLOWING = 50;
/**
 * How many frames in a row have to come at that pace before the browser is taken to be drawing again. The
 * first frames of a pole are long, and between two long ones there is often a short one that is only the
 * browser catching up: letting go on that one lost the next 70 to 110 ms of the move.
 */
const IN_A_ROW = 2;
/** The longest anything is held at its first frame, in milliseconds. */
export const HELD_AT_MOST = 600;

/**
 * Calls `then` once the browser is drawing what is held at its own pace, or once it has held it for
 * `HELD_AT_MOST`. Only frames that have it in them count: `isThere` says whether it is on the page yet, and
 * the frame that first has it is the one the browser has still to draw. It goes on looking until it has
 * called or is stopped. Returns the way to stop it.
 */
export function whenDrawing(
  then: () => void,
  isThere: () => boolean = () => true,
) {
  /** When it was first in a frame, and when it was last. */
  let first: number | undefined;
  let last: number | undefined;
  let atPace = 0;
  let next = requestAnimationFrame(function look() {
    if (isThere()) {
      const now = performance.now();
      first ??= now;
      atPace = last !== undefined && now - last <= FLOWING ? atPace + 1 : 0;
      last = now;
      if (atPace >= IN_A_ROW || now - first > HELD_AT_MOST) {
        then();
        return;
      }
    }
    next = requestAnimationFrame(look);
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
