import { byMonth } from "../data/towns";
import { monthOf } from "../lib/format";
import type { Sheet } from "./sheet";

/** The way down to an older month, once there is more than one. */
export function Months({ sheet: { days } }: { sheet: Sheet }) {
  const months = byMonth(days);
  if (months.length < 2) return null;
  return (
    <nav className="tally-months" aria-label="Months on this sheet">
      {months.map(({ month, of: [first] }) => (
        <a key={month} href={`#${first.key}`}>
          {monthOf(first.date)}
        </a>
      ))}
    </nav>
  );
}
