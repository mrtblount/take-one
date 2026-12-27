import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { LONGER, Strip } from "./Strip";
import type { Grip } from "./tearing";

/** The perforation holds for this long after a tap, while the strip twists off its last corner. */
const TWIST_MS = 120;
const TWIST_DEG = -11;

/** One step of a damped spring. Returns the new value and its speed. */
function spring(
  value: number,
  speed: number,
  target: number,
  pull: number,
  drag: number,
  seconds: number,
) {
  const next = speed + (pull * (target - value) - drag * speed) * seconds;
  return [value + next * seconds, next] as const;
}

/** What is printed on a strip: a name, and at the loose end of a longer one a few words more. */
export type Printed = { id: string; lastName: string; note?: string };

type Props = {
  tab: Printed;
  grip: Grip;
  landing: RefObject<HTMLElement | null>;
  onLanded: () => void;
};

/**
 * A strip between the flyer and the hand. It twists off, follows the finger if there is one, then
 * turns on its side (so the name reads straight) and drifts down to where it will be read.
 */
export function FlyingStrip({
  tab,
  grip: { place, hand },
  landing,
  onLanded,
}: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const land = useEffectEvent(onLanded);

  useEffect(() => {
    const pulled = hand.down;
    const grab = { x: place.x - hand.x, y: place.y - hand.y };
    let { x, y, angle } = place;
    let [vx, vy, turning, scale, growing] = [0, 0, 0, 1, 0];
    let started = 0;
    let last = 0;
    let frame = 0;

    const draw = () => {
      if (!strip.current) return;
      strip.current.style.transform = `translate(${x - place.width / 2}px, ${y - place.height / 2}px) rotate(${angle}deg) scale(${scale})`;
    };

    const step = (now: number) => {
      started ||= now;
      const seconds = Math.min(0.032, (now - (last || now)) / 1000);
      last = now;
      frame = requestAnimationFrame(step);

      if (!pulled && now - started < TWIST_MS) {
        // Turn about the corner that is still attached: the top right one.
        angle = TWIST_DEG * ((now - started) / TWIST_MS) ** 2;
        const turn = (angle * Math.PI) / 180;
        const [cx, cy] = [-place.width / 2, place.height / 2];
        x =
          place.x + place.width / 2 + cx * Math.cos(turn) - cy * Math.sin(turn);
        y =
          place.y -
          place.height / 2 +
          cx * Math.sin(turn) +
          cy * Math.cos(turn);
        [vy, turning] = [260, -160];
        return draw();
      }

      if (hand.down) {
        [x, vx] = spring(x, vx, hand.x + grab.x, 900, 46, seconds);
        [y, vy] = spring(y, vy, hand.y + grab.y, 900, 46, seconds);
        // Loose paper trails behind the finger.
        [angle, turning] = spring(
          angle,
          turning,
          Math.max(-38, Math.min(38, -vx * 0.035)),
          160,
          14,
          seconds,
        );
        return draw();
      }

      const box = landing.current?.getBoundingClientRect();
      if (!box) return;
      const size = box.height / place.width;
      const goal = {
        x: box.left + (place.height * size) / 2,
        y: box.top + box.height / 2,
      };
      const flutter =
        Math.sin((now - started) / 75) *
        Math.min(14, Math.hypot(goal.x - x, goal.y - y) / 14);
      [x, vx] = spring(x, vx, goal.x, 150, 21, seconds);
      [y, vy] = spring(y, vy, goal.y, 150, 21, seconds);
      [angle, turning] = spring(
        angle,
        turning,
        -90 + flutter,
        170,
        20,
        seconds,
      );
      [scale, growing] = spring(scale, growing, size, 170, 24, seconds);
      draw();
      if (Math.hypot(goal.x - x, goal.y - y) < 10 && Math.abs(angle + 90) < 7) {
        cancelAnimationFrame(frame);
        land();
      }
    };

    draw();
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [place, hand, landing]);

  return (
    <div
      ref={strip}
      aria-hidden
      className="flying"
      style={{
        width: place.width,
        height: place.height,
        "--tab-w": `${place.width}px`,
        "--strip-h": `${place.height / (tab.note ? LONGER : 1)}px`,
      }}
    >
      <Strip
        id={tab.id}
        name={tab.lastName}
        note={tab.note}
        longer={!!tab.note}
        loose
      />
    </div>
  );
}
