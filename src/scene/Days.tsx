import { useEffect, useRef } from "react";
import type { PoleSummary } from "../../convex/views";
import { newestFirst, type Town } from "../data/towns";
import { Note } from "../notes/Note";
import { MANY, monthsOf } from "../time/years";
import { Tree } from "../time/Tree";
import { MeetingSays } from "../tip/says";
import { TipLink } from "../tip/TipLink";
import { Day, GoingUpPlate } from "./Plates";

type Props = {
  /** Undefined while the street is still on its way. */
  town: Town | undefined;
  /** The key of the meeting in front of the reader. */
  here: string;
};

/**
 * The days this city's council met, the latest first, to move between. The one in front of the reader is
 * blacked out. A city with one meeting has nowhere to move to, so nothing is said. Once there are many,
 * they are under their years and months.
 */
export function Days({ town, here }: Props) {
  const nav = useRef<HTMLElement>(null);
  // Of a long list, the part with this meeting in it is the part to begin with.
  useEffect(() => {
    const plate = nav.current?.querySelector<HTMLElement>("[aria-current]");
    const tree = plate?.closest<HTMLElement>(".time-tree");
    if (plate && tree) tree.scrollTop = plate.offsetTop - tree.clientHeight / 2;
  }, [here]);
  if (!town) return null;
  const { city, pole, earlier, goingUp } = town;
  const isHere = ({ key }: PoleSummary) => key === here;
  // One that is going up has the boards out instead of a plate, unless it is the one being looked at.
  const days = [pole, ...earlier, ...goingUp.filter(isHere)].sort(newestFirst);
  const boards = goingUp.filter((meeting) => !isHere(meeting));
  if (days.length + boards.length < 2) return null;
  const months = monthsOf(days);
  const plates = (meetings: PoleSummary[]) => (
    <ul>
      {meetings.map((meeting) => (
        <li key={meeting.key}>
          <Plate
            meeting={meeting}
            top={days[0]}
            isHere={isHere(meeting)}
            // Where the year is written over them, no plate has to say it.
            under={months.length > 1 ? meeting : days[0]}
          />
        </li>
      ))}
      {/* It points at the last plate, so it is left out where that is the meeting being read. */}
      {days.length < MANY &&
        meetings[meetings.length - 1] === days[days.length - 1] &&
        !isHere(days[days.length - 1]) && (
          <li aria-hidden>
            <Note of="meeting" points="left" on="wide">
              other meetings
            </Note>
          </li>
        )}
    </ul>
  );
  return (
    <nav ref={nav} className="days" aria-label={`${city.name}’s meetings`}>
      <p>{city.name}&rsquo;s meetings</p>
      {days.length >= MANY ? (
        <Tree list={days} here={days.find(isHere)?.date}>
          {plates}
        </Tree>
      ) : months.length > 1 ? (
        <dl className="days-months">
          {months.map(({ month, name, of }) => (
            <div key={month}>
              <dt>{name}</dt>
              <dd>{plates(of)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        plates(days)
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

type PlateProps = {
  meeting: PoleSummary;
  top: PoleSummary;
  isHere: boolean;
  /** What has said the year already. */
  under: PoleSummary;
};

function Plate({ meeting, top, isHere, under }: PlateProps) {
  const words = (
    <>
      <Day date={meeting.date} under={under.date} />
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
