import { useId } from "react";
import type { FlyerView, PoleView } from "../../convex/views";
import { useTornCounts } from "../data/hooks";
import { FlagButton } from "../flag/FlagButton";
import { clock, count, longDate } from "../lib/format";
import { seedOf } from "../paper/random";
import { useTornIds } from "../pocket/torn";
import { Staple } from "../scene/Staple";
import { WoodType } from "../type/WoodType";
import { Fringe } from "./Fringe";
import { nextToTake } from "./next";
import { Stamp } from "./Stamp";

type Props = {
  pole: PoleView;
  flyer: FlyerView;
  /** Point at the best tab to take next. One flyer on a page does this. */
  cue?: boolean;
  /** How far down the pole it is, counting from 0. Lower flyers tuck under the tabs of the one above. */
  place?: number;
};

/** One decision, photocopied and stapled up: what it does, how it came out, and a tab for every vote. */
export function Flyer({ pole, flyer, cue = false, place = 0 }: Props) {
  const headline = useId();
  const torn = useTornIds();
  const { outcome } = flyer;
  const next = cue ? nextToTake(flyer, torn, pole.takeFirst) : null;
  const takenHere = flyer.tabs.some((tab) => torn.has(tab.id));
  const tornByAll = useTornCounts(pole.meeting.key)?.flyers[flyer.id] ?? 0;
  const seed = seedOf(flyer.id);

  return (
    <article
      id={flyer.id}
      aria-labelledby={headline}
      className="flyer"
      data-paper={flyer.paper}
      data-tucked={place > 0 || undefined}
      data-cued={cue || undefined}
      style={{
        "--tilt": `${(((seed % 100) / 100 - 0.5) * 2.2).toFixed(2)}deg`,
        "--shift": (((seed >> 8) % 100) / 50 - 1).toFixed(2),
        zIndex: 40 - place,
      }}
    >
      <div className="sheet flyer-sheet">
        <p className="flyer-top toner">
          <span>
            {pole.city.name} {pole.city.body}
          </span>
          <span>{longDate(pole.meeting.date)}</span>
        </p>
        <WoodType as="h2" id={headline} className="toner">
          {flyer.headline}
        </WoodType>
        {flyer.state === "flagged" && (
          <p className="flyer-flagged">a reader says something here is wrong</p>
        )}
        <div className="flyer-body">
          <div className="toner">
            <p className="flyer-gist">{flyer.gist}</p>
            <p className="flyer-file">
              {flyer.stage && <>{flyer.stage}. </>}
              {flyer.fileNumber && (
                <>
                  <a href={flyer.sourceUrl} target="_blank" rel="noreferrer">
                    File {flyer.fileNumber}
                  </a>
                  .{" "}
                </>
              )}
              {tornByAll > 0 && (
                <>{count(tornByAll, "tab")} torn off so far. </>
              )}
              <FlagButton flyerId={flyer.id} />
            </p>
          </div>
          <div className="flyer-result">
            <Stamp>{outcome.word}</Stamp>
            <p className="flyer-count toner">
              {outcome.ayes} <small>to</small> {outcome.noes}
            </p>
          </div>
        </div>
        {flyer.together && <Together items={flyer.together} />}
        <Blanks flyer={flyer} />
      </div>
      <Fringe
        pole={pole}
        flyer={flyer}
        torn={torn}
        cue={
          next
            ? { tabId: next.id, words: takenHere ? "take another" : "take one" }
            : undefined
        }
      />
      <Staple className="top-[1.6cqi] left-[3cqi]" turn={-38} />
      <Staple className="top-[1.2cqi] right-[3.5cqi]" turn={24} />
    </article>
  );
}

/** Why any tabs on this flyer are blank. The tabs themselves are too narrow to say. */
function Blanks({ flyer: { tabs, voteAtMs } }: { flyer: FlyerView }) {
  const blanks = tabs.filter((tab) => tab.state === "blank");
  if (!blanks.length) return null;
  return (
    <ul className="flyer-blanks toner">
      {blanks.map((tab) => (
        <li key={tab.id}>
          {tab.lastName} is blank. {tab.blankReason}{" "}
          <a
            href={tab.listenUrl}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Listen at {clock(tab.answer?.atMs ?? voteAtMs)}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Items that show before the rest are folded away. */
const LISTED = 6;

/** Everything that passed on the same roll call, in small print. */
function Together({ items }: { items: NonNullable<FlyerView["together"]> }) {
  const line = ({ fileNumber, title }: (typeof items)[number], i: number) => (
    <li key={fileNumber ?? i}>
      {title}{" "}
      {fileNumber && <span className="whitespace-nowrap">({fileNumber})</span>}
    </li>
  );
  return (
    <div className="flyer-together toner">
      <ul>{items.slice(0, LISTED).map(line)}</ul>
      {items.length > LISTED && (
        <details>
          <summary>and {items.length - LISTED} more</summary>
          <ul>{items.slice(LISTED).map(line)}</ul>
        </details>
      )}
    </div>
  );
}
