import { useEffect, useRef } from "react";
import { Link, useParams } from "react-router";
import type { FlyerView, PoleView } from "../../convex/views";
import { usePole, useTornCounts, useTowns } from "../data/hooks";
import { meetingsOf, type Town } from "../data/towns";
import { useGoToAnchor } from "../find/useGoToAnchor";
import { isBlank, missing } from "../flyer/caveats";
import { Flyer } from "../flyer/Flyer";
import { leadFlyer } from "../flyer/next";
import { JobSheets } from "../going-up/JobSheets";
import { doing, howItWasMade } from "../going-up/made";
import {
  useGoingUp,
  useMakingRoom,
  type GoingUp,
} from "../going-up/useGoingUp";
import { count, duration, longDate, shortDate, weekday } from "../lib/format";
import { prefersStillness, useMedia } from "../lib/media";
import { useAtMiddle } from "../lib/middle";
import { Checked } from "../scene/Checked";
import { Days } from "../scene/Days";
import { Notice } from "../scene/Notice";
import { PeopleHere } from "../scene/PeopleHere";
import { Day, GoingUpPlate } from "../scene/Plates";
import { Scene } from "../scene/Scene";
import { Nothing } from "./Nothing";

/** One meeting: every decision it made, stapled down the pole, the most divided votes first. */
export function PolePage() {
  const { key = "" } = useParams();
  const pole = usePole(key);
  const towns = useTowns();
  if (pole === null) return <Nothing title="There is no pole here." />;
  if (!pole) {
    // The street usually knows whose meeting this is before the meeting itself is here.
    const town = towns?.find((candidate) =>
      meetingsOf(candidate).some((meeting) => meeting.key === key),
    );
    return (
      <Scene
        here={town?.city.slug}
        beside={
          town && (
            <div className="meeting">
              <Sign city={town.city} town={town} here={key} />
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
  return <Pole key={key} pole={pole} />;
}

export function Pole({ pole }: { pole: PoleView }) {
  const up = useGoingUp(pole);
  const { slug } = pole.city;
  const town = useTowns()?.find(({ city }) => city.slug === slug);
  return (
    <Scene
      here={slug}
      beside={
        <Meeting pole={pole} town={town} flyers={up.flyers} busy={up.busy} />
      }
    >
      <Flyers pole={pole} up={up} />
    </Scene>
  );
}

type MeetingProps = {
  pole: PoleView;
  town: Town | undefined;
} & Pick<GoingUp, "flyers" | "busy">;

/** Whose meeting this was, and what they decided, short enough to scan. */
export function Meeting({ pole, town, flyers, busy }: MeetingProps) {
  const { city, meeting, stage } = pole;
  const torn = useTornCounts(meeting.key)?.total ?? 0;
  return (
    <div className="meeting">
      <title>
        {`${city.name} ${city.body}, ${longDate(meeting.date)} | Take One`}
      </title>
      <Sign city={city} town={town} here={meeting.key} />
      <p>
        {city.body}
        <br />
        {weekday(meeting.date)},{" "}
        <span className="whitespace-nowrap">{shortDate(meeting.date)}</span>
        <br />
        {duration(meeting.durationMs)}
        {torn > 0 && (
          <>
            <br />
            {count(torn, "tab")} torn off so far
          </>
        )}
      </p>
      {busy && (
        <GoingUpPlate>
          {doing(stage === "posted" ? "cutting" : stage)}
        </GoingUpPlate>
      )}
      <PeopleHere pole={city.slug} />
      {flyers.length > 1 && <Decisions flyers={flyers} date={meeting.date} />}
    </div>
  );
}

type SignProps = {
  city: Town["city"];
  town: Town | undefined;
  here: string;
};

/** Whose pole this is, and the days there are to choose from on it. */
function Sign({ city, town, here }: SignProps) {
  return (
    <>
      <h1 className="blade">
        {city.name} <small>{city.state}</small>
      </h1>
      <Days town={town} here={here} />
    </>
  );
}

/** Every flyer from this meeting by name, with the one in front of the reader blacked out. */
function Decisions({ flyers, date }: { flyers: FlyerView[]; date: string }) {
  // On a phone the list would push the flyers off the screen, so it starts folded.
  const roomy = useMedia("(width >= 68rem)");
  const here = useAtMiddle(flyers.map(({ id }) => id));
  const list = useRef<HTMLOListElement>(null);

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
        {count(flyers.length, "flyer")} from <Day date={date} under={date} />
      </summary>
      <ol ref={list}>
        {flyers.map(({ id, headline, outcome, tabs }) => (
          <li key={id} data-here={id === here || undefined}>
            <Link to={{ hash: id }}>{headline}</Link>
            <p>
              {[
                outcome.word.toLowerCase(),
                `${outcome.ayes}\u00a0to\u00a0${outcome.noes}`,
                missing(tabs.filter(isBlank).length),
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          </li>
        ))}
      </ol>
    </details>
  );
}

export function Flyers({ pole, up }: { pole: PoleView; up: GoingUp }) {
  const { held, made, meeting } = pole;
  const { flyers, arrived, busy } = up;
  const lead = busy ? null : leadFlyer(pole);
  const stack = useRef<HTMLDivElement>(null);
  useMakingRoom(stack, flyers.map(({ id }) => id).join(" "));
  useGoToAnchor();

  return (
    <>
      <div ref={stack} className="stack">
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
