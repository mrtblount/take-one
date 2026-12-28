import { useMemo, useRef, type ReactNode } from "react";
import type { FlyerView, Paper } from "../../convex/views";
import { Mark, ThisOne } from "../find/Mark";
import { SMALL_SCREEN, useMedia } from "../lib/media";
import { Note } from "../notes/Note";
import { TornHere } from "../pocket/TornHere";
import { Older } from "../scene/Older";
import { Staple } from "../scene/Staple";
import { WoodType } from "../type/WoodType";
import { hangOf } from "./hang";
import { useFit } from "./useFit";

/** Above the old paper and the job sheets, however long the pole is. */
const HIGHEST = 200;

type Props = {
  id: string;
  kind: FlyerView["kind"];
  paper: Paper;
  /** The two ends of the line across the top: whose decision it is, and the day. */
  top: [ReactNode, ReactNode];
  headline: string;
  /** The id its headline is given, which is what the flyer is called. */
  headlineId: string;
  /** Point at the best tab to take next. One flyer on a page does this. */
  cue: boolean;
  /** What a flyer is, in somebody's hand, over the first one on a phone. */
  note: ReactNode;
  /** How far down the pole it is, counting from 0. Lower flyers tuck under the tabs of the one above. */
  place: number;
  /** It went up while the visitor stood here. */
  arrived?: boolean;
  /** Everything that adds a line to it is in, so it can be cut to fit the window. */
  settled: boolean;
  /** Too many tabs for any window: it is not cut down for the sake of seeing them all. */
  long?: boolean;
  /** What is under the headline. */
  children: ReactNode;
  fringe: ReactNode;
  /** The ids of its tabs, to say which of them this visitor has. */
  tabs: string[];
};

/** One photocopied sheet, stapled up: how it hangs, its top line and headline, and the tabs along its foot. */
export function Hung({
  id,
  kind,
  paper,
  top,
  headline,
  headlineId,
  cue,
  note,
  place,
  arrived = false,
  settled,
  long = false,
  children,
  fringe,
  tabs,
}: Props) {
  const hang = useMemo(() => hangOf({ id, kind }, place), [id, kind, place]);
  const hung = useRef<HTMLDivElement>(null);
  const first = place === 0 && !long;
  useFit(hung, first, settled);
  // On a phone the first one is set lower, so that its tabs are in the first screen.
  const low = useMedia(SMALL_SCREEN) && place === 0;

  return (
    <div
      ref={hung}
      className="hung"
      data-first={first || undefined}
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
          {note}
        </Note>
      )}
      <article
        id={id}
        aria-labelledby={headlineId}
        className="flyer"
        data-paper={paper}
        data-flipped={hang.flipped || undefined}
        data-ear={hang.ear ? hang.side : undefined}
        style={{ zIndex: HIGHEST - place }}
      >
        <div className="sheet flyer-sheet">
          <ThisOne id={id} />
          <p className="flyer-top toner" data-top={hang.top}>
            <span>{top[0]}</span>
            <span>{top[1]}</span>
          </p>
          <div className="relative">
            <WoodType
              as="h2"
              id={headlineId}
              className="toner"
              height={low ? 0.24 : undefined}
            >
              {headline}
            </WoodType>
            <Mark id={id} />
          </div>
          {children}
          <TornHere tabs={tabs} />
        </div>
        {fringe}
        {hang.pins.map(({ x, y, turn }) => (
          <Staple key={x} x={x} y={y} turn={turn} />
        ))}
      </article>
    </div>
  );
}
