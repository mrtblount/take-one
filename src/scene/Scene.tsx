import type { ReactNode } from "react";
import { useTowns } from "../data/hooks";
import { Distance } from "./Distance";
import { Rooftops } from "./Rooftops";

type Props = {
  /** The words that go with this pole: beside it on a wide screen, at the top of it on a phone. */
  beside: ReactNode;
  children: ReactNode;
  /** The city whose pole this is, by its slug, so that it is not also shown further down the street. */
  here?: string;
  /** What belongs on the pole is still on its way. */
  loading?: boolean;
};

/** The same street on every page: one pole up close with paper on it, and the others beyond. */
export function Scene({ beside, children, here, loading = false }: Props) {
  const towns = useTowns() ?? [];
  // Until it is known whose pole this is, any of the others might be it.
  const others =
    loading && !here ? [] : towns.filter(({ city }) => city.slug !== here);
  return (
    <div className="scene" aria-busy={loading}>
      {loading && (
        <p role="status" className="sr-only">
          Loading
        </p>
      )}
      <Rooftops />
      <div className="pole">
        <div className="beside">
          <div className="beside-words">{beside}</div>
        </div>
        {children}
      </div>
      <Distance towns={others} />
    </div>
  );
}
