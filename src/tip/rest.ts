// When a scrap of paper comes up beside a thing, and when it comes down. Nothing in here touches the page,
// so all of it is tested (tests/rest.test.ts). TipLink.tsx tells it what the pointer and the keyboard do.

export type Point = { x: number; y: number };

/**
 * How long a pointer has to lie still on a thing before its paper comes up, in milliseconds. A pointer on
 * its way across is not asking, and neither is one that slows, turns or hesitates on the way. At 90 the
 * papers went up one after another as a pointer crossed the signs. A quarter of a second is longer than a
 * hand pauses while it is still going somewhere, and short enough that the paper does not feel late to
 * somebody who stopped to ask.
 */
export const REST = 250;
/** With a paper up, or only just down, the next thing's comes sooner: whoever it is, is reading them. */
export const NEXT = 90;
/** How long after a paper comes down the next one still comes sooner. */
export const WARM = 300;
/**
 * How long a paper stays after the pointer has left. Long enough to get from the thing to the paper beside
 * it without the paper going, and for the paper of the thing next to it to come up in its place.
 */
export const LINGER = 180;
/** How far a pointer may stray and still be lying still, in pixels. A hand on a mouse is never quite at rest. */
export const STRAY = 4;

type Seen = { clientX: number; clientY: number };

/**
 * Tells a pointer that moved from a page that moved under it. When a page changes, scrolls, or grows as
 * something arrives, the browser says the pointer "entered" whatever is under it now, and Safari says it
 * "moved" as well. Nobody pointed at anything. So a pointer has only moved when it is somewhere it was not
 * the last time it was seen.
 */
export function watchPointer() {
  let at: Point | null = null;
  let judged: { event: Seen; moved: boolean } | null = null;
  const isElsewhere = ({ clientX, clientY }: Seen) =>
    at !== null && (at.x !== clientX || at.y !== clientY);
  return {
    /** Where it was last seen. Null until it has been. */
    at: () => at,
    /** Of a `pointermove`: whether the pointer went anywhere. One event is judged once, whoever asks. */
    moved: (event: Seen): boolean => {
      if (judged?.event !== event) {
        judged = { event, moved: isElsewhere(event) };
        at = { x: event.clientX, y: event.clientY };
      }
      return judged.moved;
    },
    /**
     * Of a pointer coming onto something: whether it came there by moving. The browser tells this before
     * it tells the move itself, so where the pointer was is still known. The first time a pointer is seen
     * at all nobody knows where it was, so it only says where it is.
     */
    came: (event: Seen): boolean => {
      if (at !== null) return isElsewhere(event);
      at = { x: event.clientX, y: event.clientY };
      return false;
    },
  };
}

/** The one paper that is up on the page, and when the last one came down. */
export function onePaper(now: () => number = Date.now) {
  let down: (() => void) | null = null;
  let cameDown = -Infinity;
  return {
    /** A paper went up. Whichever was up comes down: there is never more than one. */
    put: (takeDown: () => void) => {
      if (down !== takeDown) down?.();
      down = takeDown;
    },
    /** It came down. */
    gone: (takeDown: () => void) => {
      if (down !== takeDown) return;
      down = null;
      cameDown = now();
    },
    /** Takes down whichever is up. */
    clear: () => down?.(),
    /** Whether one is up, or was a moment ago. */
    warm: () => down !== null || now() - cameDown < WARM,
  };
}

type Does = {
  /** Puts the paper up. */
  up: () => void;
  /** Takes it down. */
  down: () => void;
  /** Whether a paper is up somewhere on the page, or was a moment ago. */
  warm: () => boolean;
};

/**
 * One thing's paper. It comes up when a pointer has come to rest on the thing, or the keyboard has reached
 * it, and goes when both have left.
 */
export function paperFor({ up, down, warm }: Does) {
  let isUp = false;
  /** The keyboard is at the thing. */
  let held = false;
  /** Put down by hand. It stays down until the pointer has been away. */
  let put = false;
  /** Where the pointer lay when the wait began. */
  let lay: Point | null = null;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let going: ReturnType<typeof setTimeout> | undefined;

  const stay = () => {
    clearTimeout(going);
    going = undefined;
  };
  const forget = () => {
    clearTimeout(wait);
    wait = undefined;
    lay = null;
  };
  const raise = () => {
    forget();
    stay();
    if (!isUp) up();
    isUp = true;
  };
  const lower = () => {
    forget();
    stay();
    if (isUp) down();
    isUp = false;
  };

  return {
    /**
     * The pointer is on the thing, and got there, or further across it, by moving. The wait begins again
     * each time it has gone on from where it lay, so a pointer still travelling never gets the paper.
     * `still` says whether the pointer is on the thing, and is asked as the wait ends: the page may have
     * moved under it meanwhile.
     */
    pointed: (at: Point, still: () => boolean) => {
      if (put) return;
      if (isUp) return stay();
      if (lay && Math.hypot(at.x - lay.x, at.y - lay.y) <= STRAY) return;
      forget();
      lay = at;
      wait = setTimeout(
        () => {
          forget();
          if (still()) raise();
        },
        warm() ? NEXT : REST,
      );
    },
    /** The pointer is off the thing, or off its paper. */
    left: () => {
      put = false;
      forget();
      if (isUp && !held) going ??= setTimeout(lower, LINGER);
    },
    /** The pointer is on the paper itself, which is as good as on the thing. */
    onPaper: stay,
    /** The keyboard has reached the thing. It has no way to rest on it, so the paper is up at once. */
    focused: () => {
      held = true;
      put = false;
      raise();
    },
    blurred: () => {
      held = false;
      lower();
    },
    /** Escape, or a press on the thing: down at once, and not up again while the pointer stays on it. */
    putDown: () => {
      put = true;
      lower();
    },
    /** Another thing's paper went up. */
    taken: lower,
    /** The thing is gone from the page. */
    stop: () => {
      forget();
      stay();
    },
  };
}
