import type { ReactNode } from "react";
import type { TabPage } from "../../convex/views";
import { Stamp } from "./Stamp";

type Props = {
  outcome: TabPage["flyer"]["outcome"];
  /** Whatever has to be said beside the count so that nobody takes it for more than it is. */
  children?: ReactNode;
};

/** How it came out: the word, stamped, and the votes that were heard. */
export function Result({ outcome, children }: Props) {
  const { word, ayes, noes, abstain } = outcome;
  return (
    <div className="flyer-result">
      <Stamp>{word}</Stamp>
      <div className="flyer-tally">
        <p className="flyer-count toner">
          {ayes} <small>to</small> {noes}
        </p>
        {abstain > 0 && (
          <p className="flyer-abstained toner">{abstain} abstained</p>
        )}
        {children}
      </div>
    </div>
  );
}
