// How wide each capital of League Gothic is, in thousandths of the type size, read once from the
// font. Knowing this up front means a line of wood type can be sized to fill the sheet while
// rendering, with nothing measured in the browser and nothing jumping when the font arrives.
const ADVANCE: Record<string, number> = {
  "\u00a0": 154,
  " ": 154,
  A: 389,
  B: 364,
  C: 358,
  D: 372,
  E: 327,
  F: 301,
  G: 363,
  H: 380,
  I: 188,
  J: 212,
  K: 375,
  L: 295,
  M: 484,
  N: 395,
  O: 358,
  P: 352,
  Q: 358,
  R: 357,
  S: 338,
  T: 332,
  U: 368,
  V: 362,
  W: 512,
  X: 374,
  Y: 358,
  Z: 316,
  0: 354,
  1: 240,
  2: 363,
  3: 352,
  4: 351,
  5: 342,
  6: 342,
  7: 307,
  8: 340,
  9: 342,
  ".": 157,
  ",": 151,
  ":": 177,
  ";": 177,
  "'": 151,
  "’": 151,
  "‘": 151,
  '"': 260,
  "“": 305,
  "”": 305,
  "!": 177,
  "?": 343,
  "&": 423,
  $: 306,
  "%": 500,
  "(": 274,
  ")": 274,
  "/": 352,
  "-": 217,
  "–": 394,
  "—": 475,
  "#": 614,
  "+": 518,
  "@": 426,
  "*": 331,
};
const TYPICAL = 350;

/** Height of a capital as a share of the type size. */
export const CAP_HEIGHT = 0.735;

/** The width of a line set in capitals, in ems. */
export function widthOf(line: string): number {
  // Accents sit above the letter and do not change its width.
  const bare = line.toUpperCase().normalize("NFD").replace(/\p{M}/gu, "");
  let total = 0;
  for (const letter of bare) total += ADVANCE[letter] ?? TYPICAL;
  return total / 1000;
}
