import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { count } from "../lib/format";
import { prefersStillness, useMedia } from "../lib/media";
import { useAtMiddle } from "../lib/middle";
import { CHAMBER, headlineOf, stampOf, type RollCall } from "./words";

/** How a roll call came out, in one line of a list: "House: failed, 182 to 150". */
export const cameOut = ({ chamber, result, yeas, nays }: RollCall) =>
  `${CHAMBER[chamber].name}: ${stampOf(result).toLowerCase()}${yeas + nays ? `, ${yeas}\u00a0to\u00a0${nays}` : ""}`;

type Props = {
  rollCalls: RollCall[];
  start?: number;
  /** The key of the one in front of the reader. */
  here: string | null;
};

/** Roll calls by name, each a way to its flyer, with the one in front of the reader blacked out. */
function Lines({ rollCalls, start, here }: Props) {
  return (
    <ol start={start}>
      {rollCalls.map((rollCall) => (
        <li key={rollCall.key} data-here={rollCall.key === here || undefined}>
          <Link to={{ hash: rollCall.key }}>{headlineOf(rollCall)}</Link>
          <p>{cameOut(rollCall)}</p>
        </li>
      ))}
    </ol>
  );
}

/** The day's votes by name: what was decided first, and after it the steps on the way to a decision. */
export function Listed({
  decisions,
  steps,
}: {
  decisions: RollCall[];
  steps: RollCall[];
}) {
  const roomy = useMedia("(width >= 68rem)");
  const here = useAtMiddle([...decisions, ...steps].map(({ key }) => key));
  const list = useRef<HTMLDivElement>(null);
  // Keep the reader's place in the list in sight as they go down the pole.
  useEffect(() => {
    const line = list.current?.querySelector<HTMLElement>("[data-here]");
    list.current?.scrollTo({
      top: line ? line.offsetTop - list.current.clientHeight / 3 : 0,
      behavior: prefersStillness() ? "instant" : "smooth",
    });
  }, [here]);
  return (
    <details className="decisions" open={roomy}>
      <summary>
        {count(decisions.length + steps.length, "vote")} that day
      </summary>
      <div ref={list} className="decisions-all">
        <Lines rollCalls={decisions} here={here} />
        {steps.length > 0 && (
          <>
            <p className="decisions-steps">
              {count(steps.length, "vote")} on procedure
            </p>
            <Lines rollCalls={steps} start={decisions.length + 1} here={here} />
          </>
        )}
      </div>
    </details>
  );
}
