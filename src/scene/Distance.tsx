import { useCongress } from "../congress/address";
import { WashingtonPole } from "../congress/WashingtonPole";
import { few, type Town } from "../data/towns";
import { Note } from "../notes/Note";
import { FarPole } from "./FarPole";
import { Signpost } from "./Signpost";
import { Wires } from "./Wires";

/** How much street can be seen from here: three poles, or two and a signpost to all the others. */
const ROOM = 3;

/** The next poles along the wires. On a phone this is a photocopied picture, stapled up like the rest. */
export function Distance({ towns }: { towns: Town[] }) {
  // Washington is the last pole on the street, from anywhere but Washington.
  const away = useCongress() === null;
  if (!towns.length) return null;
  const poles = [...towns, ...(away ? (["washington"] as const) : [])];
  const [inSight, further] = few(poles, ROOM);
  return (
    <nav
      className="distance"
      aria-label={away ? "Other towns, and Congress" : "Other towns"}
    >
      <Wires poles={inSight.length} />
      <Note of="town" points="down">
        other towns
      </Note>
      <ul>
        {inSight.map((pole) =>
          pole === "washington" ? (
            <WashingtonPole key={pole} />
          ) : (
            <FarPole key={pole.city.slug} town={pole} />
          ),
        )}
      </ul>
      {further.length > 0 && (
        <Signpost
          towns={further.filter((pole) => pole !== "washington")}
          congress={further.includes("washington")}
        />
      )}
    </nav>
  );
}
