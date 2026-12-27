import { random } from "../paper/random";

const WIDTH = 1600;
const HEIGHT = 46;

/** Weeds along the edge of the pavement, thicker near the middle where the pole goes in. */
const WEEDS = (() => {
  const next = random(12);
  return Array.from({ length: 330 }, () => {
    const spread = (next() + next() + next()) / 3;
    const x = spread * WIDTH;
    const tall =
      (0.25 + 0.75 * next()) * HEIGHT * (1.15 - Math.abs(spread - 0.5));
    const lean = (next() - 0.5) * 22;
    return `M${x.toFixed(0)} ${HEIGHT}q${(lean * 0.2).toFixed(0)} ${(-tall * 0.6).toFixed(0)} ${lean.toFixed(0)} ${(-tall).toFixed(0)}`;
  }).join("");
})();

/** Where the pole meets the pavement. The small print is down here. */
export function Ground() {
  return (
    <footer className="ground">
      <svg
        aria-hidden
        className="weeds"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMax slice"
      >
        <path d={WEEDS} />
      </svg>
      <div className="ground-print">
        <p>
          The recordings and the records are the cities’ own: Denver, Pittsburgh
          and Oakland, from their public meeting players and their clerks’
          public records. Congress’s votes are the House Clerk’s and the
          Senate’s own published files. Take One is not affiliated with any city
          or with Congress.
        </p>
        <p>
          Type: League Gothic, Overpass and Covered By Your Grace (SIL Open Font
          License), Special Elite (Apache License 2.0).
        </p>
      </div>
    </footer>
  );
}
