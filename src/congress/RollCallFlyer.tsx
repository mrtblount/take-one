import { useId } from "react";
import { Hung } from "../flyer/Hung";
import { Stamp } from "../flyer/Stamp";
import { across, Tabs } from "../flyer/Tabs";
import { count, longDate } from "../lib/format";
import { useTornIds } from "../pocket/torn";
import type { Place } from "./places";
import { idOf } from "./tab";
import { TabOfMember } from "./TabOfMember";
import {
  billPage,
  CHAMBER,
  headlineOf,
  inOrder,
  nextToTake,
  paperOf,
  stampOf,
  type RollCall,
} from "./words";

type Props = {
  place: Place;
  rollCall: RollCall;
  /** Point at the best tab to take next. One flyer on a page does this. */
  cue?: boolean;
  /** How far down the pole it hangs, counting from 0. */
  at: number;
};

/** One vote in Congress, on the same paper as a council's: what it did, how it came out, and this state's tabs. */
export function RollCallFlyer({ place, rollCall, cue = false, at }: Props) {
  const headline = useId();
  const torn = useTornIds();
  const { key, chamber, number, said, sourceUrl, measure, billKey } = rollCall;
  const ballots = inOrder(rollCall.ballots);
  const isTorn = (ballot: (typeof ballots)[number]) =>
    torn.has(idOf({ place, rollCall, ballot }));
  const { narrow, wide } = across(ballots.length);
  const rows = Math.ceil(ballots.length / narrow);
  // Two rows leave room for the words between them. More do not, so there it points at the last row.
  const last =
    rows > 2
      ? Math.min(
          ballots.length - narrow * (rows - 1),
          ballots.length - wide * (Math.ceil(ballots.length / wide) - 1),
        )
      : ballots.length;
  const next = cue ? nextToTake(ballots, isTorn, last) : null;
  const bill = billPage(billKey);
  const { full, one, file } = CHAMBER[chamber];

  return (
    <Hung
      id={key}
      kind="decision"
      paper={paperOf(rollCall)}
      top={[full, longDate(rollCall.date)]}
      headline={headlineOf(rollCall)}
      headlineId={headline}
      cue={cue}
      note="one flyer, one vote in Congress"
      place={at}
      settled
      long={rows > 2}
      fringe={
        ballots.length > 0 && (
          <Tabs
            tabs={ballots.map((ballot) => {
              const tab = { place, rollCall, ballot };
              const id = idOf(tab);
              return {
                id,
                lastName: ballot.lastName,
                tab: <TabOfMember tab={tab} torn={torn.has(id)} />,
              };
            })}
            cue={
              next
                ? {
                    tabId: idOf({ place, rollCall, ballot: next }),
                    words: ballots.some(isTorn) ? "take another" : "take one",
                    note: (
                      <>
                        one tab,{" "}
                        <span className="whitespace-nowrap">
                          one {one}&rsquo;s vote
                        </span>
                      </>
                    ),
                  }
                : undefined
            }
          />
        )
      }
    >
      <div className="flyer-body">
        <div className="toner">
          <p className="flyer-gist">{said}</p>
          <p className="flyer-file">
            {CHAMBER[chamber].name} roll call {number}, from the{" "}
            <a href={sourceUrl} target="_blank" rel="noreferrer">
              {file}
            </a>
            .{" "}
            {bill && measure && (
              <>
                Read{" "}
                <a
                  href={bill}
                  target="_blank"
                  rel="noreferrer"
                  className="whitespace-nowrap"
                >
                  {measure}
                </a>
                .
              </>
            )}
          </p>
        </div>
        <WholeCount rollCall={rollCall} />
      </div>
      <p className="flyer-ours toner">
        {ballots.length
          ? `How ${place.name}’s ${count(ballots.length, one)} voted`
          : `No tab for ${place.name}: ${chamber === "senate" ? "it has no senators" : "its member of the House has no vote on this"}`}
      </p>
    </Hung>
  );
}

/** The result, and the count of the whole chamber, which is not the count of the tabs. */
function WholeCount({ rollCall }: { rollCall: RollCall }) {
  const { chamber, result, yeas, nays, present, needs } = rollCall;
  const counted = yeas + nays > 0;
  return (
    <div className="flyer-result">
      <Stamp>{stampOf(result)}</Stamp>
      <div className="flyer-tally">
        <p className="flyer-count flyer-count-long toner">
          {counted ? (
            <>
              {yeas} <small>to</small> {nays}
            </>
          ) : (
            <>
              {present} <small>present</small>
            </>
          )}
        </p>
        <p className="flyer-abstained toner">
          in the whole {CHAMBER[chamber].name}
          {(needs === "two thirds" || needs === "three fifths") && (
            <>
              <br />
              it needed {needs}
            </>
          )}
        </p>
      </div>
    </div>
  );
}
