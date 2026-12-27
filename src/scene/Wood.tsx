import type { Paper } from "../../convex/views";
import { few } from "../data/towns";
import { random, seedOf } from "../paper/random";
import { Span } from "../street/Span";
import { FlyerSays } from "../tip/says";
import { TipLink } from "../tip/TipLink";
import { Crossarm } from "./Crossarm";

const PAPERS: Paper[] = ["canary", "pink", "green", "white", "blue"];
/** The most scraps a pole this far off has room for. */
const ROOM = 9;

/** One decision, as it looks from here: a scrap of its own colour, and a way to its flyer. */
export type Scrap = {
  id: string;
  to: string;
  paper: Paper;
  headline: string;
  result: string;
};

type Props = {
  /** Decides how the scraps hang. */
  name: string;
  /** How many flyers are on it. That is known before the flyers themselves are. */
  flyers: number;
  scraps?: Scrap[];
  /** Where to see all of them, when there are more than there is room for. */
  all?: string;
};

/** The pole itself, with whatever is stapled to it: one scrap of colour for each flyer. */
export function Wood({ name, flyers, scraps, all = "" }: Props) {
  const next = random(seedOf(name));
  const hangs = Array.from({ length: ROOM }, () => ({
    rotate: `${((next() - 0.5) * 14).toFixed(2)}deg`,
    translate: `${((next() - 0.5) * 30).toFixed(1)}% 0`,
  }));
  const [shown, more] = few(scraps ?? [], ROOM);
  return (
    <div className="far-wood">
      <Crossarm />
      {/* Drawn only where the whole street is seen. Elsewhere one picture has all the wires in it. */}
      <Span />
      {scraps ? (
        <ul className="far-papers">
          {shown.map(({ id, to, paper, headline, result }, i) => (
            <li key={id}>
              <TipLink
                to={to}
                side="left"
                paper={paper}
                says={<FlyerSays headline={headline} result={result} />}
              >
                <i data-paper={paper} style={hangs[i]} />
                <span className="sr-only">{headline}</span>
              </TipLink>
            </li>
          ))}
          {more.length > 0 && (
            <li>
              <TipLink
                to={all}
                side="left"
                says={
                  <FlyerSays
                    headline={`${more.length} more`}
                    result={`There are ${scraps.length} on this pole.`}
                    to="all of them"
                  />
                }
              >
                <i data-paper="white" data-more style={hangs[shown.length]}>
                  +{more.length}
                </i>
                <span className="sr-only"> more on this pole</span>
              </TipLink>
            </li>
          )}
        </ul>
      ) : (
        <span aria-hidden className="far-papers">
          {hangs.slice(0, flyers).map((hang, i) => (
            <i key={i} data-paper={PAPERS[i % PAPERS.length]} style={hang} />
          ))}
        </span>
      )}
    </div>
  );
}
