// Everything other people left on the pole: staples gone to rust, the holes where more used to be,
// and corners of old flyers still held down by them. Drawn as one small SVG that repeats down the pole.
import { random } from "./random";

type Scrap = {
  x: number;
  y: number;
  w: number;
  h: number;
  turn: number;
  dye: string;
  print?: number;
};

/** Copy paper after a few summers. */
export const FADED = {
  pink: "#c99aa9",
  canary: "#c9bc80",
  green: "#9fb18b",
  white: "#cbc5b6",
  blue: "#9db1b8",
};

/** The larger pieces, placed by eye so that they show around the edges of a flyer. */
const PIECES: Scrap[] = [
  { x: 6, y: 4, w: 150, h: 92, turn: 5, dye: FADED.white, print: 3 },
  { x: 590, y: 0, w: 128, h: 74, turn: -7, dye: FADED.green, print: 2 },
  { x: -14, y: 452, w: 92, h: 168, turn: -4, dye: FADED.pink, print: 4 },
  { x: 664, y: 330, w: 74, h: 126, turn: 6, dye: FADED.white, print: 3 },
  { x: 556, y: 716, w: 122, h: 58, turn: 8, dye: FADED.canary, print: 1 },
  { x: 70, y: 846, w: 64, h: 84, turn: -12, dye: FADED.blue },
  { x: 470, y: 1010, w: 168, h: 74, turn: -3, dye: FADED.pink, print: 2 },
  { x: 18, y: 1230, w: 108, h: 96, turn: 9, dye: FADED.white, print: 3 },
  { x: 618, y: 1330, w: 92, h: 118, turn: -6, dye: FADED.green, print: 2 },
];

export function drawLitter(width: number, height: number): string {
  const next = random(4);
  const between = (least: number, most: number) =>
    least + next() * (most - least);
  const n = (value: number) => value.toFixed(1);

  const staple = (x: number, y: number, turn: number) => {
    const long = between(11, 15);
    const rust = next();
    const metal = rust > 0.3 ? ["#4b2f1e", "#8a5a37"] : ["#4a4038", "#a49d92"];
    return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)})"><path d="M0 1.600h${n(long)}" stroke="#0c0806" stroke-opacity=".5" stroke-width="2.600"/><path d="M0 0h${n(long)}" stroke="${metal[0]}" stroke-width="2.200"/><path d="M1.500 -.4h${n(long - 3)}" stroke="${metal[1]}" stroke-width=".9"/></g>`;
  };

  /** Where a staple was pulled: two holes, and the rust that ran out of them. */
  const ghost = (x: number, y: number) =>
    [0, between(9, 13)]
      .map(
        (dx) =>
          `<path d="M${n(x + dx)} ${n(y)}v${n(between(5, 22))}" stroke="#6d3d1f" stroke-opacity=".34" stroke-width="1.800"/><circle cx="${n(x + dx)}" cy="${n(y)}" r="1.150" fill="#0c0806"/>`,
      )
      .join("");

  /** Four ragged sides. Torn by weather and by hand, so no two alike. */
  const ragged = (w: number, h: number) => {
    const points: string[] = [];
    const side = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      depth: number,
    ) => {
      const steps = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 11));
      for (let i = 0; i < steps; i++) {
        const along = i / steps;
        points.push(
          `${n(x0 + (x1 - x0) * along + between(-depth, depth))} ${n(y0 + (y1 - y0) * along + between(-depth, depth))}`,
        );
      }
    };
    side(0, 0, w, 0, 0.5);
    side(w, 0, w, h, 3);
    side(w, h, 0, h, 7);
    side(0, h, 0, 0, 1);
    return points.join(" ");
  };

  const scrap = ({ x, y, w, h, turn, dye, print = 0 }: Scrap) => {
    const shape = ragged(w, h);
    const lines = Array.from(
      { length: print },
      (_, i) =>
        `<path d="M${n(w * 0.12)} ${n(h * 0.2 + i * 13)}h${n(w * between(0.35, 0.68))}" stroke="#1b1613" stroke-opacity=".5" stroke-width="${i ? 3 : 8}"/>`,
    );
    return `<g transform="translate(${n(x)} ${n(y)}) rotate(${turn})"><polygon points="${shape}" fill="#0c0806" fill-opacity=".5" transform="translate(1.500 3)"/><polygon points="${shape}" fill="${dye}"/>${lines.join("")}${staple(w * 0.08, 7, between(-30, 30))}${w > 100 ? staple(w * 0.76, 9, between(-40, 20)) : ""}</g>`;
  };

  const nail = (x: number, y: number) =>
    `<path d="M${n(x)} ${n(y)}v${n(between(26, 60))}" stroke="#5d331b" stroke-opacity=".3" stroke-width="3"/><circle cx="${n(x)}" cy="${n(y)}" r="4.200" fill="#241a14"/><circle cx="${n(x - 1)}" cy="${n(y - 1.2)}" r="2" fill="#6d5644"/>`;

  const many = (count: number, draw: (x: number, y: number) => string) =>
    Array.from({ length: count }, () =>
      draw(between(0, width), between(0, height)),
    );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" fill="none">${[
    ...many(64, ghost),
    ...PIECES.map(scrap),
    ...many(12, (x, y) =>
      scrap({
        x,
        y,
        w: between(14, 38),
        h: between(10, 28),
        turn: between(-40, 40),
        dye: Object.values(FADED)[Math.floor(next() * 5)],
      }),
    ),
    ...many(84, (x, y) => staple(x, y, between(-65, 65))),
    ...many(5, nail),
  ].join("")}</svg>`;
}
