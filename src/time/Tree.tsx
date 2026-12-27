import { useEffect, useRef, useState, type ReactNode } from "react";
import { count } from "../lib/format";
import { yearsOf } from "./years";

type Props<T> = {
  /** Newest first. */
  list: T[];
  /** The day being read. Its month is the one that is open to begin with. Without one, the newest is. */
  here: string | undefined;
  /** The days of one month. */
  children: (days: T[]) => ReactNode;
};

const meetings = (n: number) => count(n, "meeting");

/** Many meetings: the years, in each year its months, and in each month its days. */
export function Tree<T extends { date: string }>({
  list,
  here = list[0]?.date ?? "",
  children,
}: Props<T>) {
  return (
    <div className="time-tree">
      {yearsOf(list).map(({ year, count: inYear, months }) => (
        <Fold
          key={year}
          name={year}
          holds={meetings(inYear)}
          isOpen={here.startsWith(year)}
        >
          {months.map(({ month, name, of }) => (
            <Fold
              key={month}
              name={name}
              holds={meetings(of.length)}
              isOpen={here.startsWith(month)}
            >
              {children(of)}
            </Fold>
          ))}
        </Fold>
      ))}
    </div>
  );
}

/** How long a pointer rests on a fold before it opens, and how long after that a press is still the same wish. */
const REST = 320;
const SAME_WISH = 700;

type FoldProps = {
  name: string;
  /** "4 meetings" */
  holds: string;
  /** To begin with. After that it is the reader's. */
  isOpen: boolean;
  children: ReactNode;
};

/** One year, or one month. It opens when pressed, and when a pointer rests on it. Only a press closes it. */
function Fold({ name, holds, isOpen, children }: FoldProps) {
  const [open, setOpen] = useState(isOpen);
  const timer = useRef<number>(undefined);
  const openedAt = useRef(-SAME_WISH);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <details
      open={open}
      onToggle={({ target, currentTarget }) => {
        if (target === currentTarget) setOpen(currentTarget.open);
      }}
    >
      <summary
        onPointerEnter={({ pointerType }) => {
          if (open || pointerType === "touch") return;
          timer.current = window.setTimeout(() => {
            openedAt.current = performance.now();
            setOpen(true);
          }, REST);
        }}
        onPointerLeave={() => clearTimeout(timer.current)}
        onClick={(event) => {
          clearTimeout(timer.current);
          // Somebody who was about to press it as it opened by itself did not mean to close it.
          if (performance.now() - openedAt.current < SAME_WISH)
            event.preventDefault();
        }}
      >
        <b>{name}</b>, {holds}
      </summary>
      {children}
    </details>
  );
}
