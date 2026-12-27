import { useId, useState } from "react";
import type { FlyerView, PoleView } from "../../convex/views";
import { useTornCounts } from "../data/hooks";
import { FlagButton } from "../flag/FlagButton";
import { count, longDate } from "../lib/format";
import { useTornIds } from "../pocket/torn";
import { caveatsOn } from "./caveats";
import { Fringe } from "./Fringe";
import { Hung } from "./Hung";
import { nextToTake } from "./next";
import { Reasons } from "./Reasons";
import { Result } from "./Result";
import { Together } from "./Together";

type Props = {
  pole: PoleView;
  flyer: FlyerView;
  /** Point at the best tab to take next. One flyer on a page does this. */
  cue?: boolean;
  /** How far down the pole it is, counting from 0. Lower flyers tuck under the tabs of the one above. */
  place?: number;
  /** It went up while the visitor stood here. */
  arrived?: boolean;
};

/** What one roll call did to several items at once, to match the stamp. */
function decidedTogether({ passed, word }: FlyerView["outcome"]): string {
  if (!passed) return "These failed together, on one roll call.";
  // A bill "ordered published" has passed the first of its two votes.
  if (word === "ORDERED PUBLISHED")
    return "These cleared a first vote together, on one roll call.";
  return "These passed together, on one roll call.";
}

/** One decision, photocopied and stapled up: what it does, how it came out, and a tab for every vote. */
export function Flyer({
  pole,
  flyer,
  cue = false,
  place = 0,
  arrived = false,
}: Props) {
  const headline = useId();
  const reasons = useId();
  const [asked, setAsked] = useState(false);
  const torn = useTornIds();
  const counts = useTornCounts(pole.meeting.key);
  const tornByAll = counts?.flyers[flyer.id] ?? 0;
  const next = cue ? nextToTake(flyer, torn, pole.takeFirst) : null;
  const takenHere = flyer.tabs.some((tab) => torn.has(tab.id));
  const caveats = caveatsOn(flyer.tabs);

  return (
    <Hung
      id={flyer.id}
      kind={flyer.kind}
      paper={flyer.paper}
      top={[`${pole.city.name} ${pole.city.body}`, longDate(pole.meeting.date)]}
      headline={flyer.headline}
      headlineId={headline}
      cue={cue}
      note="one flyer, one decision"
      place={place}
      arrived={arrived}
      settled={counts !== undefined}
      tabs={flyer.tabs.map(({ id }) => id)}
      fringe={
        <Fringe
          pole={pole}
          flyer={flyer}
          torn={torn}
          cue={
            next
              ? {
                  tabId: next.id,
                  words: takenHere ? "take another" : "take one",
                }
              : undefined
          }
        />
      }
    >
      {flyer.state === "flagged" && (
        <p className="flyer-flagged">a reader says something here is wrong</p>
      )}
      <div className="flyer-body">
        <div className="toner">
          <p className="flyer-gist">
            {flyer.gist}
            {flyer.together &&
              ` ${decidedTogether(flyer.outcome)} The words are the clerk’s, cut short. Press one to read it in full.`}
          </p>
          <p className="flyer-file">
            {flyer.stage && <>{flyer.stage}. </>}
            <a
              href={flyer.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap"
            >
              {flyer.together || !flyer.fileNumber
                ? "The clerk’s record of this meeting"
                : `File ${flyer.fileNumber}`}
            </a>
            .{" "}
            {tornByAll > 0 && <>{count(tornByAll, "tab")} torn off so far. </>}
            <FlagButton flyerId={flyer.id} />
          </p>
        </div>
        <Result outcome={flyer.outcome}>
          {caveats.length > 0 && (
            <button
              type="button"
              className="caveats"
              aria-expanded={asked}
              aria-controls={reasons}
              onClick={() => setAsked(!asked)}
            >
              {caveats.map((words) => (
                <span key={words}>{words}</span>
              ))}
            </button>
          )}
        </Result>
      </div>
      {asked && caveats.length > 0 && (
        <Reasons id={reasons} tabs={flyer.tabs} voteAtMs={flyer.voteAtMs} />
      )}
      {flyer.together && <Together items={flyer.together} />}
    </Hung>
  );
}
