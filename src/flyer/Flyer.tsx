import { useId, useMemo, useRef, useState } from "react";
import type { FlyerView, PoleView } from "../../convex/views";
import { useTornCounts } from "../data/hooks";
import { FlagButton } from "../flag/FlagButton";
import { Mark, ThisOne } from "../find/Mark";
import { count, longDate } from "../lib/format";
import { Note } from "../notes/Note";
import { useTornIds } from "../pocket/torn";
import { Older } from "../scene/Older";
import { Staple } from "../scene/Staple";
import { WoodType } from "../type/WoodType";
import { caveatsOn } from "./caveats";
import { Fringe } from "./Fringe";
import { hangOf } from "./hang";
import { nextToTake } from "./next";
import { Reasons } from "./Reasons";
import { Result } from "./Result";
import { Together } from "./Together";
import { useFit } from "./useFit";

/** Above the old paper and the job sheets, however long the pole is. */
const HIGHEST = 200;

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
  const { id, kind } = flyer;
  const hang = useMemo(() => hangOf({ id, kind }, place), [id, kind, place]);

  const hung = useRef<HTMLDivElement>(null);
  useFit(hung, place === 0, counts !== undefined);

  return (
    <div
      ref={hung}
      className="hung"
      data-first={place === 0 || undefined}
      data-side={hang.side}
      data-tucked={place > 0 || undefined}
      data-cued={cue || undefined}
      data-arriving={arrived || undefined}
      style={{
        "--tilt": `${hang.tilt.toFixed(2)}deg`,
        "--cut-to": hang.width.toFixed(3),
        "--tuck": `${hang.tuck}px`,
        "--fade": `${hang.fade}%`,
        "--crease-x": `${hang.creases.x.toFixed(0)}%`,
        "--crease-y": `${hang.creases.y.toFixed(0)}%`,
        "--stamp-turn": `${hang.stampTurn.toFixed(1)}deg`,
      }}
    >
      {hang.under.map((under) => (
        <Older key={under.seed} {...under} />
      ))}
      {cue && (
        <Note of="flyer" points="down" on="narrow">
          one flyer, one decision
        </Note>
      )}
      <article
        id={id}
        aria-labelledby={headline}
        className="flyer"
        data-paper={flyer.paper}
        data-flipped={hang.flipped || undefined}
        data-ear={hang.ear ? hang.side : undefined}
        style={{ zIndex: HIGHEST - place }}
      >
        <div className="sheet flyer-sheet">
          <ThisOne id={id} />
          <p className="flyer-top toner" data-top={hang.top}>
            <span>
              {pole.city.name} {pole.city.body}
            </span>
            <span>{longDate(pole.meeting.date)}</span>
          </p>
          <div className="relative">
            <WoodType as="h2" id={headline} className="toner">
              {flyer.headline}
            </WoodType>
            <Mark id={id} />
          </div>
          {flyer.state === "flagged" && (
            <p className="flyer-flagged">
              a reader says something here is wrong
            </p>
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
                {tornByAll > 0 && (
                  <>{count(tornByAll, "tab")} torn off so far. </>
                )}
                <FlagButton flyerId={id} />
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
        </div>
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
        {hang.pins.map(({ x, y, turn }) => (
          <Staple key={x} x={x} y={y} turn={turn} />
        ))}
      </article>
    </div>
  );
}
