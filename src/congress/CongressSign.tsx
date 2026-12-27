import { matchPath, useLocation } from "react-router";
import { count, signDate } from "../lib/format";
import { Plate } from "../signs/Plate";
import { useDay, useRollCall, useStretches } from "./data";
import { DayList } from "./Days";
import { BallotList, PeopleList, RollCallList, StateList } from "./lists";
import { placeOf, type Place } from "./places";
import { headlineOf, isDay, peopleOn, type RollCall } from "./words";

/** The parts of an address in Congress, or null on any other page. */
export function useCongress() {
  const { pathname, search } = useLocation();
  if (pathname !== "/congress" && !pathname.startsWith("/congress/"))
    return null;
  const tab = matchPath("/congress/:state/:key/:who", pathname)?.params;
  const page = matchPath("/congress/:state/:day?", pathname)?.params;
  const onSheet = page?.day === "votes";
  const day = !tab && !onSheet && isDay(page?.day) ? page.day : undefined;
  return {
    place: placeOf(tab?.state ?? page?.state),
    onSheet,
    day,
    /** An address with a day in it that is not one gets the state and nothing under it. */
    lost: !tab && !onSheet && page?.day !== undefined && !day,
    key: tab?.key,
    who: tab?.who ?? new URLSearchParams(search).get("member") ?? undefined,
  };
}
export type Congress = NonNullable<ReturnType<typeof useCongress>>;

/** The sign over Congress's pages: which state, Congress, the day, the vote, and whose. */
export function CongressParts({ at }: { at: Congress }) {
  const { place, onSheet, key, who, day, lost } = at;
  return (
    <ol>
      <Plate label="State" list={<StateList here={place} onSheet={onSheet} />}>
        {place ? (
          <>
            <span className="signs-whole">{place.name}</span>
            <span className="signs-short">{place.code}</span>
          </>
        ) : (
          "Pick your state"
        )}
      </Plate>
      {place && <Plate label="Who votes">Congress</Plate>}
      {place &&
        !lost &&
        (onSheet ? (
          <OnSheet place={place} who={who} />
        ) : key ? (
          <OnTab place={place} rollCall={key} who={who ?? ""} />
        ) : (
          <OnPole key={`${place.code} ${day}`} place={place} day={day} />
        ))}
    </ol>
  );
}

function DayPlate({ place, date }: { place: Place; date?: string }) {
  const [weekday, ...rest] = date ? signDate(date).split(" ") : [];
  return (
    <Plate label="Day" list={<DayList place={place} here={date} />}>
      {date ? (
        <time dateTime={date}>
          <span className="signs-roomy">{weekday} </span>
          {rest.slice(0, 2).join(" ").replace(",", "")}
          <span className="signs-roomy">, {rest[2]}</span>
        </time>
      ) : (
        "Every day"
      )}
    </Plate>
  );
}

type OnPoleProps = { place: Place; day: string | undefined };

function OnPole({ place, day }: OnPoleProps) {
  const { date, rollCalls } = useDay(place, day);
  if (!date) return null;
  return (
    <>
      <DayPlate place={place} date={date} />
      <Votes place={place} date={date} rollCalls={rollCalls} />
    </>
  );
}

function Votes(props: { place: Place; date: string; rollCalls: RollCall[] }) {
  const { rollCalls } = props;
  return (
    <Plate
      label="On this pole"
      list={rollCalls.length > 0 && <RollCallList {...props} />}
    >
      {count(rollCalls.length, "vote")}
    </Plate>
  );
}

type OnTabProps = { place: Place; rollCall: string; who: string };

function OnTab({ place, rollCall: key, who }: OnTabProps) {
  const page = useRollCall(key);
  const date = page?.rollCall.date;
  const { rollCalls } = useDay(date ? place : null, date);
  if (!page || !date) return null;
  const ballots = page.ballots.filter(({ state }) => state === place.code);
  const ballot = ballots.find((candidate) => candidate.who === who);
  return (
    <>
      <DayPlate place={place} date={date} />
      <Plate
        label="Vote"
        long
        list={
          rollCalls.length > 0 && (
            <RollCallList
              place={place}
              date={date}
              rollCalls={rollCalls}
              here={key}
            />
          )
        }
      >
        {headlineOf(page.rollCall)}
      </Plate>
      {ballot && (
        <Plate
          label="Whose vote"
          list={
            <BallotList
              place={place}
              rollCall={key}
              ballots={ballots}
              here={who}
            />
          }
        >
          {ballot.lastName}
        </Plate>
      )}
    </>
  );
}

function OnSheet({ place, who }: { place: Place; who: string | undefined }) {
  const { rollCalls } = useStretches(place, 1);
  const people = peopleOn(rollCalls);
  return (
    <>
      <DayPlate place={place} />
      <Plate
        label="Whose vote"
        list={
          people.length > 0 && (
            <PeopleList place={place} people={people} here={who} />
          )
        }
      >
        {people.find((person) => person.who === who)?.lastName ?? "Everyone"}
      </Plate>
    </>
  );
}
