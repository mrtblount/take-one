import type { ReactNode } from "react";
import { useAddress } from "../signs/useAddress";
import { idOf, polesOn } from "../street/street";
import { Distance, OpenRoad } from "./Distance";
import { PoleName } from "./PoleName";
import { Rooftops } from "./Rooftops";

type Props = {
  /** The words that go with this pole: beside it on a wide screen, at the top of it on a phone. */
  beside: ReactNode;
  children: ReactNode;
  /** What belongs on the pole is still on its way. */
  loading?: boolean;
};

/** The same street on every page: one pole up close with paper on it, and its state's other poles beyond. */
export function Scene({ beside, children, loading = false }: Props) {
  // Whose pole this is comes from the page's own address, so that no page has to say it.
  const { street, standsHere, sign, towns } = useAddress();
  return (
    <div className="scene" aria-busy={loading}>
      {loading && (
        <p role="status" className="sr-only">
          Loading
        </p>
      )}
      <Rooftops />
      <div className="pole">
        {sign && (
          <p className="pole-name">
            <PoleName id={standsHere ?? "here"} {...sign} />
          </p>
        )}
        <div className="beside">
          <div className="beside-words">{beside}</div>
        </div>
        {children}
      </div>
      {street && towns && (
        <Distance
          place={street}
          poles={polesOn(street, towns).filter(
            (pole) => idOf(pole) !== standsHere,
          )}
        />
      )}
      {street === null && <OpenRoad />}
    </div>
  );
}
