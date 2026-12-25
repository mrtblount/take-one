// How wide each capital of Overpass is at the weight of the street signs, in thousandths of the type
// size, read once from the font. Every other letter in a name is close to TYPICAL.
const ADVANCE: Record<string, number> = {
  " ": 253,
  ".": 246,
  "'": 250,
  "’": 253,
  "-": 417,
  C: 637,
  E: 628,
  F: 577,
  I: 298,
  J: 559,
  L: 567,
  M: 810,
  P: 640,
  S: 616,
  T: 605,
  W: 849,
  Z: 637,
};
const TYPICAL = 707;
/** Letters on a sign are set a little apart, as .blade does in scene.css. */
const APART = 20;

const widthOf = (text: string) =>
  [...text.toUpperCase()].reduce(
    (total, letter) => total + (ADVANCE[letter] ?? TYPICAL) + APART,
    0,
  ) / 1000;

type City = { name: string; state: string };

/** How wide a city's name is on a sign, in ems, with its state after it in small letters. */
export const widthOnSign = ({ name, state }: City) =>
  widthOf(`${name} `) + widthOf(state) * 0.55;
