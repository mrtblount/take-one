/** Where the four insulators are on a crossarm, in hundredths of its width either side of the middle. */
const INSULATORS = [-41, -20, 20, 41];
const SAGS = [58, 74, 66, 82];

/** Wires at one pole of a whole street: the ones that come down to it, and the ones on to the next. */
export function Span() {
  return (
    <span className="span">
      {INSULATORS.map((x, i) => (
        <span key={x} style={{ "--x": x }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d={`M0 0Q${30 + i * 6} ${70 + i * 5} 100 100`} />
          </svg>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d={`M0 0Q50 ${SAGS[i] * 2} 100 0`} />
          </svg>
        </span>
      ))}
    </span>
  );
}
