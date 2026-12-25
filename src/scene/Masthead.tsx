import { Link, NavLink } from "react-router";

/** The name, and the two other places to go. */
export function Masthead() {
  return (
    <header className="masthead">
      <Link to="/" className="masthead-name" aria-label="Take One, home">
        Take One
      </Link>
      <nav aria-label="Main">
        <NavLink to="/how">How it works</NavLink>
        <NavLink to="/ask">Ask for your town</NavLink>
      </nav>
    </header>
  );
}
