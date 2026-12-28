import { useId, useState, type ReactNode } from "react";
import type { Place } from "../congress/places";
import { useTowns } from "../data/hooks";
import { inWords } from "../street/street";
import { StateList } from "../signs/lists";
import { SignList } from "../signs/SignList";
import { TipLink } from "../tip/TipLink";
import { widthOnSign } from "../type/signs";

/** One way to go. `state` is the two small letters after a town's name. */
export type Blade = {
  name: string;
  state?: string;
  to: string;
  /** What the browser follows it by, for the name of a street. */
  follow?: string;
  /** What is there, for a pointer that rests on it. */
  says: ReactNode;
};

type Props = {
  blades: Blade[];
  /** How many of the first ones have their own pole in sight, and are not on the post. */
  poles?: number;
  /** How many there is height for. The rest are folded into one that says how many. */
  room: number;
  /** How far up it is moved from where it would stand, in pixels, and whether that is to be seen. */
  raise: number;
  slides: boolean;
  /** The state whose street this is. */
  here: Place | null;
};

/** A signpost by itself at the end of the wires, pointing on to everything that is not in sight. */
export function Signpost({
  blades,
  poles = 0,
  room,
  raise,
  slides,
  here,
}: Props) {
  const list = useId();
  const [open, setOpen] = useState(false);
  const folded = blades.slice(poles + room);
  // The ones that are not up stay in the page, not shown, for useStanding to try on.
  const isUp = (i: number) => i >= poles && i < poles + room;
  return (
    <>
      <div
        className="signpost"
        style={{ "--raise": `${raise}px` }}
        data-slides={slides || undefined}
      >
        <p>Further along</p>
        <ul>
          {blades.map(({ name, state = "", to, follow, says }, i) => (
            <li key={to} data-folded={!isUp(i) || undefined}>
              <TipLink
                to={to}
                side="left"
                says={says}
                style={{
                  "--wide": widthOnSign({ name, state }).toFixed(2),
                  viewTransitionName: follow,
                  viewTransitionClass: follow && "travels",
                }}
              >
                {name}
                {state && (
                  <>
                    &nbsp;<small>{state}</small>
                  </>
                )}
              </TipLink>
            </li>
          ))}
          <li data-folded={!folded.length || undefined}>
            <button
              type="button"
              popoverTarget={list}
              aria-expanded={open}
              style={{ "--wide": MORE }}
            >
              {room > 0 && "And "}
              {folded.length} more
              <span className="sr-only normal-case">
                {`: ${inWords(folded.map(({ name }) => name))}. Opens the list of every state.`}
              </span>
            </button>
          </li>
        </ul>
      </div>
      {/* Not inside the signpost, where its links would be blades. */}
      {folded.length > 0 && (
        <SignList id={list} beside onOpen={setOpen}>
          <EveryState here={here} />
        </SignList>
      )}
    </>
  );
}

/** How wide "And 12 more" is, as `widthOnSign` has it. */
const MORE = widthOnSign({ name: "And 12 more", state: "" }).toFixed(2);

/** The same list as the State plate over the street opens. */
function EveryState({ here }: { here: Place | null }) {
  const towns = useTowns();
  return <StateList towns={towns ?? []} here={here} />;
}
