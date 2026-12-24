import { useState, type FormEvent } from "react";
import { useAsk, useStreet, useWaiting } from "../data/hooks";
import type { WaitingMeeting } from "../data/types";
import { Stamp } from "../flyer/Stamp";
import { typed } from "../lib/form";
import { count as plural, shortDate } from "../lib/format";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { WoodType } from "../type/WoodType";

type Progress =
  { step: "writing" | "sending" | "refused" } | { step: "sent"; town: string };

/** Ask for a town. One field, one optional note, and how many have been asked for so far. */
export function Ask() {
  const { count, ask } = useAsk();
  const cities = useStreet()?.length;
  const waiting = useWaiting();
  const [progress, setProgress] = useState<Progress>({ step: "writing" });

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const town = typed(form, "town");
    if (!town) return;
    setProgress({ step: "sending" });
    try {
      await ask(town, typed(form, "note") || undefined);
      setProgress({ step: "sent", town });
    } catch {
      setProgress({ step: "refused" });
    }
  }

  return (
    <Scene
      beside={
        cities && (
          <p>
            {plural(cities, "city has", "cities have")} a pole so far. Say which
            town should be next.
          </p>
        )
      }
    >
      <title>Ask for your town | Take One</title>
      <Notice name="ask for a town" paper="pink" className="ask">
        <WoodType as="h1" className="toner" height={0.55}>
          Ask for your town
        </WoodType>
        {progress.step === "sent" ? (
          <div role="status" className="ask-done">
            <Stamp>Asked for</Stamp>
            <p>{progress.town} is on the list.</p>
            <button
              type="button"
              className="block-button"
              onClick={() => setProgress({ step: "writing" })}
            >
              Ask for another
            </button>
          </div>
        ) : (
          <form onSubmit={(event) => void send(event)} className="ask-form">
            <label>
              Town
              <input
                name="town"
                required
                maxLength={80}
                autoComplete="address-level2"
                placeholder="Springfield, Illinois"
              />
            </label>
            <label>
              <span>
                Anything we should know{" "}
                <small>(you can leave this empty)</small>
              </span>
              <textarea name="note" rows={3} maxLength={400} />
            </label>
            {progress.step === "refused" && (
              <p role="alert">That did not go through. Try once more.</p>
            )}
            <button
              type="submit"
              className="block-button"
              disabled={progress.step === "sending"}
            >
              Ask
            </button>
          </form>
        )}
        <div className="ask-count" aria-live="polite">
          {count !== undefined && (
            <>
              <Tally count={count} />
              <p>
                {count
                  ? `${plural(count, "town")} asked for so far`
                  : "No towns asked for yet"}
              </p>
            </>
          )}
        </div>
      </Notice>
      {!!waiting?.length && <Waiting meetings={waiting} />}
    </Scene>
  );
}

/** Meetings nobody has brought a recording of yet, and why that takes a person. */
export function Waiting({ meetings }: { meetings: WaitingMeeting[] }) {
  return (
    <Notice name="waiting">
      <WoodType as="h2" height={0.34}>
        Waiting for a recording
      </WoodType>
      <p>
        The video host these cities use asks robots to stay out, so Take One
        does not fetch recordings by itself. A person downloads each one from
        the city&rsquo;s own player and brings it.
      </p>
      <ul className="ruled">
        {meetings.map(({ city, date, title, playerUrl }) => (
          <li key={playerUrl}>
            <a href={playerUrl} target="_blank" rel="noreferrer">
              {city}, {shortDate(date)}
            </a>
            <br />
            {title}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/** Past this many the marks stop being quicker to read than the number. */
const MOST_MARKS = 60;

/** The count kept by hand: four strokes and a bar for every five. */
function Tally({ count }: { count: number }) {
  if (count === 0 || count > MOST_MARKS) return null;
  const fives = Array.from({ length: Math.ceil(count / 5) }, (_, i) =>
    Math.min(5, count - i * 5),
  );
  return (
    <div aria-hidden className="tally">
      {fives.map((marks, i) => (
        <svg key={i} viewBox="0 0 62 48">
          {[
            "M10 7L8 42",
            "M22 5L21 43",
            "M34 8L33 41",
            "M46 6L45 43",
            "M2 34L57 13",
          ]
            .slice(0, marks)
            .map((d) => (
              <path key={d} d={d} />
            ))}
        </svg>
      ))}
    </div>
  );
}
