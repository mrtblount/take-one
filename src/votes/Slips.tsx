import { Link } from "react-router";
import type { TabView } from "../../convex/views";
import { differs } from "../flyer/caveats";
import { DayLine, DecisionLine, HeldLine, Outcome } from "./Lines";
import { Box } from "./Ledger";
import { pilesOf, type Sheet } from "./sheet";
import { inFull, printed } from "./words";

type Props = {
  sheet: Sheet;
  /** One member's votes. Otherwise everybody's, sorted into piles. */
  alone: boolean;
};

/**
 * The same sheet, one decision after another. A phone has no room for a column for every member, and
 * one member needs no columns at all.
 */
export function Slips({ sheet: { days }, alone }: Props) {
  return days.map((day) => (
    <section key={day.key} aria-labelledby={day.key} className="slips">
      <div className="tally-day">
        <DayLine day={day} />
      </div>
      <ul>
        {day.rows.map(({ flyer, boxes }) => {
          const tabs = boxes.filter((box) => box !== null);
          return (
            <li key={flyer.id} data-alone={alone || undefined}>
              {alone && <Box tab={tabs[0]} />}
              <div>
                <DecisionLine flyer={flyer} on={day.key} tabs={tabs} />
                {alone && tabs[0].remark && (
                  <p className="tally-why">says why</p>
                )}
              </div>
              <Outcome outcome={flyer.outcome} />
              {!alone && <Piles tabs={tabs} />}
            </li>
          );
        })}
        {!alone &&
          day.held.map((held) => (
            <li key={held.id} className="tally-held">
              <div>
                <HeldLine held={held} />
              </div>
            </li>
          ))}
      </ul>
    </section>
  ));
}

/** Who voted which way: a word, and the names under it. */
function Piles({ tabs }: { tabs: TabView[] }) {
  return (
    <dl className="piles">
      {pilesOf(tabs).map(({ vote, tabs: pile }) => (
        <div key={vote ?? "blank"}>
          <dt>
            <span className="box" data-vote={vote ?? "blank"}>
              <span>{vote ? printed(pile[0]) : "blank"}</span>
            </span>
          </dt>
          <dd>
            {pile.map((tab) => (
              <Link
                key={tab.id}
                to={`/tab/${tab.id}`}
                aria-label={`${tab.lastName}. ${inFull(tab)}`}
                data-why={!!tab.remark || undefined}
                data-differs={differs(tab) || undefined}
              >
                {tab.lastName}
              </Link>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
