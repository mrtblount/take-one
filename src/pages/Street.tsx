import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import type { PoleView } from "../../convex/views";
import { SHORTEST_SEARCH, usePole, useTowns } from "../data/hooks";
import { Finder } from "../find/Finder";
import { Found } from "../find/Found";
import { Flyer } from "../flyer/Flyer";
import { leadFlyer } from "../flyer/next";
import { JobSheets } from "../going-up/JobSheets";
import { count } from "../lib/format";
import { Checked } from "../scene/Checked";
import { Days } from "../scene/Days";
import { Decisions } from "../scene/Decisions";
import { Notice } from "../scene/Notice";
import { PeopleHere } from "../scene/PeopleHere";
import { Scene } from "../scene/Scene";
import { Statement } from "../scene/Statement";

/** The first thing anyone sees: one pole up close, a flyer on it, and a tab asking to be torn. */
export function Street() {
  const towns = useTowns();
  const town = towns?.[0];
  const near = town?.pole;
  const pole = usePole(near?.key);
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
            <Statement
              meeting={near}
              city={town.city.name}
              flyers={near.flyers}
              held={pole?.held.length}
              busy={near.stage !== "posted"}
            />
            <PeopleHere pole={town.city.slug} />
            <Days town={town} here={near.key} />
            {pole && pole.flyers.length > 1 && (
              <Decisions flyers={pole.flyers} on={`/pole/${near.key}`} />
            )}
          </>
        )
      }
    >
      <title>Take One</title>
      {pole && (
        <LeadFlyer pole={pole}>
          <Finder text={text} onText={lookFor} />
          {text.trim().length >= SHORTEST_SEARCH && (
            <Found text={text.trim()} onClear={() => lookFor("")} />
          )}
        </LeadFlyer>
      )}
    </Scene>
  );
}

type LeadProps = {
  pole: PoleView;
  /** What is nailed up under the flyer. */
  children: ReactNode;
};

function LeadFlyer({ pole, children }: LeadProps) {
  // Finished poles come first, so this is the only one there is, and somebody is still at it.
  if (pole.stage !== "posted")
    return (
      <div className="stack">
        <JobSheets pole={pole} />
      </div>
    );
  const lead = leadFlyer(pole);
  if (!lead) return null;
  const {
    flyers,
    meeting: { key },
  } = pole;
  return (
    <>
      <Flyer pole={pole} flyer={lead} cue />
      {children}
      <Notice name={`${key} more`}>
        {flyers.length > 1 && (
          <p>
            <Link to={`/pole/${key}`}>
              See all {count(flyers.length, "decision")} from this meeting
            </Link>
          </p>
        )}
        <Checked />
      </Notice>
    </>
  );
}
