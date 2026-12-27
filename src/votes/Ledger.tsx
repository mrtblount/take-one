import { Link } from "react-router";
import type { TabView } from "../../convex/views";
import { differs } from "../flyer/caveats";
import { partsOf } from "../lib/format";
import { DayLine, DecisionLine, HeldLine, Outcome } from "./Lines";
import type { Day, Sheet } from "./sheet";
import { inFull, printed } from "./words";

type Props = { sheet: Sheet; city: string };

/** The whole sheet at once: a line for every decision, and a column for every member. */
export function Ledger({ sheet: { voters, days }, city }: Props) {
  // The heads of the columns are tall enough for the longest name to stand up in.
  const longest = Math.max(
    ...voters.flatMap(({ lastName }) =>
      partsOf(lastName).map((part) => part.length),
    ),
  );
  return (
    <table
      className="ledger"
      style={{ "--voters": voters.length, "--longest": longest }}
    >
      <thead>
        <tr>
          <th scope="col">Decision</th>
          <th scope="col">Result</th>
          {voters.map(({ id, name, lastName }) => (
            <th key={id} scope="col">
              <Link
                to={{ pathname: `/votes/${city}`, search: `?member=${id}` }}
                aria-label={`${lastName}: only ${name}’s votes`}
              >
                {lastName}
              </Link>
            </th>
          ))}
        </tr>
      </thead>
      {days.map((day) => (
        <Meeting key={day.key} day={day} across={voters.length + 2} />
      ))}
    </table>
  );
}

function Meeting({ day, across }: { day: Day; across: number }) {
  return (
    <tbody>
      <tr>
        <th scope="rowgroup" colSpan={across} className="ledger-day">
          <div className="tally-day">
            <DayLine day={day} />
          </div>
        </th>
      </tr>
      {day.rows.map(({ flyer, boxes }) => (
        <tr key={flyer.id}>
          <th scope="row">
            <DecisionLine
              flyer={flyer}
              on={day.key}
              tabs={boxes.filter((box) => box !== null)}
            />
          </th>
          <td>
            <Outcome outcome={flyer.outcome} />
          </td>
          {boxes.map((box, i) => (
            <td key={i}>{box ? <Box tab={box} /> : <NoTab />}</td>
          ))}
        </tr>
      ))}
      {day.held.map((held) => (
        <tr key={held.id}>
          <td colSpan={across} className="tally-held">
            <HeldLine held={held} />
          </td>
        </tr>
      ))}
    </tbody>
  );
}

/** One member's vote on one decision. It goes to that tab's own page, where it can be heard. */
export function Box({ tab }: { tab: TabView }) {
  return (
    <Link
      to={`/tab/${tab.id}`}
      className="box"
      data-vote={tab.vote ?? "blank"}
      data-why={!!tab.remark || undefined}
      data-differs={differs(tab) || undefined}
      aria-label={inFull(tab)}
      title={inFull(tab)}
    >
      <span>{printed(tab)}</span>
    </Link>
  );
}

const NoTab = () => <span className="sr-only">No tab on this flyer</span>;
