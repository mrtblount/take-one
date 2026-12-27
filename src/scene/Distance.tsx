import { few, type Town } from "../data/towns";
import { Note } from "../notes/Note";
import { FarPole } from "./FarPole";
import { Signpost } from "./Signpost";
import { Wires } from "./Wires";

/** How much street can be seen from here: three poles, or two and a signpost to all the others. */
const ROOM = 3;

/** The next poles along the wires. On a phone this is a photocopied picture, stapled up like the rest. */
export function Distance({ towns }: { towns: Town[] }) {
  if (!towns.length) return null;
  const [inSight, further] = few(towns, ROOM);
  return (
    <nav className="distance" aria-label="Other towns">
      <Wires poles={inSight.length} />
      <Note of="town" points="down">
        other towns
      </Note>
      <ul>
        {inSight.map((town) => (
          <FarPole key={town.city.slug} town={town} />
        ))}
      </ul>
      {further.length > 0 && <Signpost towns={further} />}
    </nav>
  );
}
