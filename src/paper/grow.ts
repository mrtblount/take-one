// The site ships no pictures. The pole, the paper and the photocopier's toner are grown here from
// seeded noise, once per visit, in a worker (textures.worker.ts). They are then ordinary bitmaps,
// so scrolling a tall pole costs nothing. Live SVG filters looked the same and were far slower.
import { random, smoothNoise } from "./random";

type Rgb = readonly [number, number, number];

/** From the inside of a crack to sun-bleached fibre. */
const WOOD: readonly Rgb[] = [
  [19, 15, 12],
  [55, 47, 39],
  [101, 90, 77],
  [149, 137, 121],
  [197, 186, 169],
];

function sheet(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("This browser cannot draw in a worker.");
  return { canvas, pen };
}

/** Weathered pole: long grain, lit from the left, with drying cracks. Repeats down the pole. */
export function growWood(width: number, height: number): OffscreenCanvas {
  const { canvas, pen } = sheet(width, height);
  const image = pen.createImageData(width, height);
  const pixels = image.data;
  const next = random(99);

  const layer = (seed: number, cellX: number, cellY: number) => {
    const rows = Math.max(1, Math.round(height / cellY));
    const noise = smoothNoise(seed, Math.ceil(width / cellX) + 8, rows);
    return (x: number, y: number) => noise(x / cellX + 4, (y * rows) / height);
  };
  const lean = layer(3, 210, 720);
  const sway = layer(5, 60, 240);
  const hair = layer(11, 1.4, 90);
  const fibre = layer(12, 3.8, 290);
  const ridge = layer(13, 12, 480);
  const plank = layer(14, 74, 720);
  const stain = layer(15, 150, 180);
  const followGrain = (x: number, y: number) =>
    x + 34 * (lean(x, y) - 0.5) + 7 * (sway(x, y) - 0.5);

  /** How bright one row of the pole is. A fibre's left side faces the light; its right side does not. */
  const rowAt = (y: number) => {
    const row = new Float32Array(width);
    let lastFibre = fibre(followGrain(-1, y), y);
    let lastRidge = ridge(followGrain(-1, y), y);
    for (let x = 0; x < width; x++) {
      const u = followGrain(x, y);
      const f = fibre(u, y);
      const r = ridge(u, y);
      row[x] =
        0.02 +
        0.3 * hair(u, y) +
        0.24 * f +
        0.19 * r +
        0.32 * plank(u, y) -
        0.18 * (stain(x, y) - 0.5) +
        0.62 * (f - lastFibre) +
        1.5 * (r - lastRidge);
      lastFibre = f;
      lastRidge = r;
    }
    return row;
  };

  // Grain changes slowly down the pole, so one row in six is worked out and the rest are blended.
  const STEP = 6;
  let above = rowAt(0);
  for (let y = 0; y < height; y += STEP) {
    const below = rowAt((y + STEP) % height);
    for (let k = 0; k < STEP && y + k < height; k++) {
      const mix = k / STEP;
      for (let x = 0; x < width; x++) {
        const grit = (next() - 0.5) * 0.09;
        const tone =
          Math.min(
            0.999,
            Math.max(0, above[x] + (below[x] - above[x]) * mix + grit),
          ) * 4;
        const stop = Math.floor(tone);
        const part = tone - stop;
        const from = WOOD[stop];
        const to = WOOD[stop + 1];
        const at = ((y + k) * width + x) * 4;
        pixels[at] = from[0] + (to[0] - from[0]) * part;
        pixels[at + 1] = from[1] + (to[1] - from[1]) * part;
        pixels[at + 2] = from[2] + (to[2] - from[2]) * part;
        pixels[at + 3] = 255;
      }
    }
    above = below;
  }
  pen.putImageData(image, 0, 0);

  /** A drying crack: a long split that follows the grain and tapers to nothing at both ends. */
  const crack = (x: number, top: number, length: number, widest: number) => {
    const steps = Math.ceil(length / 14);
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    let drift = 0;
    for (let i = 0; i <= steps; i++) {
      const along = i / steps;
      const y = top + length * along;
      drift += (next() - 0.5) * 1.1;
      const gape =
        widest * Math.sin(Math.PI * along) ** 0.7 * (0.7 + 0.6 * next());
      const centre = 2 * x - followGrain(x, y % height) + drift;
      left.push([centre - gape / 2, y]);
      right.push([centre + gape / 2 + 0.4, y]);
    }
    const fill = (
      one: [number, number][],
      other: [number, number][],
      colour: string,
    ) => {
      pen.beginPath();
      for (const [px, py] of one) pen.lineTo(px, py);
      for (const [px, py] of [...other].reverse()) pen.lineTo(px, py);
      pen.closePath();
      pen.fillStyle = colour;
      pen.fill();
    };
    // Drawn twice, one tile apart, so a crack that runs off the bottom carries on at the top.
    for (const shift of [0, -height]) {
      pen.save();
      pen.translate(0, shift);
      const lip = right.map(([px, py]): [number, number] => [
        px + 1.3 + widest * 0.12,
        py,
      ]);
      fill(right, lip, "rgba(222, 211, 194, 0.34)");
      fill(left, right, "rgba(12, 8, 6, 0.94)");
      pen.restore();
    }
  };
  for (let i = 0; i < 9; i++) {
    crack(
      width * (0.05 + 0.9 * next()),
      height * next(),
      height * (0.18 + 0.42 * next()),
      1.6 + 4.6 * next() ** 2,
    );
  }
  for (let i = 0; i < 60; i++) {
    crack(
      width * next(),
      height * next(),
      height * (0.02 + 0.11 * next()),
      0.5 + 1.3 * next(),
    );
  }
  return canvas;
}

/** What a photocopier does to a clean sheet: tooth, a few fibres, dust from the glass. Mostly clear. */
export function growPaper(size: number): OffscreenCanvas {
  const { canvas, pen } = sheet(size, size);
  const image = pen.createImageData(size, size);
  const pixels = image.data;
  const next = random(7);
  const ripple = smoothNoise(21, 5, 5);
  const cockle = smoothNoise(22, 13, 11);
  const relief = (x: number, y: number) =>
    ripple((x * 5) / size, (y * 5) / size) +
    0.4 * cockle((x * 13) / size, (y * 11) / size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const lit =
        (relief(x + 2, y + 2) - relief(x, y)) * 2.1 + (next() - 0.5) * 0.11;
      const at = (y * size + x) * 4;
      const tone = lit > 0 ? 255 : 0;
      pixels[at] = pixels[at + 1] = pixels[at + 2] = tone;
      pixels[at + 3] = Math.min(
        56,
        Math.abs(lit) * 255 * (lit > 0 ? 1.3 : 0.8),
      );
    }
  }
  pen.putImageData(image, 0, 0);

  pen.lineWidth = 0.7;
  for (let i = 0; i < size / 5; i++) {
    const x = size * next();
    const y = size * next();
    const turn = next() * Math.PI * 2;
    const length = 5 + 13 * next();
    pen.strokeStyle =
      next() > 0.5 ? "rgba(0, 0, 0, 0.09)" : "rgba(255, 255, 255, 0.2)";
    pen.beginPath();
    pen.moveTo(x, y);
    pen.quadraticCurveTo(
      x + Math.cos(turn) * length * 0.6,
      y + Math.sin(turn) * length * 0.6,
      x + Math.cos(turn + 0.7) * length,
      y + Math.sin(turn + 0.7) * length,
    );
    pen.stroke();
  }
  for (let i = 0; i < size / 9; i++) {
    pen.fillStyle = `rgba(20, 17, 14, ${0.25 + 0.55 * next()})`;
    pen.beginPath();
    pen.arc(
      size * next(),
      size * next(),
      0.35 + 0.75 * next() ** 3,
      0,
      Math.PI * 2,
    );
    pen.fill();
  }
  return canvas;
}

/**
 * Toner coverage, used as a mask over printed words. Fully opaque is solid black; the pinholes and
 * thin patches let the paper through. `wear` runs from 0 (a good copy) to 1 (a dry rubber stamp).
 */
export function growToner(
  size: number,
  seed: number,
  wear: number,
): OffscreenCanvas {
  const { canvas, pen } = sheet(size, size);
  const image = pen.createImageData(size, size);
  const pixels = image.data;
  const next = random(seed);
  const cloud = smoothNoise(seed + 1, 7, 6);
  const patch = smoothNoise(seed + 2, 34, 30);
  const speck = smoothNoise(
    seed + 3,
    Math.round(size / 1.9),
    Math.round(size / 1.9),
  );
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const thin =
        0.62 * cloud((x * 7) / size, (y * 6) / size) +
        0.38 * patch((x * 34) / size, (y * 30) / size);
      const hole = speck(x / 1.9, y / 1.9) * 0.8 + next() * 0.2;
      const limit = 0.93 - wear * 0.3 - thin * (0.16 + wear * 0.24);
      const coverage =
        hole > limit ? 1 - Math.min(1, (hole - limit) * (5 + wear * 6)) : 1;
      pixels[(y * size + x) * 4 + 3] =
        255 * coverage * (1 - thin * (0.07 + wear * 0.16));
    }
  }
  pen.putImageData(image, 0, 0);
  return canvas;
}
