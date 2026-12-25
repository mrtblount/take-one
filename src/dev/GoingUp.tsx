import { useEffect, useState } from "react";
import type { PoleView, Stage } from "../../convex/views";
import { usePole } from "../data/hooks";
import { Pole } from "../pages/PolePage";
import { random } from "../paper/random";

type Moment = { at: number; stage: Stage; made: PoleView["made"]; up: number };

const step = (step: string, ms: number | null, detail: string | null) => ({
  step,
  ms,
  detail,
});
const HEARD = step("listening", 8135, "6");
const READ = step("reading", 1974, "10 roll calls, 8 decisions");
const WROTE = step("writing", 13819, null);

/** A run, a little quicker than a real one, with flyers finishing in no particular order. */
function playbill(flyers: number): Moment[] {
  const next = random(9);
  const cutting = [HEARD, READ, WROTE, step("cutting", null, "93")];
  let at = 13_000;
  return [
    { at: 0, stage: "listening", made: [step("listening", null, "6")], up: 0 },
    {
      at: 2500,
      stage: "reading",
      made: [HEARD, step("reading", null, null)],
      up: 0,
    },
    {
      at: 4800,
      stage: "writing",
      made: [HEARD, READ, step("writing", null, null)],
      up: 0,
    },
    { at: 11_500, stage: "cutting", made: cutting, up: 0 },
    ...Array.from({ length: flyers }, (_, i): Moment => {
      at += 60 + next() * 620;
      return { at, stage: "cutting", made: cutting, up: i + 1 };
    }),
    {
      at: at + 300,
      stage: "posted",
      made: [HEARD, READ, WROTE, step("cutting", 5531, "93")],
      up: flyers,
    },
  ];
}

/**
 * Development only. Plays a pole going up, out of one that is already posted, without a backend run.
 * The times are made up. /dev/going-up plays it once; /dev/going-up#4800 stops it at that millisecond.
 */
export function Component() {
  const real = usePole("denver-13112");
  const [now, setNow] = useState(0);
  const [run, setRun] = useState(0);
  const stop = Number(window.location.hash.slice(1)) || Infinity;

  useEffect(() => {
    const started = performance.now();
    const timer = setInterval(
      () => setNow(Math.min(stop, performance.now() - started)),
      50,
    );
    return () => clearInterval(timer);
  }, [run, stop]);

  if (!real) return null;
  const moments = playbill(real.flyers.length).filter(({ at }) => at <= now);
  const { stage, made, up } = moments[moments.length - 1];
  // The order the clips happen to be finished in: neither first to last nor the other way.
  const order = real.flyers
    .map((flyer, i) => ({ flyer, rank: (i * 5 + 3) % real.flyers.length }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, up)
    .map(({ flyer }) => flyer)
    .sort((a, b) => a.order - b.order);
  return (
    <>
      <Pole key={run} pole={{ ...real, stage, made, flyers: order }} />
      <button
        type="button"
        className="fixed bottom-0 left-0 z-60 bg-toner p-2 text-chalk"
        onClick={() => {
          setNow(0);
          setRun(run + 1);
        }}
      >
        Again
      </button>
    </>
  );
}
