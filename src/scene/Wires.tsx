/** Telephone wires, sagging from pole to pole until they are out of sight. Drawn once, behind everything. */
export function Wires() {
  return (
    <svg
      aria-hidden
      className="wires"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <path d="M-2 -8Q5 25 11 27.500Q30 45 46 45.500Q72 58 90.500 53.500Q97 56 102 56" />
      <path d="M-2 -2Q5 26 14 27.500Q32 46.500 47.500 45.500Q74 59.500 91.500 53.500Q98 56.500 102 56.500" />
      <path d="M-2 5Q3 28 7.500 27.500Q27 43.500 44.500 45.500Q70 56.500 89.800 53.500Q96 55.500 102 55.500" />
      <path d="M-2 -16Q7 24 17 27.500Q35 48 49 45.500Q76 61 92.200 53.500Q99 57 102 57" />
    </svg>
  );
}
