import { Link } from "react-router";

/** The quiet claim that everything else rests on. */
export function Checked() {
  return (
    <p>
      <Link to="/how">Every tab was checked by code before it went up.</Link>
    </p>
  );
}
