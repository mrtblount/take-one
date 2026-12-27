import type { Congress } from "./address";
import { signDate } from "../lib/format";
import { Counted, OnThisPole, Plate } from "../signs/Plate";
import { useDay, useRollCall, useStretches } from "./data";
import { DayList } from "./Days";
import { BallotList, PeopleList, RollCallList } from "./lists";
import type { Place } from "./places";
import { headlineOf, peopleOn, type RollCall } from "./words";

/** The parts of the sign that only Congress's pages have: the day, the vote, and whose. */
export function CongressParts({ at }: { at: Congress }) {
  const { place, onSheet, key, who, day, lost } = at;
  if (!place || lost) return null;
  if (onSheet) return <OnSheet place={place} who={who} />;
  if (key) return <OnTab place={place} rollCall={key} who={who ?? ""} />;
  return <OnPole key={`${place.code} ${day}`} place={place} day={day} />;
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
      label={<OnThisPole />}
      list={rollCalls.length > 0 && <RollCallList {...props} />}
    >
      <Counted n={rollCalls.length} one="vote" />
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
