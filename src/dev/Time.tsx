import { useState } from "react";
import type { PoleSummary } from "../../convex/views";
import { townsOn } from "../data/towns";
import { Days } from "../scene/Days";
import { Notice } from "../scene/Notice";
import { Rooftops } from "../scene/Rooftops";
import { MeetingList } from "../signs/lists";

const HOW_MANY = [2, 5, 6, 7, 40];
const DAY = 86_400_000;

/** Meetings that never happened, in a town that is not there: every other Monday or so, back from a day. */
function madeUp(n: number): PoleSummary[] {
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(2027, 0, 11) - i * 18 * DAY)
      .toISOString()
      .slice(0, 10);
    return {
      key: `test-${date}`,
      city: { slug: "pawnee", name: "Pawnee", state: "IN" },
      date,
      title: "City Council",
      durationMs: (187 - (i % 9) * 13) * 60_000,
      stage: "posted",
      flyers: 3 + ((i * 5) % 9),
      tabs: 0,
      torn: 0,
      lead: null,
    };
  });
}

/** Development only. /dev/time: a pole as it will be in two years, with forty meetings on it. */
export function Component() {
  const [n, setN] = useState(40);
  const [at, setAt] = useState(0);
  const [town] = townsOn(madeUp(n));
  const here = [town.pole, ...town.earlier][at] ?? town.pole;
  return (
    <div className="scene">
      <title>Layout test | Take One</title>
      <Rooftops />
      <div className="pole">
        <div className="beside">
          <div className="beside-words">
            <div className="meeting">
              <Days key={`${n} ${here.key}`} town={town} here={here.key} />
            </div>
          </div>
        </div>
        <Notice name="made-up meetings">
          <p>
            Layout test. These {n} meetings are made up, so there are no
            decisions to name when a pointer rests on one.
          </p>
          <p>How many there are:</p>
          <p className="flex gap-2">
            {HOW_MANY.map((many) => (
              <button
                key={many}
                type="button"
                className="block-button"
                onClick={() => {
                  setN(many);
                  setAt(0);
                }}
              >
                {many}
              </button>
            ))}
          </p>
          <button
            type="button"
            className="block-button"
            onClick={() => setAt((at + 9) % n)}
          >
            Read one nine meetings older
          </button>
        </Notice>
      </div>
      <div className="p-6">
        <div className="sign-list" style={{ position: "static" }}>
          <MeetingList key={`${n} ${here.key}`} town={town} here={here} />
        </div>
      </div>
    </div>
  );
}
