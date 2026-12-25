import type { ReactNode } from "react";
import type { Paper } from "../../convex/views";
import { tornSheet } from "../paper/edges";
import { seedOf } from "../paper/random";
import { Staple } from "./Staple";

type Props = {
  children: ReactNode;
  /** Decides how it hangs and how it is torn. */
  name: string;
  paper?: Paper;
  /** Torn off a longer sheet along this side. */
  torn?: "top" | "bottom";
  className?: string;
};

/** A plain typed sheet stapled to the pole. Holds whatever is not a flyer. */
export function Notice({
  children,
  name,
  paper = "white",
  torn,
  className = "",
}: Props) {
  const seed = seedOf(name);
  return (
    <div
      className={`notice ${className}`}
      data-paper={paper}
      style={{
        "--tilt": `${(((seed % 100) / 100 - 0.5) * 2.4).toFixed(2)}deg`,
      }}
    >
      <div
        className="notice-sheet sheet"
        style={{ clipPath: torn && tornSheet(seed, torn, 11, 34) }}
      >
        {children}
      </div>
      <Staple className="top-[10px] left-[14px]" turn={-30 + (seed % 50)} />
      <Staple className="top-[12px] right-[16px]" turn={-10 + (seed % 37)} />
    </div>
  );
}
