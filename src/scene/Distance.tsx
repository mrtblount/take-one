import { useStreet } from "../data/hooks";
import { FarPole } from "./FarPole";
import { Wires } from "./Wires";

/** The next poles along the wires. On a phone this is a photocopied picture, stapled up like the rest. */
export function Distance({ here }: { here?: string }) {
  const street = useStreet();
  return (
    <nav className="distance" aria-label="Other poles on this street">
      <Wires />
      {street
        ?.filter((pole) => pole.key !== here)
        .slice(0, 2)
        .map((pole) => (
          <FarPole key={pole.key} pole={pole} />
        ))}
    </nav>
  );
}
