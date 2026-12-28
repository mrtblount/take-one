import type { PoleSummary } from "../../convex/views";
import { Note, NotesSwitch } from "../notes/Note";
import { count, duration, weekdayAndDay } from "../lib/format";
import { SMALL_SCREEN, useMedia } from "../lib/media";
import { WoodType } from "../type/WoodType";

type Props = {
  meeting: Pick<PoleSummary, "date" | "durationMs">;
  city: string;
  /** How many of its decisions are up. */
  flyers: number;
  /** How many were kept off the pole, or taken down from it. */
  held?: number;
  /** Somebody is still putting them up. */
  busy?: boolean;
};

/** What happened, what is on the pole, and what a tab is. The same words at every meeting. */
export function Statement({ meeting, city, flyers, held = 0, busy }: Props) {
  // A phone has a note over the first flyer that says what a flyer is, and no line to spare to say it twice.
  const small = useMedia(SMALL_SCREEN);
  return (
    <div className="statement">
      <WoodType as="h1" height={0.54}>
        {`${city}’s council met for ${duration(meeting.durationMs)} on ${weekdayAndDay(meeting.date)}.`}
      </WoodType>
      <p>
        {busy ? (
          "What they decided is going up on this pole now."
        ) : (
          <>
            <b>
              {held
                ? `${flyers} of their ${count(flyers + held, "decision")} are on this pole.`
                : `They made ${count(flyers, "decision")}.`}
            </b>{" "}
            {small
              ? "Each tab is one member’s vote. Tear a tab to hear them. "
              : "Each flyer is one. Each tab on it is one member’s vote. Tear a tab to hear them. "}
            <NotesSwitch />
          </>
        )}
      </p>
      {!busy && (
        <Note of="flyer" points="right" on="wide">
          one flyer, <span className="whitespace-nowrap">one decision</span>
        </Note>
      )}
    </div>
  );
}
