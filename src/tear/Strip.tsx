import { partsOf } from "../lib/format";
import { stripPath, tornLine } from "../paper/edges";
import { seedOf } from "../paper/random";

/** How ragged the tear is, in pixels from its highest point to its lowest. */
export const TEAR_DEPTH = 9;
/** How much longer a strip is cut when the member says why. */
export const LONGER = 1.27;

type Props = {
  id: string;
  name: string;
  /** Printed upright at the loose end. */
  note?: string;
  /** Cut longer than the rest, so that it stands out in the row. Only for a member who says why. */
  longer?: boolean;
  /** Off the flyer, with its top edge torn. */
  loose?: boolean;
};

/** One tear-off strip: a name printed sideways. Purely visual; whatever is around it has the label. */
export function Strip({
  id,
  name,
  note,
  longer = false,
  loose = false,
}: Props) {
  const seed = seedOf(id);
  // Two lines are set in smaller type. Either way the name must fit along the strip.
  const parts = partsOf(name);
  return (
    <span
      aria-hidden
      className="strip"
      data-loose={loose || undefined}
      style={{
        "--cut": stripPath(seed, null, TEAR_DEPTH),
        "--torn": stripPath(seed, tornLine(seed, 9), TEAR_DEPTH),
        "--name": parts.length > 1 ? 0.35 : 0.43,
        "--letters": Math.max(1, ...parts.map((part) => part.length)),
        "--longer": longer ? LONGER : 1,
        // A note on a strip of the ordinary length takes its room from the name.
        "--note": note && !longer ? "30px" : "0px",
        "--hang": `${((seed % 41) / 20 - 1).toFixed(2)}deg`,
      }}
    >
      <span className="strip-paper">
        <span className="strip-name">{name}</span>{" "}
        {note && <span className="strip-note">{note}</span>}
      </span>
    </span>
  );
}
