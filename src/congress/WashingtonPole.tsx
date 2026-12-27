import { Day } from "../scene/Plates";
import { PoleName } from "../scene/PoleName";
import { Wood } from "../scene/Wood";
import { howTheyVoted, WASHINGTON } from "../street/street";
import { CongressSays, DaySays } from "../tip/says";
import { TipLink } from "../tip/TipLink";
import { widthOnSign } from "../type/signs";
import { useDay, useMembers, useNewestDay } from "./data";
import { poleOf, type Place } from "./places";
import { asHung, cameOut, headlineOf, paperOf } from "./words";

/** The last pole on every state's street: Congress, and how that state's own members voted in it. */
export function WashingtonPole({ place }: { place: Place }) {
  const members = useMembers(place);
  // A member who can vote on hardly anything seldom had a vote on the newest day, so no day is promised.
  const newest = useNewestDay();
  const last = place.isState ? newest : undefined;
  const day = useDay(place.isState ? place : null, undefined);
  const rollCalls = asHung(day.rollCalls);
  const to = poleOf(place);
  return (
    <li
      className="far-pole"
      style={{ "--wide": widthOnSign(WASHINGTON).toFixed(2) }}
    >
      <TipLink
        to={to}
        className="far-name"
        says={<CongressSays place={place} />}
      >
        <PoleName id="congress" {...WASHINGTON} />
      </TipLink>
      <TipLink
        to={to}
        className="far-latest"
        says={
          last ? (
            <DaySays place={place} date={last} />
          ) : (
            <CongressSays place={place} />
          )
        }
      >
        {last && (
          <span className="day-plate">
            <Day date={last} />
          </span>
        )}{" "}
        <span className="plate">
          <u>{howTheyVoted(place, members)}</u>
        </span>
      </TipLink>
      <Wood
        name="washington"
        flyers={rollCalls.length}
        all={to}
        scraps={rollCalls.map((rollCall) => ({
          id: rollCall.key,
          to: `${poleOf(place, rollCall.date)}#${rollCall.key}`,
          paper: paperOf(rollCall),
          headline: headlineOf(rollCall),
          result: cameOut(rollCall),
        }))}
      />
    </li>
  );
}
