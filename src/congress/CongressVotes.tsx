import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { count, longDate, partsOf } from "../lib/format";
import { useMedia } from "../lib/media";
import { Nothing } from "../pages/Nothing";
import { Staple } from "../scene/Staple";
import { WoodType } from "../type/WoodType";
import { Honest } from "./CongressPole";
import { useStretches } from "./data";
import { placeOf, poleOf, sheetOfVotes, tabOf, type Place } from "./places";
import {
  byDay,
  CHAMBER,
  headlineOf,
  isProcedure,
  markFor,
  peopleOn,
  pilesOf,
  stampOf,
  tallyOf,
  wordFor,
  type Ballot,
  type RollCall,
} from "./words";

/** The most columns that can be read across a page. A bigger delegation gets its votes in piles. */
const MOST_COLUMNS = 17;
/** How many stretches of the record are read to begin with, and for somebody with few votes in it. */
const TO_BEGIN = 2;
const TO_BEGIN_RARE = 10;

/** Every vote by one state's members, in the same sheet a council has, back to the start of the year. */
export function CongressVotes() {
  const { state } = useParams();
  const place = placeOf(state);
  if (!place) return <Nothing title="No state goes by that name." />;
  return (
    <div className="board">
      {/* Keyed, because how far back a reader has gone belongs to one state. */}
      <Tallied key={place.code} place={place} />
    </div>
  );
}

function Tallied({ place }: { place: Place }) {
  const [stretches, setStretches] = useState(
    place.isState ? TO_BEGIN : TO_BEGIN_RARE,
  );
  const [withSteps, setWithSteps] = useState(true);
  const { rollCalls, here, ended } = useStretches(place, stretches);
  const [params] = useSearchParams();
  const roomy = useMedia("(width >= 68rem)");
  const { people, days } = useMemo(() => {
    const all = byDay(rollCalls);
    // The oldest day may go on into the stretch that is not here yet.
    return {
      people: peopleOn(rollCalls),
      days: ended ? all : all.slice(0, -1),
    };
  }, [rollCalls, ended]);
  const member = people.find(({ who }) => who === params.get("member"));
  const shown = days.flatMap(({ date, of }) => {
    const kept = of.filter(
      (rollCall) =>
        (withSteps || !isProcedure(rollCall)) &&
        rollCall.ballots.length > 0 &&
        (!member || rollCall.ballots.some(({ who }) => who === member.who)),
    );
    return kept.length ? [{ date, of: kept }] : [];
  });
  const oldest = days[days.length - 1]?.date;
  const inColumns = roomy && !member && people.length <= MOST_COLUMNS;
  const title = member ? `${member.name}’s votes` : "Every vote";

  return (
    <article className="tally-sheet sheet" data-paper="white" aria-busy={!here}>
      <title>{`${title}, ${place.name} in Congress | Take One`}</title>
      <header className="tally-top">
        <div>
          <p>{place.name} in Congress</p>
          <WoodType as="h1" className="toner" height={0.14} largest={0.17}>
            {title}
          </WoodType>
        </div>
        <div>
          <p>
            {member
              ? "Press a vote to see its tab. Press a headline to see the flyer."
              : inColumns
                ? "Each line is one vote in Congress. Press a name to see one member’s votes."
                : "Press a name to see that tab. Press a headline to see the flyer."}
          </p>
          <WhoseVotes place={place} people={people} here={member?.who} />
          <label className="tally-steps">
            <input
              type="checkbox"
              checked={withSteps}
              onChange={() => setWithSteps(!withSteps)}
            />{" "}
            Show votes on procedure
          </label>
        </div>
      </header>
      {member && oldest && (
        <Record
          member={member}
          rollCalls={shown.flatMap(({ of }) => of)}
          oldest={oldest}
        />
      )}
      {shown.length > 0 &&
        (inColumns ? (
          <Columns place={place} people={people} days={shown} />
        ) : (
          <Lines place={place} days={shown} alone={member} />
        ))}
      {!place.isState && (
        <p>
          {place.name} has one member of the House, who can vote on some
          amendments and not on passing a bill. Only the votes they had are
          here.
        </p>
      )}
      <p role="status">
        {!here
          ? "Reading further back."
          : ended
            ? "That is every roll call of the year."
            : oldest && `This sheet goes back to ${longDate(oldest)}.`}
      </p>
      {!ended && (
        <button
          type="button"
          className="block-button"
          disabled={!here}
          onClick={() => setStretches(stretches + TO_BEGIN)}
        >
          Show earlier votes
        </button>
      )}
      <Honest />
      <Staple className="top-[12px] left-[16px]" turn={-24} />
      <Staple className="top-[14px] right-[18px]" turn={16} />
    </article>
  );
}

type WhoseProps = { place: Place; people: Ballot[]; here?: string };

/** One member or everyone. A plain list to choose from, which a phone shows in its own way. */
function WhoseVotes({ place, people, here = "" }: WhoseProps) {
  const go = useNavigate();
  return (
    <label className="tally-whose">
      Whose votes
      <select
        value={here}
        onChange={({ target: { value } }) =>
          void go({
            pathname: sheetOfVotes(place),
            search: value && `?member=${value}`,
          })
        }
      >
        <option value="">Every member</option>
        {people.map(({ who, name }) => (
          <option key={who} value={who}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

type RecordProps = { member: Ballot; rollCalls: RollCall[]; oldest: string };

/** One member's votes, counted, as far back as the sheet goes. */
function Record({ member, rollCalls, oldest }: RecordProps) {
  return (
    <div>
      <dl className="tally-record">
        {tallyOf(rollCalls, member.who).map(([vote, times]) => (
          <div key={vote}>
            <dt>{wordFor(vote)}</dt>
            <dd>{times}</dd>
          </div>
        ))}
      </dl>
      <p className="tally-since">
        Counted from {longDate(oldest)} on. Earlier votes are added as you show
        them.
      </p>
    </div>
  );
}

type Days = { date: string; of: RollCall[] }[];

function DayLine({ place, date, of }: { place: Place } & Days[number]) {
  return (
    <div className="tally-day">
      <h2 id={date}>{longDate(date)}</h2>
      <p>{count(of.length, "vote")}</p>
      <Link to={poleOf(place, date)}>See its flyers</Link>
    </div>
  );
}

function Headline({ place, rollCall }: { place: Place; rollCall: RollCall }) {
  return (
    <Link
      to={`${poleOf(place, rollCall.date)}#${rollCall.key}`}
      className="tally-headline"
    >
      {headlineOf(rollCall)}
    </Link>
  );
}

function Outcome({ rollCall }: { rollCall: RollCall }) {
  const { chamber, result, yeas, nays } = rollCall;
  return (
    <span className="tally-outcome">
      <small>{CHAMBER[chamber].name}</small> {stampOf(result)}{" "}
      {yeas + nays > 0 && (
        <span className="whitespace-nowrap">
          {yeas} <small>to</small> {nays}
        </span>
      )}
    </span>
  );
}

type BoxProps = { place: Place; rollCall: RollCall; ballot: Ballot };

function Box({ place, rollCall, ballot }: BoxProps) {
  const word = wordFor(ballot.vote);
  return (
    <Link
      to={tabOf(place, rollCall.key, ballot.who)}
      className="box"
      data-vote={markFor(ballot.vote)}
      aria-label={`${ballot.name}, ${word}.`}
      title={`${ballot.name}, ${word}`}
    >
      <span>{word}</span>
    </Link>
  );
}

type ColumnsProps = { place: Place; people: Ballot[]; days: Days };

/** A line for every roll call and a column for every member, the senators first. */
function Columns({ place, people, days }: ColumnsProps) {
  const longest = Math.max(
    ...people.flatMap(({ lastName }) =>
      partsOf(lastName).map((part) => part.length),
    ),
  );
  return (
    <table
      className="ledger"
      style={{ "--voters": people.length, "--longest": longest }}
    >
      <thead>
        <tr>
          <th scope="col">Vote</th>
          <th scope="col">Result</th>
          {people.map(({ who, name, lastName }) => (
            <th key={who} scope="col">
              <Link
                to={{ pathname: sheetOfVotes(place), search: `?member=${who}` }}
                aria-label={`${lastName}: only ${name}’s votes`}
              >
                {lastName}
              </Link>
            </th>
          ))}
        </tr>
      </thead>
      {days.map((day) => (
        <tbody key={day.date}>
          <tr>
            <th
              scope="rowgroup"
              colSpan={people.length + 2}
              className="ledger-day"
            >
              <DayLine place={place} {...day} />
            </th>
          </tr>
          {day.of.map((rollCall) => (
            <tr key={rollCall.key}>
              <th scope="row">
                <Headline place={place} rollCall={rollCall} />
              </th>
              <td>
                <Outcome rollCall={rollCall} />
              </td>
              {people.map(({ who, chamber }) => {
                const ballot = rollCall.ballots.find((one) => one.who === who);
                return (
                  <td key={who} data-none={!ballot || undefined}>
                    {ballot ? (
                      <Box place={place} rollCall={rollCall} ballot={ballot} />
                    ) : (
                      <span className="sr-only">
                        {chamber === rollCall.chamber
                          ? "Not in this vote"
                          : `Sits in the ${CHAMBER[chamber].name}`}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

type LinesProps = { place: Place; days: Days; alone: Ballot | undefined };

/** One roll call after another: for a phone, for a big delegation, and for one member. */
function Lines({ place, days, alone }: LinesProps) {
  return days.map((day) => (
    <section key={day.date} aria-labelledby={day.date} className="slips">
      <DayLine place={place} {...day} />
      <ul>
        {day.of.map((rollCall) => {
          const mine = rollCall.ballots.find(({ who }) => who === alone?.who);
          return (
            <li key={rollCall.key} data-alone={!!mine || undefined}>
              {mine && <Box place={place} rollCall={rollCall} ballot={mine} />}
              <div>
                <Headline place={place} rollCall={rollCall} />
              </div>
              <Outcome rollCall={rollCall} />
              {!mine && (
                <dl className="piles">
                  {pilesOf(rollCall.ballots).map(({ vote, of }) => (
                    <div key={vote}>
                      <dt>
                        <span className="box" data-vote={markFor(vote)}>
                          <span>{wordFor(vote)}</span>
                        </span>
                      </dt>
                      <dd>
                        {of.map(({ who, name, lastName }) => (
                          <Link
                            key={who}
                            to={tabOf(place, rollCall.key, who)}
                            aria-label={`${lastName}. ${name}, ${wordFor(vote)}.`}
                          >
                            {lastName}
                          </Link>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  ));
}
