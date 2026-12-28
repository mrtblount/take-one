import { useRef, useState } from "react";
import { useParams } from "react-router";
import type { PoleView } from "../../convex/views";
import { usePole, useTornCounts, useTowns } from "../data/hooks";
import { meetingsOf, type Town } from "../data/towns";
import { Search } from "../find/Search";
import { useGoToAnchor } from "../find/useGoToAnchor";
import { Flyer } from "../flyer/Flyer";
import { leadFlyer } from "../flyer/next";
import { JobSheets } from "../going-up/JobSheets";
import { doing, howItWasMade } from "../going-up/made";
import {
  useGoingUp,
  useMakingRoom,
  type GoingUp,
} from "../going-up/useGoingUp";
import { count, longDate } from "../lib/format";
import { Checked } from "../scene/Checked";
import { Days } from "../scene/Days";
import { Decisions } from "../scene/Decisions";
import { Notice } from "../scene/Notice";
import { PeopleHere } from "../scene/PeopleHere";
import { GoingUpPlate } from "../scene/Plates";
import { Scene } from "../scene/Scene";
import { Statement } from "../scene/Statement";
import { useHeldStart } from "../street/held";
import { Nothing } from "./Nothing";

/** One meeting: every decision it made, stapled down the pole, the most divided votes first. */
export function PolePage() {
  const { key = "" } = useParams();
  const pole = usePole(key);
  const towns = useTowns();
  // The meeting the pole stood bare for before it got here, for as long as it is the one up. Its paper
  // comes on by itself when it arrives (going.css). One that was here as the pole was reached was not late.
  const [late, setLate] = useState<string>();
  const stillLate = pole === undefined || late === key ? key : undefined;
  if (late !== stillLate) setLate(stillLate);
  if (pole === null) return <Nothing title="There is no pole here." />;
  if (!pole) {
    // The street usually knows whose meeting this is before the meeting itself is here.
    const town = towns?.find((candidate) =>
      meetingsOf(candidate).some((meeting) => meeting.key === key),
    );
    return (
      <Scene
        beside={
          town && (
            <div className="meeting">
              <Days town={town} here={key} />
            </div>
          )
        }
        loading
      >
        {null}
      </Scene>
    );
  }
  // Keyed, because what has gone up while the visitor watched belongs to one pole.
  return <Pole key={key} pole={pole} late={late === key} />;
}

type PoleProps = {
  pole: PoleView;
  /** The pole was already standing, bare, when this meeting got here. */
  late?: boolean;
};

export function Pole({ pole, late }: PoleProps) {
  const up = useGoingUp(pole);
  const { slug } = pole.city;
  const town = useTowns()?.find(({ city }) => city.slug === slug);
  return (
    <Scene
      beside={
        <Meeting pole={pole} town={town} flyers={up.flyers} busy={up.busy} />
      }
    >
      <Flyers pole={pole} up={up} late={late} />
    </Scene>
  );
}

type MeetingProps = {
  pole: PoleView;
  town: Town | undefined;
} & Pick<GoingUp, "flyers" | "busy">;

/** Whose meeting this was, and what they decided, short enough to scan. */
export function Meeting({ pole, town, flyers, busy }: MeetingProps) {
  const { city, held, meeting, stage } = pole;
  const torn = useTornCounts(meeting.key)?.total ?? 0;
  return (
    <div className="meeting">
      <title>
        {`${city.name} ${city.body}, ${longDate(meeting.date)} | Take One`}
      </title>
      <Statement
        meeting={meeting}
        city={city.name}
        flyers={flyers.length}
        held={held.length}
        busy={busy}
      />
      {busy && (
        <GoingUpPlate>
          {doing(stage === "posted" ? "cutting" : stage)}
        </GoingUpPlate>
      )}
      <PeopleHere pole={city.slug} />
      <Days town={town} here={meeting.key} />
      {flyers.length > 1 && <Decisions flyers={flyers} />}
      {torn > 0 && (
        <p className="torn-here">{count(torn, "tab")} torn off so far.</p>
      )}
    </div>
  );
}

type FlyersProps = PoleProps & { up: GoingUp };

export function Flyers({ pole, up, late }: FlyersProps) {
  const { held, made, meeting } = pole;
  const { flyers, arrived, busy } = up;
  const lead = busy ? null : leadFlyer(pole);
  const stack = useRef<HTMLDivElement>(null);
  useMakingRoom(stack, flyers.map(({ id }) => id).join(" "));
  useHeldStart(stack, !!late);
  useGoToAnchor();

  return (
    <>
      <div ref={stack} className="stack" data-late={late || undefined}>
        {busy && <JobSheets pole={pole} />}
        {flyers.map((flyer) => (
          <Flyer
            key={flyer.id}
            pole={pole}
            flyer={flyer}
            cue={flyer.id === lead?.id}
            place={flyer.order}
            arrived={arrived.has(flyer.id)}
          />
        ))}
      </div>
      <Search />
      {(!busy || held.length > 0) && (
        <Notice name={`${meeting.key} foot`} torn="bottom">
          {flyers.length ? (
            <Checked />
          ) : (
            <>
              <p>
                Nothing is stapled here yet. A flyer goes up when every check on
                it has passed.
              </p>
              <p>
                <a href={meeting.playerUrl}>
                  Listen to the recording of this meeting
                </a>
              </p>
            </>
          )}
          {!busy && <p className="made">{howItWasMade(made)}</p>}
          {held.length > 0 && <Held held={held} />}
        </Notice>
      )}
    </>
  );
}

function Held({ held }: Pick<PoleView, "held">) {
  return (
    <details className="held">
      <summary>Held back: {count(held.length, "decision")}</summary>
      <p>
        A check failed, or the clerk&rsquo;s record says something else was
        decided, so these are not on the pole.
      </p>
      <ul className="ruled">
        {held.map(({ id, fileNumber, title, reasons }) => (
          <li key={id}>
            {title}
            {fileNumber && ` (File ${fileNumber})`}
            <ul className="held-reasons">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </details>
  );
}
