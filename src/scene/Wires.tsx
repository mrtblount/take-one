// Each wire in hundredths of the picture: where it comes in, its sag to the crossarm of each pole it
// meets, and then, for a street of that many poles, how it runs on to the next one out of sight.
const WIRES = [
  {
    from: "M-2 -8",
    to: ["Q5 25 11 27.5", "Q30 45 46 45.5", "Q72 58 90.5 53.5"],
    on: ["Q56 58 102 54.5", "Q74 58.5 102 60", "Q97 56 102 56"],
  },
  {
    from: "M-2 -2",
    to: ["Q5 26 14 27.5", "Q32 46.5 47.5 45.5", "Q74 59.5 91.5 53.5"],
    on: ["Q58 59.5 102 55", "Q75 59.5 102 60.5", "Q98 56.5 102 56.5"],
  },
  {
    from: "M-2 5",
    to: ["Q3 28 7.5 27.5", "Q27 43.5 44.5 45.5", "Q70 56.5 89.8 53.5"],
    on: ["Q53 56.5 102 54", "Q73 57.3 102 59.3", "Q96 55.5 102 55.5"],
  },
  {
    from: "M-2 -16",
    to: ["Q7 24 17 27.5", "Q35 48 49 45.5", "Q76 61 92.2 53.5"],
    on: ["Q60 61.5 102 56", "Q77 61 102 61.3", "Q99 57 102 57"],
  },
];

/** Where there is no pole in sight they go by overhead. */
const PAST = "Q40 46 102 30";

/**
 * Telephone wires, sagging from pole to pole until they are out of sight. Drawn once, behind everything.
 * The picture that a link unfurls with has all three poles in it.
 */
export function Wires({ poles = 3 }: { poles?: number }) {
  return (
    <svg
      aria-hidden
      className="wires"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      {WIRES.map(({ from, to, on }) => (
        <path
          key={from}
          d={
            from + (poles ? to.slice(0, poles).join("") + on[poles - 1] : PAST)
          }
        />
      ))}
    </svg>
  );
}
