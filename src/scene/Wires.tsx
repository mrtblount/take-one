/** Telephone wires, sagging from this pole to the next one and the one after. Drawn once, behind everything. */
export function Wires() {
  return (
    <svg
      aria-hidden
      className="wires"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <path d="M-2 -8Q9 26 18 27.500Q50 48 80.500 46Q92 52 102 52" />
      <path d="M-2 -2Q9 27 21 27.500Q52 49 82 46Q94 53 102 52.500" />
      <path d="M-2 6Q8 29 14.500 27.500Q46 47 79 46Q92 51 102 51.500" />
      <path d="M-2 -16Q11 24 24 27.500Q54 50 83.500 46Q94 54 102 53" />
    </svg>
  );
}
