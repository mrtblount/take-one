import { useId, useState, type ReactNode } from "react";
import { count } from "../lib/format";
import { SignList } from "./SignList";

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

/** One part of the address on the sign: a small word for what it is, and a large one for which. */
export function Plate({ label, children, list, long }: Props) {
  const id = useId();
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

  return (
    <li className="sign-part" data-long={long || undefined}>
      <button
        type="button"
        className="sign-plate"
        popoverTarget={id}
        aria-expanded={open}
      >
        {words}
      </button>
      <SignList id={id} onOpen={setOpen}>
        {list}
      </SignList>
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
