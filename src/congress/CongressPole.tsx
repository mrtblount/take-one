import { useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useGoToAnchor } from "../find/useGoToAnchor";
import { count, longDate, shortDate, weekdayAndDay } from "../lib/format";
import { Note, NotesSwitch } from "../notes/Note";
import { Nothing } from "../pages/Nothing";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { WoodType } from "../type/WoodType";
import { useDay, useNewest } from "./data";
import { DayPlates } from "./Days";
import { placeOf, poleOf, sheetOfVotes, type Place } from "./places";
import { RollCallFlyer } from "./RollCallFlyer";
import { Listed } from "./RollCallLines";
import { howOften, isDay, isProcedure, type RollCall } from "./words";

/** One state's pole: what Congress voted on in a day, with a tab for each of that state's members. */
export function CongressPole() {
  const { state, day } = useParams();
  const place = placeOf(state);
  if (!place) return <Nothing title="No state goes by that name." />;
  if (day !== undefined && !isDay(day))
    return <Nothing title="That is not a day." />;
  // Keyed, because how much of a day has been asked for belongs to that day.
  return <Pole key={`${place.code} ${day}`} place={place} day={day} />;
}

function Pole({ place, day }: { place: Place; day: string | undefined }) {
  const { date, rollCalls, before, here } = useDay(place, day);
  const decisions = rollCalls.filter((rollCall) => !isProcedure(rollCall));
  const steps = rollCalls.filter(isProcedure);
  return (
    <Scene
      loading={!here}
      here=""
      beside={
        here &&
        date && (
          <div className="meeting">
            <title>{`${place.name} in Congress, ${longDate(date)} | Take One`}</title>
            <HowTheyVoted place={place} date={date} rollCalls={rollCalls} />
            <DayPlates place={place} here={date} />
            {rollCalls.length > 0 && (
              <Listed decisions={decisions} steps={steps} />
            )}
          </div>
        )
      }
    >
      {here &&
        (rollCalls.length ? (
          <Flyers place={place} decisions={decisions} steps={steps} />
        ) : (
          <NoVotes place={place} day={date} before={before} />
        ))}
    </Scene>
  );
}

type HowProps = { place: Place; date: string; rollCalls: RollCall[] };

/** Whose votes these are, what is on the pole, and where it is all copied from. */
function HowTheyVoted({ place, date, rollCalls }: HowProps) {
  return (
    <div className="statement">
      <WoodType as="h1" height={0.54}>
        {`How ${place.name} voted in Congress on ${weekdayAndDay(date)}.`}
      </WoodType>{" "}
      {rollCalls.length > 0 && (
        <p>
          <b>{howOften(rollCalls)}</b> Each flyer is one vote. Each tab is one
          of {place.name}&rsquo;s own members. Tear one to see who it is.{" "}
          <NotesSwitch />
        </p>
      )}
      <p className="from-files">
        Copied from the House&rsquo;s and the Senate&rsquo;s own files.{" "}
        <Link to="/congress" className="whitespace-nowrap">
          Not your state?
        </Link>
      </p>
      {rollCalls.length > 0 && (
        <Note of="flyer" points="right" on="wide">
          one flyer,{" "}
          <span className="whitespace-nowrap">one vote in Congress</span>
        </Note>
      )}
    </div>
  );
}

type SplitProps = { decisions: RollCall[]; steps: RollCall[] };

function Flyers({ place, decisions, steps }: SplitProps & { place: Place }) {
  const { hash } = useLocation();
  // Somebody sent here for one of the steps finds it up. So does anyone on a day that had nothing else.
  const wanted = steps.some(({ key }) => hash === `#${key}`);
  const [asked, setAsked] = useState(false);
  const up = asked || wanted || !decisions.length;
  const hanging = [...decisions, ...(up ? steps : [])];
  useGoToAnchor();
  const flyer = (rollCall: RollCall, i: number) => (
    <RollCallFlyer
      key={rollCall.key}
      place={place}
      rollCall={rollCall}
      cue={i === 0}
      at={i}
    />
  );
  return (
    <>
      <div className="stack">{hanging.map(flyer)}</div>
      <Notice name={`${place.code} foot`} torn="bottom">
        {!up && (
          <div>
            <p>
              <b>{count(steps.length, "more vote")} that day</b>
            </p>
            <button
              type="button"
              className="block-button mt-3"
              onClick={() => setAsked(true)}
            >
              Put {steps.length === 1 ? "it" : "them"} up too
            </button>
          </div>
        )}
        <p>
          <Link to={sheetOfVotes(place)}>
            Every vote by {place.name}&rsquo;s members, on one sheet
          </Link>
        </p>
        <Honest />
      </Notice>
    </>
  );
}

/** Where it comes from, what had no part in it, and how far it goes. */
export function Honest() {
  const newest = useNewest();
  return (
    <div className="made">
      <p>
        These are the House Clerk&rsquo;s and the Senate&rsquo;s own files,
        copied every hour. No model reads or writes any of it, and there are no
        voices here.
      </p>
      {newest?.house && newest.senate && (
        <p>
          Up to House roll call {newest.house.number} on{" "}
          {shortDate(newest.house.date)}, and Senate roll call{" "}
          {newest.senate.number} on {shortDate(newest.senate.date)}.
        </p>
      )}
    </div>
  );
}

type NoVotesProps = {
  place: Place;
  day: string | undefined;
  before: string | undefined;
};

function NoVotes({ place, day, before }: NoVotesProps) {
  return (
    <Notice name="no votes that day" torn="bottom">
      <WoodType as="h2" height={0.4}>
        No votes that day.
      </WoodType>
      <p>
        {day && `The record has no roll call on ${longDate(day)}. `}
        {before ? (
          <Link to={poleOf(place, before)}>
            The last ones before it were on {longDate(before)}
          </Link>
        ) : (
          <Link to={poleOf(place)}>Go to the newest day</Link>
        )}
      </p>
      <Honest />
    </Notice>
  );
}
