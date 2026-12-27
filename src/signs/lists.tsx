import { Link } from "react-router";
import type { FlyerView, PoleSummary } from "../../convex/views";
import { useMyState } from "../congress/data";
import { poleOf } from "../congress/places";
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

/** From this many meetings on, the list is cut up by month. */
const MANY = 7;

const decisions = (n: number) => count(n, "decision");

type TownsProps = {
  towns: Town[];
  here: Town | undefined;
  /** From one council's sheet of votes to another's, and otherwise from pole to pole. */
  onSheet: boolean;
};

/** Every town with a pole, and the way to ask for one that has none. */
export function TownList({ towns, here, onSheet }: TownsProps) {
  const mine = useMyState();
  return (
    <ul>
      {towns.map((town) => {
        const { city, pole } = town;
        const up = heldBy(town);
        return (
          <li key={city.slug}>
            <Link
              to={onSheet ? `/votes/${city.slug}` : `/pole/${pole.key}`}
              aria-current={town === here || undefined}
            >
              <b>
                {city.name} <small>{city.state}</small>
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
      <li>
        <Link to={mine ? poleOf(mine) : "/congress"}>
          <b>Congress</b>{" "}
          <span>
            {mine
              ? `How ${mine.name}’s members voted`
              : "How your state’s members voted"}
          </span>
        </Link>
      </li>
      <li className="sign-list-other">
        <Link to="/ask">Not here? Ask for your town</Link>
      </li>
    </ul>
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
