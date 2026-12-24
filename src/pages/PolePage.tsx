import { useEffect } from "react";
import { useParams } from "react-router";
import type { PoleView } from "../../convex/views";
import { usePole, useTornCounts } from "../data/hooks";
import { Flyer } from "../flyer/Flyer";
import { leadFlyer } from "../flyer/next";
import { count, duration, longDate } from "../lib/format";
import { useMedia } from "../lib/media";
import { Checked } from "../scene/Checked";
import { Notice } from "../scene/Notice";
import { PeopleHere } from "../scene/PeopleHere";
import { Scene } from "../scene/Scene";
import { Nothing } from "./Nothing";

/** One meeting: every decision it made, stapled down the pole in the order they were voted on. */
export function PolePage() {
  const { key = "" } = useParams();
  const pole = usePole(key);
  if (pole === null) return <Nothing title="There is no pole here." />;
  return (
    <Scene
      here={key}
      loading={pole === undefined}
      beside={pole && <Meeting pole={pole} />}
    >
      {pole && <Flyers pole={pole} />}
    </Scene>
  );
}

/** Whose meeting this was, and what they decided, short enough to scan. */
function Meeting({ pole: { city, meeting, flyers } }: { pole: PoleView }) {
  const where = `${city.name} ${city.body}`;
  const torn = useTornCounts(meeting.key)?.total ?? 0;
  // On a phone the list would push the flyers off the screen, so it starts folded.
  const roomy = useMedia("(width >= 68rem)");
  return (
    <div className="meeting">
      <title>{`${where}, ${longDate(meeting.date)} | Take One`}</title>
      <h1 className="blade">
        {city.name} <small>{city.state}</small>
      </h1>
      <p>
        {city.body}
        <br />
        {longDate(meeting.date)}
        <br />
        {duration(meeting.durationMs)}
        {torn > 0 && (
          <>
            <br />
            {count(torn, "tab")} torn off so far
          </>
        )}
      </p>
      <PeopleHere pole={meeting.key} />
      {flyers.length > 1 && (
        <details className="decisions" open={roomy}>
          <summary>{count(flyers.length, "flyer")} on this pole</summary>
          <ol>
            {flyers.map(({ id, headline, outcome }) => (
              <li key={id}>
                <a href={`#${id}`}>{headline}</a>
                <p>
                  {outcome.word.toLowerCase()}, {outcome.ayes} to {outcome.noes}
                </p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

export function Flyers({ pole }: { pole: PoleView }) {
  const { flyers, held, meeting } = pole;
  const lead = leadFlyer(pole);

  // A link to one flyer arrives before the flyer does, so go to it once it is up.
  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);

  return (
    <>
      <div className="stack">
        {flyers.map((flyer, i) => (
          <Flyer
            key={flyer.id}
            pole={pole}
            flyer={flyer}
            cue={flyer === lead}
            place={i}
          />
        ))}
      </div>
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
        {held.length > 0 && <Held held={held} />}
      </Notice>
    </>
  );
}

function Held({ held }: Pick<PoleView, "held">) {
  return (
    <details className="held">
      <summary>Held back: {count(held.length, "decision")}</summary>
      <p>A check failed, so these are not on the pole.</p>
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
