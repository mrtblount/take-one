type Props = {
  /** Which way it was turned when it went in. */
  turn: number;
  className?: string;
  /** Where it went in, in hundredths of the flyer's width. Without these, `className` places it. */
  x?: number;
  y?: number;
};

/** A heavy staple, part steel and part rust, biting into the paper. */
export function Staple({ className = "", turn, x, y }: Props) {
  return (
    <svg
      aria-hidden
      className={`staple ${className}`}
      viewBox="0 0 22 8"
      style={{
        rotate: `${turn.toFixed(0)}deg`,
        left: x === undefined ? undefined : `${x.toFixed(1)}cqi`,
        top: y === undefined ? undefined : `${y.toFixed(1)}cqi`,
      }}
    >
      <path
        d="M1.500 5.600H20.500"
        stroke="#000"
        strokeOpacity=".38"
        strokeWidth="3"
      />
      <path d="M1 3.600H21" stroke="#5b3c28" strokeWidth="3.200" />
      <path d="M3.500 3.300H18" stroke="#a7a39a" strokeWidth="2.200" />
      <path d="M5 2.700H16" stroke="#e9e6dd" strokeWidth=".8" />
    </svg>
  );
}
