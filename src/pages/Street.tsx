import { Link } from "react-router";
import type { PoleSummary } from "../../convex/views";
import { usePole, useStreet } from "../data/hooks";
import { Flyer } from "../flyer/Flyer";
import { leadFlyer } from "../flyer/next";
import { count, duration, weekdayAndDay } from "../lib/format";
import { Checked } from "../scene/Checked";
import { Notice } from "../scene/Notice";
import { PeopleHere } from "../scene/PeopleHere";
import { Scene } from "../scene/Scene";
import { WoodType } from "../type/WoodType";

/** The first thing anyone sees: one pole up close, a flyer on it, and a tab asking to be torn. */
export function Street() {
  const street = useStreet();
  const near = street?.[0];
  return (
    <Scene
      here={near?.key}
      loading={street === undefined}
      beside={
        near && (
          <>
            <Statement pole={near} />
            <PeopleHere pole={near.key} />
          </>
        )
      }
    >
      <title>Take One</title>
      {near && <LeadFlyer pole={near} />}
    </Scene>
  );
}

function Statement({ pole }: { pole: PoleSummary }) {
  return (
    <div className="statement">
      <WoodType as="h1" height={0.62}>
        {`${pole.city.name}’s council met for ${duration(pole.durationMs)} on ${weekdayAndDay(pole.date)}.`}
      </WoodType>
      <p>
        This is what they decided. Take a tab to hear a member say how they
        voted, and why, in their own voice.
      </p>
    </div>
  );
}

function LeadFlyer({ pole: { key } }: { pole: PoleSummary }) {
  const pole = usePole(key);
  const lead = pole && leadFlyer(pole);
  if (!lead) return null;
  const { flyers } = pole;
  return (
    <>
      <Flyer pole={pole} flyer={lead} cue />
      <Notice name={`${key} more`}>
        {flyers.length > 1 && (
          <p>
            <Link to={`/pole/${key}`}>
              See all {count(flyers.length, "flyer")} from this meeting
            </Link>
          </p>
        )}
        <Checked />
      </Notice>
    </>
  );
}
