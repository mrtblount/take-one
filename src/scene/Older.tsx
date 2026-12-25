import { memo } from "react";
import { FADED } from "../paper/litter";
import { random } from "../paper/random";
import type { Under } from "../flyer/hang";

const WIDE = 300;
const TALL = 400;
const FRINGE = 330;
const STUBS = 11;

/** A sheet of paper with four sides that weather and other people's hands have been at. */
function ragged(next: () => number, bottom: number): string {
  const points: string[] = [];
  const side = (
    [x0, y0]: [number, number],
    [x1, y1]: [number, number],
    depth: number,
  ) => {
    const steps = Math.round(Math.hypot(x1 - x0, y1 - y0) / 16);
    for (let i = 0; i < steps; i++) {
      const along = i / steps;
      const off = () => (next() - 0.5) * 2 * depth;
      points.push(
        `${(x0 + (x1 - x0) * along + off()).toFixed(1)} ${(y0 + (y1 - y0) * along + off()).toFixed(1)}`,
      );
    }
  };
  side([4, 4], [WIDE - 4, 4], 0.7);
  side([WIDE - 4, 4], [WIDE - 4, bottom], 2.6);
  side([WIDE - 4, bottom], [4, bottom], 1);
  side([4, bottom], [4, 4], 1.6);
  return `M${points.join("L")}Z`;
}

/** The row of tabs along the bottom, every one of them long gone. */
function stubs(next: () => number): string {
  const wide = (WIDE - 8) / STUBS;
  return Array.from({ length: STUBS }, (_, i) => {
    const x = 4 + i * wide;
    const left = FRINGE + 8 + next() * 20;
    const right = FRINGE + 8 + next() * 20;
    return `M${(x + 1).toFixed(1)} ${FRINGE - 1}H${(x + wide - 1).toFixed(1)}V${right.toFixed(1)}L${(x + wide / 2).toFixed(1)} ${(left + right) / 2 + next() * 6 - 3}L${(x + 1).toFixed(1)} ${left.toFixed(1)}Z`;
  }).join("");
}

/** What it said has washed out: a headline you can no longer read, and some lines under it. */
function print(next: () => number) {
  const headline = Array.from({ length: 2 }, (_, i) => {
    const y = 48 + i * 42;
    let x = 24;
    let line = "";
    while (x < WIDE - 60) {
      const word = 26 + next() * 58;
      line += `M${x.toFixed(0)} ${y}H${Math.min(WIDE - 24, x + word).toFixed(0)}`;
      x += word + 9;
    }
    return line;
  }).join("");
  const text = Array.from(
    { length: 9 },
    (_, i) => `M24 ${132 + i * 19}H${(WIDE - 24 - next() * 90).toFixed(0)}`,
  ).join("");
  return { headline, text };
}

/**
 * An older flyer under this one, bleached and picked clean. It hangs from the same nail-scarred spot,
 * below every flyer that is up now, so that new paper always lies over old.
 */
export const Older = memo(function Older({ seed, at, side, turn }: Under) {
  const next = random(seed);
  const dyes = Object.values(FADED);
  const dye = dyes[Math.floor(next() * dyes.length)];
  const sheet = ragged(next, FRINGE);
  const fringe = stubs(next);
  const { headline, text } = print(next);
  return (
    <svg
      aria-hidden
      className="older"
      data-at={at}
      data-side={side}
      viewBox={`0 0 ${WIDE} ${TALL}`}
      style={{ rotate: `${turn.toFixed(1)}deg` }}
    >
      <path
        d={sheet + fringe}
        fill="#0c0806"
        opacity=".5"
        transform="translate(4 7)"
      />
      <path d={sheet + fringe} fill={dye} />
      <path d={headline} stroke="#1b1613" strokeWidth="29" opacity=".3" />
      <path d={text} stroke="#1b1613" strokeWidth="5" opacity=".26" />
    </svg>
  );
});
