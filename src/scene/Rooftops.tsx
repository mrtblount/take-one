import { random } from "../paper/random";

const WIDTH = 1600;
const HEIGHT = 170;

/** The rest of the street, too far off to be more than a shape: gabled houses, a few with chimneys. */
const ROOFLINE = (() => {
  const next = random(31);
  const n = (value: number) => value.toFixed(0);
  let x = -20;
  let path = `M${x} ${HEIGHT}`;
  while (x < WIDTH) {
    const wide = 74 + next() * 88;
    const eaves = HEIGHT - 42 - next() * 34;
    const ridge = eaves - 24 - next() * 34;
    path += `L${n(x)} ${n(eaves)}`;
    if (next() > 0.45) {
      const at = x + wide * 0.24;
      const on = eaves + (ridge - eaves) * 0.48;
      path += `L${n(at)} ${n(on)}V${n(on - 26)}h11V${n(on - 5)}`;
    }
    path += `L${n(x + wide / 2)} ${n(ridge)}L${n(x + wide)} ${n(eaves)}V${n(HEIGHT - 22)}`;
    x += wide + 6 + next() * 34;
    path += `H${n(x)}`;
  }
  return `${path}V${HEIGHT}Z`;
})();

export function Rooftops() {
  return (
    <svg
      aria-hidden
      className="rooftops"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMax slice"
    >
      <path d={ROOFLINE} />
    </svg>
  );
}
