import { useEffect, useRef } from "react";
import { Link } from "react-router";
import type { FlyerView } from "../../convex/views";
import { cameOut } from "../flyer/caveats";
import { count } from "../lib/format";
import { prefersStillness, useMedia } from "../lib/media";
import { useAtMiddle } from "../lib/middle";

type Props = {
  flyers: FlyerView[];
  /** The page these flyers hang on, when it is not this one. */
  on?: string;
};

/** Every decision from this meeting by name, with the one in front of the reader blacked out. */
export function Decisions({ flyers, on }: Props) {
  // On a phone the list would push the flyers off the screen, so it starts folded.
  const roomy = useMedia("(width >= 68rem)");
  const here = useAtMiddle(flyers.map(({ id }) => id));
  const list = useRef<HTMLOListElement>(null);

  // Keep the reader's place in the list in sight as they go down the pole.
  useEffect(() => {
    const line = list.current?.querySelector<HTMLElement>("[data-here]");
    list.current?.scrollTo({
      top: line ? line.offsetTop - list.current.clientHeight / 3 : 0,
      behavior: prefersStillness() ? "instant" : "smooth",
    });
  }, [here]);

  return (
    <details className="decisions" open={roomy}>
      <summary>{count(flyers.length, "decision")} from this meeting</summary>
      <ol ref={list}>
        {flyers.map((flyer) => (
          <li key={flyer.id} data-here={flyer.id === here || undefined}>
            <Link to={{ pathname: on, hash: flyer.id }}>{flyer.headline}</Link>
            <p>{cameOut(flyer)}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}
