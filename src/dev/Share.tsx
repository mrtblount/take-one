import "./share.css";
import { stubPath, tornLine } from "../paper/edges";
import { Crossarm } from "../scene/Crossarm";
import { Staple } from "../scene/Staple";
import { Wires } from "../scene/Wires";
import { Strip, TEAR_DEPTH } from "../tear/Strip";
import { WoodType } from "../type/WoodType";

const TABS = 11;
const MISSING = 6;

/**
 * Development only. The picture a link to Take One unfurls with. To make it again, open /dev/share
 * in a window of exactly 1200 by 630 and save a screenshot as public/share.png. It is used for every
 * link, so it names no member and shows no vote.
 */
export function Component() {
  return (
    <div className="share">
      <title>Share picture | Take One</title>
      <div className="share-distance">
        <Wires />
        <i>
          <Crossarm />
        </i>
        <i>
          <Crossarm />
        </i>
        <i>
          <Crossarm />
        </i>
      </div>
      <div className="pole share-pole" />
      <article className="flyer share-flyer" data-paper="canary">
        <div className="sheet flyer-sheet">
          <p className="flyer-top toner">
            <span>Your city council&rsquo;s last meeting</span>
            <span>on a telephone pole</span>
          </p>
          <WoodType as="h1" className="toner" height={0.3}>
            Take one
          </WoodType>
          <p className="share-words toner">
            Tear a tab. Hear a member say how they voted, and why, in their own
            voice.
          </p>
        </div>
        <ul className="fringe" style={{ "--narrow": TABS, "--wide": TABS }}>
          {Array.from({ length: TABS }, (_, i) => (
            <li
              key={i}
              style={{ "--at": (((i + 0.5) / TABS) * 2 - 1).toFixed(2) }}
            >
              <span className="tab">
                {i === MISSING ? (
                  <span
                    className="stub"
                    style={{ clipPath: stubPath(tornLine(5, 9), TEAR_DEPTH) }}
                  />
                ) : (
                  <Strip
                    id={`share ${i}`}
                    name="Take one"
                    note={i % 4 === 1 ? "says why" : undefined}
                    longer={i % 4 === 1}
                  />
                )}
              </span>
            </li>
          ))}
        </ul>
        <Staple className="top-[12px] left-[18px]" turn={-38} />
        <Staple className="top-[10px] right-[20px]" turn={24} />
      </article>
      <div className="share-loose" data-paper="canary">
        <Strip id="share loose" name="Take one" note="says why" longer loose />
      </div>
    </div>
  );
}
