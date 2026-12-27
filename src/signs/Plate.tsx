import {
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { count } from "../lib/format";

type Props = {
  /** Which part of the address this is: "Meeting". */
  label: ReactNode;
  /** What it says here: "Mon Dec 21, 2026". */
  children: ReactNode;
  /** What else it could be. Without this there is nothing to change, and it is only read. */
  list?: ReactNode;
  /** The part that may be cut short when the sign runs out of room. */
  long?: boolean;
};

/** Room kept between a list and the edge of the window. */
const EDGE = 8;

/** One part of the address on the sign: a small word for what it is, and a large one for which. */
export function Plate({ label, children, list, long }: Props) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const words = (
    <>
      <span className="sign-label">{label}</span>{" "}
      <span className="sign-value">{children}</span>
    </>
  );
  if (!list)
    return (
      <li className="sign-part" data-long={long || undefined}>
        <p className="sign-plate">{words}</p>
      </li>
    );

  // It hangs from its own plate, moved over if it would leave the window.
  const hang = () => {
    const plate = button.current?.getBoundingClientRect();
    if (!plate || !sheet.current) return;
    const { style } = sheet.current;
    style.setProperty("--from", `${Math.max(EDGE, plate.left)}px`);
    style.setProperty("--under", `${plate.bottom}px`);
  };
  const choose = ({ target }: MouseEvent) => {
    if ((target as HTMLElement).closest("a")) sheet.current?.hidePopover();
  };
  return (
    <li className="sign-part" data-long={long || undefined}>
      <button
        ref={button}
        type="button"
        className="sign-plate"
        popoverTarget={id}
        aria-expanded={open}
      >
        {words}
      </button>
      {/* Pressing Enter on a link in here arrives as a click too. */}
      <div
        ref={sheet}
        id={id}
        popover="auto"
        className="sign-list"
        onBeforeToggle={hang}
        onToggle={({ newState }) => setOpen(newState === "open")}
        onClick={choose}
      >
        {list}
      </div>
    </li>
  );
}

/** What the plate that counts a pole's flyers is called. */
export function OnThisPole() {
  return (
    <>
      On <span className="signs-words">this </span>pole
    </>
  );
}

/** "8 decisions". A phone has room for the number, and the plate's own label says of what. */
export function Counted({ n, one }: { n: number; one: string }) {
  const [number, ...words] = count(n, one).split(" ");
  return (
    <>
      {number} <span className="signs-words">{words.join(" ")}</span>
    </>
  );
}
