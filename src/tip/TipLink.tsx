import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Link, type LinkProps } from "react-router";
import type { Paper } from "../../convex/views";
import { Staple } from "../scene/Staple";
import { placeOfTip, type Side } from "./place";
import { onePaper, paperFor, watchPointer } from "./rest";

/** The one that is up. There is never more than one. */
const papers = onePaper();
const pointer = watchPointer();
// Every move is seen, wherever on the page it is made, so that it is always known where the pointer was.
if (typeof document !== "undefined")
  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "touch") pointer.moved(event);
    },
    { capture: true, passive: true },
  );

/** Whether the pointer, where it was last seen, is on this. */
function isUnder(thing: HTMLElement) {
  const at = pointer.at();
  const top = at && document.elementFromPoint(at.x, at.y);
  return !!top && thing.contains(top);
}

type Props = LinkProps & {
  /** What the thing is and where it leads. It is not drawn, and asks for nothing, until it is wanted. */
  says: ReactNode;
  paper?: Paper;
  /** Which side of the thing the paper goes on where there is room for it. */
  side?: Side;
};

/**
 * A link that says what it is on a scrap of paper beside it, to a pointer that has come to rest on it and
 * to the keyboard. When exactly is in rest.ts.
 */
export function TipLink({
  says,
  paper = "white",
  side = "right",
  children,
  ...link
}: Props) {
  const id = useId();
  const thing = useRef<HTMLAnchorElement>(null);
  const [up, setUp] = useState(false);
  const [rest] = useState(() =>
    paperFor({
      up: () => setUp(true),
      down: () => setUp(false),
      warm: papers.warm,
    }),
  );
  useEffect(() => rest.stop, [rest]);
  // A finger has no way to rest on a thing without pressing it. And what the page puts under a pointer that
  // is lying still was not pointed at: `moved` says which it was.
  const pointed = (
    event: PointerEvent<HTMLElement>,
    moved: (seen: globalThis.PointerEvent) => boolean,
  ) => {
    const link = event.currentTarget;
    if (event.pointerType !== "touch" && moved(event.nativeEvent))
      rest.pointed({ x: event.clientX, y: event.clientY }, () => isUnder(link));
  };
  return (
    <>
      <Link
        viewTransition
        {...link}
        ref={thing}
        aria-describedby={up ? id : undefined}
        onPointerEnter={(event) => pointed(event, pointer.came)}
        onPointerMove={(event) => pointed(event, pointer.moved)}
        onPointerLeave={rest.left}
        onFocus={({ target }) => {
          if (target.matches(":focus-visible")) rest.focused();
        }}
        onBlur={rest.blurred}
        onClick={() => {
          rest.putDown();
          // One beside something else may still be up, and would be in the picture of the page being left.
          papers.clear();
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
          onStay={rest.onPaper}
          onLeave={rest.left}
          onTaken={rest.taken}
          onEscape={rest.putDown}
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
  /** Another thing's paper went up in its place. */
  onTaken: () => void;
  onEscape: () => void;
};

function Tip({
  id,
  thing,
  paper,
  side,
  children,
  onStay,
  onLeave,
  onTaken,
  onEscape,
}: TipProps) {
  const tip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const sheet = tip.current;
    if (!sheet) return;
    papers.put(onTaken);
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
      if (key === "Escape") onEscape();
    };
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    document.addEventListener("keydown", onKey);
    return () => {
      papers.gone(onTaken);
      grown.disconnect();
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
      document.removeEventListener("keydown", onKey);
    };
  }, [thing, side, onTaken, onEscape]);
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
