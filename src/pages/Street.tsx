import { Link, useSearchParams } from "react-router";
import type { PoleSummary } from "../../convex/views";
import { SHORTEST_SEARCH, usePole, useTowns } from "../data/hooks";
import { Finder } from "../find/Finder";
import { Found } from "../find/Found";
import { Flyer } from "../flyer/Flyer";
import { leadFlyer } from "../flyer/next";
import { JobSheets } from "../going-up/JobSheets";
import { count, duration, weekdayAndDay } from "../lib/format";
import { Checked } from "../scene/Checked";
import { Days } from "../scene/Days";
import { Notice } from "../scene/Notice";
import { PeopleHere } from "../scene/PeopleHere";
import { Scene } from "../scene/Scene";
import { WoodType } from "../type/WoodType";

/** The first thing anyone sees: one pole up close, a flyer on it, and a tab asking to be torn. */
export function Street() {
  const towns = useTowns();
  const town = towns?.[0];
  const near = town?.pole;
  // Kept in the address, so that Back from a flyer returns to what was found.
  const [params, setParams] = useSearchParams();
  const text = params.get("find") ?? "";
  const lookFor = (find: string) =>
    setParams(find ? { find } : {}, {
      replace: true,
      preventScrollReset: true,
    });
  return (
    <Scene
      here={town?.city.slug}
      loading={towns === undefined}
      beside={
        near && (
          <>
            <Statement pole={near} />
            <Days town={town} here={near.key} />
            <PeopleHere pole={town.city.slug} />
            <Finder text={text} onText={lookFor} />
          </>
        )
      }
    >
      <title>Take One</title>
      {text.trim().length >= SHORTEST_SEARCH && (
        <Found text={text.trim()} onClear={() => lookFor("")} />
      )}
      {near && <LeadFlyer pole={near} />}
    </Scene>
  );
}

export function Statement({ pole }: { pole: PoleSummary }) {
  return (
    <div className="statement">
      <WoodType as="h1" height={0.62}>
        {`${pole.city.name}’s council met for ${duration(pole.durationMs)} on ${weekdayAndDay(pole.date)}.`}
      </WoodType>
      <p>
        {pole.stage === "posted"
          ? "This is what they decided. Take a tab to hear a member say how they voted, and why, in their own voice."
          : "What they decided is going up on this pole now."}
      </p>
    </div>
  );
}

function LeadFlyer({ pole: { key } }: { pole: PoleSummary }) {
  const pole = usePole(key);
  if (!pole) return null;
  // Finished poles come first, so this is the only one there is, and somebody is still at it.
  if (pole.stage !== "posted")
    return (
      <div className="stack">
        <JobSheets pole={pole} />
      </div>
    );
  const lead = leadFlyer(pole);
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
