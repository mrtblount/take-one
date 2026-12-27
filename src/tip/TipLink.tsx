import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Link, type LinkProps } from "react-router";
import type { Paper } from "../../convex/views";
import { Staple } from "../scene/Staple";
import { placeOfTip, type Side } from "./place";

/** A pointer on its way across is not asking. This is how long it has to rest, in milliseconds. */
const REST = 90;
/** Long enough to get from the thing to the paper beside it without the paper going. */
const LINGER = 180;

/** Takes down the one that is up. There is never more than one. */
let takeDown: (() => void) | null = null;

type Props = LinkProps & {
  /** What the thing is and where it leads. It is not drawn, and asks for nothing, until it is wanted. */
  says: ReactNode;
  paper?: Paper;
  /** Which side of the thing the paper goes on where there is room for it. */
  side?: Side;
};

/** A link that says what it is on a scrap of paper beside it, to a pointer resting on it and to the keyboard. */
export function TipLink({
  says,
  paper = "white",
  side = "right",
  children,
  ...link
}: Props) {
  const id = useId();
  const thing = useRef<HTMLAnchorElement>(null);
  const timer = useRef<number>(undefined);
  const [up, setUp] = useState(false);
  const soon = (then: boolean, ms: number) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setUp(then), ms);
  };
  const now = (then: boolean) => {
    clearTimeout(timer.current);
    setUp(then);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <>
      <Link
        viewTransition
        {...link}
        ref={thing}
        aria-describedby={up ? id : undefined}
        onPointerEnter={({ pointerType }) => {
          // A finger has no way to rest on a thing without pressing it.
          if (pointerType !== "touch") soon(true, takeDown ? 0 : REST);
        }}
        onPointerLeave={() => soon(false, LINGER)}
        onFocus={({ target }) => {
          if (target.matches(":focus-visible")) now(true);
        }}
        onBlur={() => now(false)}
        onClick={() => {
          now(false);
          // One beside something else may still be up, and would be in the picture of the page being left.
          takeDown?.();
        }}
      >
        {children}
      </Link>
      {up && (
        <Tip
          id={id}
          thing={thing}
          paper={paper}
          side={side}
          onStay={() => now(true)}
          onLeave={() => soon(false, LINGER)}
          onDown={() => now(false)}
        >
          {says}
        </Tip>
      )}
    </>
  );
}

type TipProps = {
  id: string;
  thing: RefObject<HTMLElement | null>;
  paper: Paper;
  side: Side;
  children: ReactNode;
  onStay: () => void;
  onLeave: () => void;
  onDown: () => void;
};

function Tip({
  id,
  thing,
  paper,
  side,
  children,
  onStay,
  onLeave,
  onDown,
}: TipProps) {
  const tip = useRef<HTMLDivElement>(null);
  const down = useRef(onDown);
  useLayoutEffect(() => {
    const sheet = tip.current;
    if (!sheet) return;
    const takeThisDown = () => down.current();
    takeDown?.();
    takeDown = takeThisDown;
    // Over everything, so that no edge of the street cuts it off.
    sheet.showPopover();
    const place = () => {
      const about = thing.current?.getBoundingClientRect();
      if (!about) return;
      const { left, top } = placeOfTip(
        about,
        { width: sheet.offsetWidth, height: sheet.offsetHeight },
        {
          width: document.documentElement.clientWidth,
          height: window.innerHeight,
        },
        side,
      );
      sheet.style.left = `${left}px`;
      sheet.style.top = `${top}px`;
    };
    place();
    // It grows when what it was asking for arrives.
    const grown = new ResizeObserver(place);
    grown.observe(sheet);
    const onKey = ({ key }: KeyboardEvent) => {
      if (key === "Escape") takeThisDown();
    };
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    document.addEventListener("keydown", onKey);
    return () => {
      if (takeDown === takeThisDown) takeDown = null;
      grown.disconnect();
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
      document.removeEventListener("keydown", onKey);
    };
  }, [thing, side]);
  return createPortal(
    <div
      ref={tip}
      id={id}
      role="tooltip"
      popover="manual"
      className="tip"
      data-paper={paper}
      onPointerEnter={onStay}
      onPointerLeave={onLeave}
    >
      <div className="tip-sheet sheet">{children}</div>
      <Staple className="top-[5px] left-[46%]" turn={-9} />
    </div>,
    document.body,
  );
}
