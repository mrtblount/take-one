import { usePoles } from "../data/hooks";
import { Ledger } from "../votes/Ledger";
import { Months } from "../votes/Months";
import { sheetOf } from "../votes/sheet";

const DAYS = [
  "2027-02-08",
  "2027-01-25",
  "2027-01-11",
  "2026-12-21",
  "2026-12-14",
  "2026-11-23",
  "2026-11-09",
  "2026-10-26",
];

/** Development only. Two real meetings, over and over on made-up days, to see months of them on one sheet. */
export function Component() {
  const { poles } = usePoles(["denver-13112", "denver-13100"]);
  if (poles.length < 2) return null;
  const sheet = sheetOf(
    DAYS.map((date, i) => {
      const pole = poles[i % 2];
      return {
        ...pole,
        meeting: { ...pole.meeting, key: `test-${date}`, date },
      };
    }),
  );
  return (
    <div className="board">
      <article className="tally-sheet sheet" data-paper="white">
        <title>Layout test | Take One</title>
        <p>Layout test. The days on this sheet are made up.</p>
        <Months sheet={sheet} />
        <Ledger sheet={sheet} city="denver" />
      </article>
    </div>
  );
}
