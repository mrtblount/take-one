type Props = { className?: string; turn: number };

/** A heavy staple, part steel and part rust, biting into the paper. */
export function Staple({ className = "", turn }: Props) {
  return (
    <svg
      aria-hidden
      className={`pointer-events-none absolute z-10 w-[22px] ${className}`}
      viewBox="0 0 22 8"
      style={{ rotate: `${turn}deg` }}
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
