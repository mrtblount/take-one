import type { ReactNode } from "react";
import type { PoleSummary } from "../../convex/views";
import { few, newestFirst, type Town } from "../data/towns";
import { Note } from "../notes/Note";
import { MeetingSays } from "../tip/says";
import { TipLink } from "../tip/TipLink";
import { Day, GoingUpPlate } from "./Plates";

/** How many plates there is room for beside the pole before the rest are folded away. */
const ROOM = 3;

type Props = {
  /** Undefined while the street is still on its way. */
  town: Town | undefined;
  /** The key of the meeting in front of the reader. */
  here: string;
};

/**
 * The days this city's council met, the latest first, to move between. The one in front of the reader is
 * blacked out. A city with one meeting has nowhere to move to, so nothing is said.
 */
export function Days({ town, here }: Props) {
  if (!town) return null;
  const { city, pole, earlier, goingUp } = town;
  const isHere = ({ key }: PoleSummary) => key === here;
  // One that is going up has the boards out instead of a plate, unless it is the one being looked at.
  const days = [pole, ...earlier, ...goingUp.filter(isHere)].sort(newestFirst);
  const boards = goingUp.filter((meeting) => !isHere(meeting));
  if (days.length + boards.length < 2) return null;
  const [first, rest] = few(days, ROOM);
  const plates = (meetings: PoleSummary[], note?: ReactNode) => (
    <ul>
      {meetings.map((meeting) => (
        <li key={meeting.key}>
          <Plate meeting={meeting} top={days[0]} isHere={isHere(meeting)} />
        </li>
      ))}
      {note}
    </ul>
  );
  return (
    <nav className="days" aria-label={`${city.name}’s meetings`}>
      <p>{city.name}&rsquo;s meetings</p>
      {plates(
        first,
        // It points at the last plate, so it is left out where that is the meeting being read.
        !isHere(first[first.length - 1]) && (
          <li aria-hidden>
            <Note of="meeting" points="left" on="wide">
              other meetings
            </Note>
          </li>
        ),
      )}
      {rest.length > 0 && (
        <details open={rest.some(isHere)}>
          <summary>{rest.length} more</summary>
          {plates(rest)}
        </details>
      )}
      {boards.map((meeting) => (
        <TipLink
          key={meeting.key}
          to={`/pole/${meeting.key}`}
          says={<MeetingSays meeting={meeting} />}
        >
          <GoingUpPlate>
            <u>
              <Day date={meeting.date} under={pole.date} />
            </u>
          </GoingUpPlate>
        </TipLink>
      ))}
    </nav>
  );
}

type PlateProps = { meeting: PoleSummary; top: PoleSummary; isHere: boolean };

function Plate({ meeting, top, isHere }: PlateProps) {
  const words = (
    <>
      <Day date={meeting.date} under={top.date} />
      {meeting === top && meeting.stage === "posted" && (
        <>
          {" "}
          <small>latest</small>
        </>
      )}
    </>
  );
  return isHere ? (
    <span className="day-plate" aria-current="true">
      {words}
    </span>
  ) : (
    <TipLink
      to={`/pole/${meeting.key}`}
      className="day-plate"
      says={<MeetingSays meeting={meeting} />}
    >
      {words}
    </TipLink>
  );
}
