const STROKES = [
  "M10 7L8 42",
  "M22 5L21 43",
  "M34 8L33 41",
  "M46 6L45 43",
  "M2 34L57 13",
];

/** Past this many, the marks stop being quicker to read than the number. */
const MOST_MARKS = 60;

/** A count kept by hand: four strokes and a bar for every five. Nothing at all when there is nothing to count. */
export function Tally({ count }: { count: number }) {
  if (count === 0 || count > MOST_MARKS) return null;
  const fives = Array.from({ length: Math.ceil(count / 5) }, (_, i) =>
    Math.min(5, count - i * 5),
  );
  return (
    <span aria-hidden className="tally">
      {fives.map((marks, i) => (
        <svg key={i} viewBox="0 0 62 48">
          {STROKES.slice(0, marks).map((d) => (
            <path key={d} d={d} pathLength="1" />
          ))}
        </svg>
      ))}
    </span>
  );
}
