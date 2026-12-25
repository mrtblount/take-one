import { random } from "./random";

/** Points along a torn edge, as depths from 0 to 1, evenly spaced from one side to the other. */
export function tornLine(seed: number, steps: number): number[] {
  const next = random(seed);
  const slope = next() - 0.5;
  let drift = 0;
  return Array.from({ length: steps + 1 }, (_, i) => {
    drift = drift * 0.6 + (next() - 0.5) * 0.7;
    const tooth = (next() - 0.5) * 0.35;
    return Math.min(
      1,
      Math.max(0, 0.5 + slope * (i / steps - 0.5) + drift + tooth),
    );
  });
}

const at = (i: number, steps: number) => `${((i / steps) * 100).toFixed(1)}%`;

/** A strip of paper cut from a fringe by hand: a torn or straight top, and scissor cuts that wander. */
export function stripPath(
  seed: number,
  torn: number[] | null,
  depth: number,
): string {
  const next = random(seed + 1);
  const steps = torn ? torn.length - 1 : 1;
  const top = torn
    ? torn.map((d, i) => `${at(i, steps)} ${(d * depth).toFixed(1)}px`)
    : ["0.4px 0px", "calc(100% - 0.4px) 0px"];
  // The cuts open up towards the loose end.
  const inset = (least: number, most: number) =>
    (least + next() * (most - least)).toFixed(1);
  return `polygon(${[
    ...top,
    `calc(100% - ${inset(0.8, 2.2)}px) 48%`,
    `calc(100% - ${inset(1, 4)}px) calc(100% - ${inset(0, 6)}px)`,
    `${inset(1, 4)}px calc(100% - ${inset(0, 6)}px)`,
    `${inset(0.8, 2.2)}px 54%`,
  ].join(", ")})`;
}

/** What is left on the flyer: straight sides, and the other half of the same torn edge. */
export function stubPath(torn: number[], depth: number): string {
  const steps = torn.length - 1;
  const bottom = torn.map(
    (d, i) => `${at(i, steps)} calc(100% - ${((1 - d) * depth).toFixed(1)}px)`,
  );
  return `polygon(0% 0%, 100% 0%, ${bottom.reverse().join(", ")})`;
}

/** A sheet with one side torn, for scraps, slips and the page of a single tab. */
export function tornSheet(
  seed: number,
  side: "top" | "left" | "bottom",
  depth: number,
  steps: number,
): string {
  const line = tornLine(seed, steps);
  const px = (d: number) => `${(d * depth).toFixed(1)}px`;
  const far = (d: number) => `calc(100% - ${(d * depth).toFixed(1)}px)`;
  if (side === "top")
    return `polygon(${line.map((d, i) => `${at(i, steps)} ${px(d)}`).join(", ")}, 100% 100%, 0% 100%)`;
  if (side === "left")
    return `polygon(${line.map((d, i) => `${px(d)} ${at(i, steps)}`).join(", ")}, 100% 100%, 100% 0%)`;
  return `polygon(0% 0%, 100% 0%, ${line.map((d, i) => `${at(steps - i, steps)} ${far(d)}`).join(", ")})`;
}
