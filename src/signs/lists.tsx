import { Link } from "react-router";
import type { FlyerView, PoleSummary } from "../../convex/views";
import { useMembers } from "../congress/data";
import { PLACES, poleOf, sheetOfVotes, type Place } from "../congress/places";
import {
  byMonth,
  heldBy,
  meetingsOf,
  newestFirst,
  type Town,
} from "../data/towns";
import { cameOut } from "../flyer/caveats";
import { voteWord } from "../flyer/votes";
import { count, duration, monthOf, signDate } from "../lib/format";
import {
  COUNCIL,
  idOf,
  statesWithTowns,
  streetOf,
  whose,
  type Pole,
} from "../street/street";

/** From this many meetings on, the list is cut up by month. */
const MANY = 7;

const decisions = (n: number) => count(n, "decision");

type StatesProps = { towns: Town[]; here: Place | null | undefined };

/** Every state's street: the ones with a town on them first, and then the ones that have Congress only. */
export function StateList({ towns, here }: StatesProps) {
  const withTowns = statesWithTowns(towns);
  const line = (place: Place, stands?: string) => (
    <li key={place.code}>
      <Link
        to={streetOf(place)}
        viewTransition
        aria-current={place.code === here?.code || undefined}
      >
        <b>{place.name}</b> {stands && <span>{stands}</span>}
      </Link>
    </li>
  );
  return (
    <>
      <ul>
        {withTowns.map(({ place, towns: its }) =>
          line(
            place,
            [
              ...its.map(({ city }) => `${city.name} ${COUNCIL}`),
              "Congress",
            ].join(", "),
          ),
        )}
      </ul>
      <section>
        <h2>Only Congress so far</h2>
        <ul>
          {PLACES.filter(
            ({ code }) => !withTowns.some(({ place }) => place.code === code),
          ).map((place) => line(place))}
        </ul>
      </section>
      <p className="sign-list-other">
        <Link to="/ask">Not here? Ask for your town</Link>
      </p>
    </>
  );
}

type PolesProps = {
  place: Place;
  /** The poles on its street, in the order they stand. */
  poles: Pole[];
  /** The one up close. */
  here: string | undefined;
  /** From one body's sheet of votes to another's, and otherwise from pole to pole. */
  onSheet: boolean;
};

/** Everybody who votes on one state's street, in the order their poles stand. */
export function PoleList({ place, poles, here, onSheet }: PolesProps) {
  const members = useMembers(place);
  return (
    <>
      <ul>
        {poles.map((pole) => {
          const id = idOf(pole);
          const current = id === here || undefined;
          if (pole.of === "legislature")
            return (
              <li key={id} className="sign-list-none">
                <b>State legislature</b> <span>Not up yet</span>
              </li>
            );
          if (pole.of === "congress")
            return (
              <li key={id}>
                <Link
                  to={onSheet ? sheetOfVotes(place) : poleOf(place)}
                  viewTransition
                  aria-current={current}
                >
                  <b>Congress</b>{" "}
                  {members !== undefined && (
                    <span>
                      {whose(place)} {count(members, "member")}
                    </span>
                  )}
                </Link>
              </li>
            );
          const { city, pole: newest } = pole.town;
          const up = heldBy(pole.town);
          return (
            <li key={id}>
              <Link
                to={onSheet ? `/votes/${city.slug}` : `/pole/${newest.key}`}
                viewTransition
                aria-current={current}
              >
                <b>
                  {city.name} {COUNCIL}
                </b>{" "}
                <span>
                  {up.length
                    ? `${count(up.length, "meeting")}, ${decisions(up.reduce((sum, { flyers }) => sum + flyers, 0))}`
                    : "Going up now"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="sign-list-other">
        <Link to={streetOf(place)} viewTransition>
          All of {whose(place)} street
        </Link>
      </p>
    </>
  );
}

type MeetingsProps = { town: Town; here: PoleSummary | undefined };

/** One council's meetings, newest first, and a heading for each month once there are many. */
export function MeetingList({ town, here }: MeetingsProps) {
  const meetings = meetingsOf(town).sort(newestFirst);
  const line = (meeting: PoleSummary) => (
    <li key={meeting.key}>
      <Link
        to={`/pole/${meeting.key}`}
        viewTransition
        aria-current={meeting.key === here?.key || undefined}
      >
        <b>{signDate(meeting.date)}</b>{" "}
        <span>
          {meeting.stage === "posted"
            ? `${duration(meeting.durationMs)}, ${decisions(meeting.flyers)}`
            : "Going up now"}
        </span>
      </Link>
    </li>
  );
  return (
    <>
      {meetings.length < MANY ? (
        <ul>{meetings.map(line)}</ul>
      ) : (
        byMonth(meetings).map(({ month, of }) => (
          <section key={month}>
            <h2>{monthOf(of[0].date)}</h2>
            <ul>{of.map(line)}</ul>
          </section>
        ))
      )}
      <p className="sign-list-other">
        <Link to={`/votes/${town.city.slug}`}>
          Every vote, all meetings on one sheet
        </Link>
      </p>
    </>
  );
}

type DecisionsProps = {
  meeting: PoleSummary;
  decisions: FlyerView[];
  /** The one this page is about. */
  here?: string;
};

/** What one meeting decided, in the order it hangs on the pole. */
export function DecisionList({ meeting, decisions, here }: DecisionsProps) {
  return (
    <ol>
      {decisions.map((flyer) => (
        <li key={flyer.id}>
          <Link
            to={{ pathname: `/pole/${meeting.key}`, hash: flyer.id }}
            aria-current={flyer.id === here || undefined}
          >
            <b>{flyer.headline}</b> <span>{cameOut(flyer)}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Everybody who voted on one decision, and how. */
export function VoteList({ flyer, here }: { flyer: FlyerView; here: string }) {
  return (
    <ul>
      {flyer.tabs.map((tab) => (
        <li key={tab.id}>
          <Link
            to={`/tab/${tab.id}`}
            aria-current={tab.id === here || undefined}
          >
            <b>{tab.memberName}</b>{" "}
            <span>
              {tab.vote
                ? voteWord({ vote: tab.vote, answer: tab.answer })
                : "blank: not made out"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

type MembersProps = {
  city: string;
  members: { id: string; name: string }[];
  here: string | undefined;
};

/** The members on a council's sheet, to see one of them alone. */
export function MemberList({ city, members, here }: MembersProps) {
  return (
    <ul>
      <li>
        <Link to={`/votes/${city}`} aria-current={!here || undefined}>
          <b>Every member</b>
        </Link>
      </li>
      {members.map(({ id, name }) => (
        <li key={id}>
          <Link
            to={{ pathname: `/votes/${city}`, search: `?member=${id}` }}
            aria-current={id === here || undefined}
          >
            <b>{name}</b>
          </Link>
        </li>
      ))}
    </ul>
  );
}
