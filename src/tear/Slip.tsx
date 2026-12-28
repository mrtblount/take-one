import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Paper } from "../../convex/views";
import { prefersStillness } from "../lib/media";
import { tornSheet } from "../paper/edges";
import { seedOf } from "../paper/random";
import { FlyingStrip, type Printed } from "./FlyingStrip";
import { Roll } from "./Roll";
import { useTearing, type Grip } from "./tearing";
import { useRoom } from "./useRoom";

type Props = {
  /** The strip as it was on the flyer. */
  strip: Printed;
  /** The member's whole name, across the top. */
  name: string;
  paper: Paper;
  grip?: Grip;
  leaving: boolean;
  onGone: () => void;
  onArrived?: () => void;
  /** Somebody is reading it or using what is on it. */
  onBusy?: (busy: boolean) => void;
  /** What can be done with it. Always in sight, however much is printed above. */
  foot: ReactNode;
  children: ReactNode;
};

/** The paper in the visitor's hand: it arrives folded, opens to show the words, and drops into the pocket. */
export function Slip({
  strip,
  name,
  paper,
  grip,
  leaving,
  onGone,
  onArrived,
  onBusy,
  foot,
  children,
}: Props) {
  const { letGo } = useTearing();
  const [arrived, setArrived] = useState(!grip || prefersStillness());
  const slip = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const gone = useEffectEvent(onGone);
  useRoom(slip);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") letGo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [letGo]);

  // Fold up and fall. Without motion it is simply gone.
  useEffect(() => {
    if (!leaving) return;
    const sheet = slip.current;
    if (!sheet || prefersStillness()) return gone();
    const fall = sheet.animate(
      [
        { transform: "none", clipPath: "inset(-20px -20px -20px -20px)" },
        {
          transform: "translateY(12px) rotate(3deg)",
          clipPath: "inset(-20px -20px 62% -20px)",
          offset: 0.35,
        },
        {
          transform: "translate(34%, 420px) rotate(62deg) scale(.45)",
          clipPath: "inset(-20px -20px 78% -20px)",
        },
      ],
      {
        duration: 460,
        easing: "cubic-bezier(.5, 0, .85, .5)",
        fill: "forwards",
      },
    );
    fall.onfinish = () => gone();
  }, [leaving]);

  return (
    <>
      <section
        ref={slip}
        aria-label={`The tab in your hand: ${name}`}
        className="slip"
        data-paper={paper}
        data-open={arrived || undefined}
        inert={leaving}
        onPointerEnter={() => onBusy?.(true)}
        onPointerLeave={() => onBusy?.(false)}
        onFocus={() => onBusy?.(true)}
        onBlur={() => onBusy?.(false)}
      >
        <div className="slip-shadow" />
        <div
          className="slip-paper sheet"
          style={{ clipPath: tornSheet(seedOf(strip.id), "left", 10, 26) }}
        >
          <div ref={head} className="slip-head">
            <p>{name}</p>
          </div>
          <div className="slip-body">
            <Roll id={strip.id} says="What is on the tab. Scroll for the rest.">
              {children}
            </Roll>
            <div className="slip-foot">{foot}</div>
          </div>
        </div>
      </section>
      {grip && !arrived && (
        <div data-paper={paper}>
          <FlyingStrip
            tab={strip}
            grip={grip}
            landing={head}
            onLanded={() => {
              setArrived(true);
              onArrived?.();
            }}
          />
        </div>
      )}
    </>
  );
}
