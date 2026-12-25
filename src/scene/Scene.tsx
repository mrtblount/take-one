import type { ReactNode } from "react";
import { Distance } from "./Distance";
import { Rooftops } from "./Rooftops";

type Props = {
  /** The words that go with this pole: beside it on a wide screen, at the top of it on a phone. */
  beside: ReactNode;
  children: ReactNode;
  /** The pole being looked at, so that it is not also shown further down the street. */
  here?: string;
  /** What belongs on the pole is still on its way. */
  loading?: boolean;
};

/** The same street on every page: one pole up close with paper on it, and the others beyond. */
export function Scene({ beside, children, here, loading = false }: Props) {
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
      <Distance here={here} />
    </div>
  );
}
