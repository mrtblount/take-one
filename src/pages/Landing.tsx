import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { PoleView } from "../../convex/views";
import { useMyState } from "../congress/data";
import { placeOf, PLACES, type Place } from "../congress/places";
import { usePole, useTowns } from "../data/hooks";
import type { Town } from "../data/towns";
import { Search } from "../find/Search";
import { useGoToAnchor } from "../find/useGoToAnchor";
import { Flyer } from "../flyer/Flyer";
import { exampleFlyer, leadFlyer } from "../flyer/next";
import { weekdayAndDay } from "../lib/format";
import { Note, NotesSwitch } from "../notes/Note";
import { useTornIds } from "../pocket/torn";
import { Checked } from "../scene/Checked";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import {
  EVERY_STATE,
  named,
  placeOfTown,
  statesWithTowns,
  streetOf,
  whose,
} from "../street/street";
import { WoodType } from "../type/WoodType";

/** The first thing anyone sees: what this is, one flyer to try it on, and the way to where they live. */
export function Landing() {
  const towns = useTowns();
  // The town that met last is the example, once its meeting is up.
  const newest = towns?.find(({ pole }) => pole.stage === "posted");
  const example = usePole(newest?.pole.key);
  const here = towns !== undefined && (!newest || example !== undefined);
  return (
    <Scene loading={!here} beside={<Welcome towns={towns ?? []} />}>
      <title>Take One</title>
      {here && (
        <>
          {example && <Example pole={example} />}
          <Search />
          <Where towns={towns} />
          <Notice name="landing foot" torn="bottom">
            <Checked />
          </Notice>
        </>
      )}
    </Scene>
  );
}

/** What Take One is, in a few lines, and then the question that decides where to go. */
function Welcome({ towns }: { towns: Town[] }) {
  const mine = useMyState();
  return (
    <div className="welcome">
      <WoodType as="h1" height={0.54}>
        Hear how they voted.
      </WoodType>
      <p>
        <span className="if-room">A city council meets for hours. </span>
        Take One hangs each council meeting on a telephone pole.{" "}
        <b>Every flyer is one decision.</b> Every tab is one member&rsquo;s
        vote, in their own voice.{" "}
        <span className="if-room">
          Tear a tab to hear it. <NotesSwitch />
        </span>
      </p>
      <Note of="flyer" points="right" on="wide">
        try this one
      </Note>
      <PickState towns={towns} />
      {mine && (
        <p>
          <Link to={streetOf(mine)} viewTransition>
            Back to {whose(mine)} street
          </Link>
        </p>
      )}
      {towns.length > 0 && (
        <div className="walk-up">
          <p>
            Or walk <span className="if-room">straight </span>up to
            <span className="if-room"> a pole</span>:
          </p>
          <ul>
            {[...towns]
              .sort((a, b) => a.city.name.localeCompare(b.city.name))
              .map((town) => (
                <li key={town.city.slug}>
                  <Link to={`/pole/${town.pole.key}`} viewTransition>
                    {town.city.name}
                    <small>
                      , {placeOfTown(town)?.name ?? town.city.state}
                    </small>
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A plain list to choose from, which a phone shows in its own way. Choosing goes there. */
function PickState({ towns }: { towns: Town[] }) {
  const go = useNavigate();
  const withTowns = statesWithTowns(towns);
  const others = PLACES.filter(
    ({ code }) => !withTowns.some(({ place }) => place.code === code),
  );
  return (
    <label className="pick-state">
      Where do you live?
      <select
        value=""
        onChange={({ target: { value } }) => {
          const place = placeOf(value);
          if (place) void go(streetOf(place), { viewTransition: true });
        }}
      >
        <option value="" disabled>
          Pick your state
        </option>
        {withTowns.length > 0 && (
          <optgroup label="With a town on the street">
            {withTowns.map(({ place, towns: its }) => (
              <option key={place.code} value={place.code}>
                {place.name} ({named(its)})
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Only Congress so far">
          {others.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  );
}

/** One real flyer off the newest meeting's pole, to tear a tab from before going anywhere. */
function Example({ pole }: { pole: PoleView }) {
  // Chosen once, as the visitor arrives. It does not change under the hand that tears its last tab.
  const torn = useTornIds();
  const [chosen] = useState(() => exampleFlyer(pole, torn)?.id);
  const flyer = pole.flyers.find(({ id }) => id === chosen) ?? leadFlyer(pole);
  if (!flyer) return null;
  const { city, meeting } = pole;
  return (
    <>
      <p className="example">
        An example from{" "}
        <Link to={`/pole/${meeting.key}`} viewTransition>
          {city.name}, {weekdayAndDay(meeting.date).split(", ")[1]}
        </Link>
      </p>
      <Flyer pole={pole} flyer={flyer} cue />
    </>
  );
}

/** Every state on one sheet. Where a town's council is up, somebody has written it in. */
function Where({ towns }: { towns: Town[] }) {
  // The page is long above this, so a link to it is followed once all of that is up.
  useGoToAnchor();
  const withTowns = statesWithTowns(towns);
  const list = (of: Place[]) => (
    <ul>
      {of.map((place) => {
        const its = withTowns.find((one) => one.place.code === place.code);
        return (
          <li key={place.code}>
            <Link to={streetOf(place)} viewTransition>
              <b>{place.name}</b> {its && <span>{named(its.towns)}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <section id={EVERY_STATE.split("#")[1]}>
      <Notice name="where do you live" paper="canary" className="pick">
        <WoodType as="h2" className="toner" height={0.2} maxLines={1}>
          Where do you live?
        </WoodType>
        <p>
          Every state is a street. How its members voted in Congress is on all
          of them. Where a town&rsquo;s council is up too, its name is written
          in.
        </p>
        {list(PLACES.filter(({ isState }) => isState))}
        <h3>D.C. and the territories</h3>
        {list(PLACES.filter(({ isState }) => !isState))}
      </Notice>
    </section>
  );
}
