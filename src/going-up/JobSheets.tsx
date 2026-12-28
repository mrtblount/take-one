import { useEffect, useState } from "react";
import type { PoleView } from "../../convex/views";
import { player } from "../audio/player";
import { staple } from "../audio/staple";
import { duration, longDate } from "../lib/format";
import { Staple } from "../scene/Staple";
import { Tally } from "../scene/Tally";
import { WoodType } from "../type/WoodType";
import { atHand, doing, hasSheet, howItWasMade } from "./made";

/** How each sheet hangs, so that the corners of the ones under it show. */
const LEANS = [-1.1, 1.5, -1.9, 0.8];

/**
 * What whoever is putting up this pole is doing right now. Each step gets a sheet of its own, stapled
 * over the last one. In the end the flyers go up over them all.
 */
export function JobSheets({ pole: whole }: { pole: PoleView }) {
  const pole = { ...whole, made: whole.made.filter(hasSheet) };
  // A step the visitor saw begin can be timed. One that was under way when they came cannot.
  const [before] = useState(pole.made.length);
  // Whatever they were reading further down has been taken down, so they start again at the head of the pole.
  const [isBare] = useState(pole.flyers.length === 0);
  useEffect(() => {
    if (isBare) window.scrollTo({ top: 0, behavior: "instant" });
  }, [isBare]);
  const now = pole.made[pole.made.length - 1];
  return (
    <section className="job" aria-label="How this pole is coming along">
      <p role="status" className="sr-only">
        {now && doing(now.step)}
      </p>
      {pole.made.map(({ step }, i) => (
        <JobSheet key={step} pole={pole} place={i} arriving={i >= before} />
      ))}
    </section>
  );
}

type Props = { pole: PoleView; place: number; arriving: boolean };

function JobSheet({ pole: { city, meeting, made }, place, arriving }: Props) {
  const isNow = place === made.length - 1;
  useEffect(() => {
    if (arriving && player.isQuiet()) staple();
  }, [arriving]);
  return (
    <div
      aria-hidden={!isNow || undefined}
      className="job-sheet"
      data-paper="white"
      data-arriving={arriving || undefined}
      style={{ "--tilt": `${LEANS[place % LEANS.length]}deg` }}
    >
      <div className="sheet flyer-sheet">
        <p className="flyer-top toner">
          <span>
            {city.name} {city.body}
          </span>
          <span>{longDate(meeting.date)}</span>
        </p>
        <WoodType className="toner" height={0.5}>
          {doing(made[place].step)}
        </WoodType>
        <div className="job-foot">
          <p className="toner">
            {[howItWasMade(made.slice(0, place)), atHand(made, place)]
              .filter(Boolean)
              .join(" ")}
          </p>
          {arriving && <Seconds running={isNow} />}
        </div>
      </div>
      <Staple x={3.2} y={1.8} turn={-34} />
      <Staple x={93} y={1.6} turn={28} />
    </div>
  );
}

/** Past a minute the marks would fill the sheet. */
const MOST_COUNTED = 60;

/** Seconds since this sheet went up, counted off on it in marker. */
function Seconds({ running }: { running: boolean }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  if (seconds === 0) return null;
  return (
    <p aria-hidden className="job-seconds">
      <Tally count={seconds} />
      {seconds > MOST_COUNTED
        ? `${duration(seconds * 1000)} so far`
        : seconds === 1
          ? "second"
          : "seconds"}
    </p>
  );
}
