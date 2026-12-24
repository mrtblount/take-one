// Nothing here is random twice: a flyer hangs at the same angle, and tears along the same line,
// every time it is drawn.

/** mulberry32: a small seeded generator of numbers from 0 up to 1. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed from any text, such as a tab's id (FNV-1a). */
export function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Smooth noise on a lattice of `cols` by `rows` that wraps at its edges, so a tile made from it
 * repeats without a seam. Coordinates are in lattice cells.
 */
export function smoothNoise(
  seed: number,
  cols: number,
  rows: number,
): (u: number, v: number) => number {
  const next = random(seed);
  const lattice = Float32Array.from({ length: cols * rows }, next);
  return (u, v) => {
    const x = Math.floor(u);
    const y = Math.floor(v);
    const fx = u - x;
    const fy = v - y;
    const x0 = ((x % cols) + cols) % cols;
    const y0 = ((y % rows) + rows) % rows;
    const x1 = x0 + 1 === cols ? 0 : x0 + 1;
    const y1 = y0 + 1 === rows ? 0 : y0 + 1;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = lattice[y0 * cols + x0];
    const b = lattice[y0 * cols + x1];
    const c = lattice[y1 * cols + x0];
    const d = lattice[y1 * cols + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
