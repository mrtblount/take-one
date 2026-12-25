import {
  useEffect,
  useEffectEvent,
  useRef,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { player } from "../audio/player";
import { prefersStillness } from "../lib/media";
import type { Grip, Hand, Place } from "./tearing";

/** How far a press must travel before it is a pull and not a tap. */
const SLOP = 5;
/** How far a tab must be pulled before the perforation gives. */
const GIVE = 52;
/** A finger that rests this long before moving down means to pull the tab, not to scroll the page. */
const REST_MS = 110;

type Pull = {
  startX: number;
  startY: number;
  hand: Hand;
  pulling: boolean;
  torn: boolean;
};

/** Where the strip is on screen, measured without the turn it already has. */
function placeOf(strip: HTMLElement, angle: number): Place {
  const box = strip.getBoundingClientRect();
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    width: strip.offsetWidth,
    height: strip.offsetHeight,
    angle,
  };
}

/**
 * Lets a tab be torn by tapping it, pulling it down and away, or pressing Enter. All three end in
 * one call to `onTear`, made inside the visitor's own gesture so that the browser allows sound.
 * The strip strains and turns as it is pulled, and springs back if it is let go too soon.
 */
export function useTearGesture(torn: boolean, onTear: (grip?: Grip) => void) {
  const button = useRef<HTMLButtonElement>(null);
  const pull = useRef<Pull | null>(null);
  const justPulled = useRef(false);

  const stripOf = () =>
    button.current?.querySelector<HTMLElement>(".strip") ?? null;

  function strain(dx: number, dy: number) {
    const strip = stripOf();
    if (!strip) return 0;
    const share = Math.min(1, Math.hypot(dx, dy) / GIVE);
    // The corner on the far side lets go first, so the strip swings from the near one.
    const side = dx >= 0 ? 1 : -1;
    const angle = -side * share * 11;
    strip.dataset.strained = "true";
    strip.style.transformOrigin = side > 0 ? "100% 0" : "0 0";
    strip.style.transform = `translateY(${share * 7}px) rotate(${angle}deg)`;
    return angle;
  }

  function springBack() {
    const strip = stripOf();
    if (!strip) return;
    const from = strip.style.transform;
    strip.style.transform = "";
    delete strip.dataset.strained;
    if (prefersStillness()) return;
    strip.animate(
      [
        { transform: from },
        { transform: "rotate(2deg)", offset: 0.55 },
        { transform: "none" },
      ],
      {
        duration: 260,
        easing: "ease-out",
      },
    );
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    justPulled.current = false;
    if (torn || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { clientX: x, clientY: y } = event;
    pull.current = {
      startX: x,
      startY: y,
      hand: { x, y, down: true },
      pulling: false,
      torn: false,
    };
  }

  function onPointerMove({
    clientX: x,
    clientY: y,
  }: PointerEvent<HTMLButtonElement>) {
    const p = pull.current;
    if (!p) return;
    p.hand.x = x;
    p.hand.y = y;
    if (p.torn) return;
    const dx = x - p.startX;
    // Pushing a tab up into its flyer does not tear it.
    const dy = Math.max(0, y - p.startY);
    const distance = Math.hypot(dx, dy);
    if (!p.pulling && distance < SLOP) return;
    p.pulling = justPulled.current = true;
    const angle = strain(dx, dy);
    const strip = stripOf();
    if (distance < GIVE || !strip) return;
    p.torn = true;
    navigator.vibrate?.(14);
    onTear({ place: placeOf(strip, angle), hand: p.hand });
  }

  function onPointerUp() {
    const p = pull.current;
    pull.current = null;
    if (!p) return;
    p.hand.down = false;
    if (p.torn) player.retryIfBlocked();
    else if (p.pulling) springBack();
  }

  // A click, a tap, Enter and Space all arrive here. So does the click that ends a drag: ignore that one.
  // (`detail` is 0 for the keyboard, which cannot drag.)
  function onClick(event: MouseEvent<HTMLButtonElement>) {
    if (justPulled.current && event.detail > 0) return;
    const strip = stripOf();
    const { clientX: x, clientY: y } = event;
    onTear(
      strip && !torn
        ? { place: placeOf(strip, 0), hand: { x, y, down: false } }
        : undefined,
    );
  }

  // Tabs cover much of a phone screen, so a flick that starts on one must still scroll the page.
  // Only a sideways pull, or a downward one after a short rest, belongs to the tab.
  const isPull = useEffectEvent(
    (dx: number, dy: number, restedMs: number) =>
      !torn && (Math.abs(dx) > Math.abs(dy) || (dy > 0 && restedMs > REST_MS)),
  );

  // React attaches touch listeners passively, so this one is added by hand. It stays on after the
  // tear, or the browser would take the finger back to scroll with while it still holds the strip.
  useEffect(() => {
    const target = button.current;
    if (!target) return;
    let start = { x: 0, y: 0, at: 0 };
    let ours: boolean | null = null;
    const onTouchStart = ({ touches: [touch], timeStamp }: TouchEvent) => {
      start = { x: touch.clientX, y: touch.clientY, at: timeStamp };
      ours = null;
    };
    const onTouchMove = (event: TouchEvent) => {
      const [touch] = event.touches;
      ours ??= isPull(
        touch.clientX - start.x,
        touch.clientY - start.y,
        event.timeStamp - start.at,
      );
      if (ours && event.cancelable) event.preventDefault();
    };
    target.addEventListener("touchstart", onTouchStart, { passive: true });
    target.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      target.removeEventListener("touchstart", onTouchStart);
      target.removeEventListener("touchmove", onTouchMove);
    };
  }, []);

  return {
    ref: button,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
    onClick,
  };
}
