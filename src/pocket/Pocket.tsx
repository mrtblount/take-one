import { use, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { tabOf } from "../congress/places";
import { useTab } from "../data/hooks";
import { hasVoice } from "../flyer/votes";
import { count } from "../lib/format";
import { tornSheet } from "../paper/edges";
import { seedOf } from "../paper/random";
import { CopyLink } from "../tear/CopyLink";
import { InHandContext, useTearing } from "../tear/tearing";
import { putBack, usePocket, type Torn } from "./torn";

/** How many tabs stick out before the rest are only counted. */
const SHOWING = 6;

/** A work-shirt pocket in the corner of every page, with the tabs this visitor has torn sticking out of it. */
export function Pocket() {
  const inHand = use(InHandContext);
  const torn = usePocket().filter((tab) => tab.id !== inHand);
  const id = useId();
  const tray = useRef<HTMLDivElement>(null);
  // Each tab laid out in the tray looks itself up, so nothing is laid out until the tray is first opened.
  const [opened, setOpened] = useState(false);
  const close = () => tray.current?.hidePopover();
  const label = torn.length
    ? `${count(torn.length, "tab")} in your pocket`
    : "Your pocket is empty";
  return (
    <aside aria-label="Your pocket">
      <button
        type="button"
        className="pocket"
        popoverTarget={id}
        data-empty={!torn.length || undefined}
      >
        <span aria-hidden className="pocket-tabs">
          {torn.slice(-SHOWING).map((tab, i) => (
            <span
              key={tab.id}
              className="pocket-tab sheet"
              data-paper={tab.paper}
              style={{ "--i": i }}
            >
              <b data-vote={tab.vote}>{tab.word}</b>
              <span>{tab.lastName}</span>
            </span>
          ))}
        </span>
        <span className="pocket-front">{label}</span>
      </button>
      <div
        ref={tray}
        id={id}
        popover="auto"
        className="tray"
        onBeforeToggle={() => setOpened(true)}
      >
        <div className="tray-top">
          <h2>{label}</h2>
          <button type="button" className="tray-close" onClick={close}>
            Close
          </button>
        </div>
        {torn.length > 1 && (
          <button
            type="button"
            className="tray-all"
            onClick={() => putBack(torn.map((tab) => tab.id))}
          >
            Put them all back
          </button>
        )}
        {opened && torn.length > 0 && (
          <ul>
            {[...torn]
              .reverse()
              .map((tab) =>
                tab.congress ? (
                  <MemberTrayTab key={tab.id} torn={tab} onLeave={close} />
                ) : (
                  <TrayTab key={tab.id} torn={tab} onLeave={close} />
                ),
              )}
          </ul>
        )}
        {torn.length === 0 && (
          <p>
            Tear a tab off any flyer and it lands here. It stays in this
            browser.
          </p>
        )}
      </div>
    </aside>
  );
}

function TrayTab({ torn, onLeave }: { torn: Torn; onLeave: () => void }) {
  // Asked for again, not kept: a tab that has been corrected since must not play its old voice.
  const page = useTab(torn.id);
  const { hold } = useTearing();
  // Its flyer came down after it was torn, or the whole pole was put up again with new ones.
  if (page === null) return <GoneTab torn={torn} />;
  return (
    <li
      className="tray-tab sheet"
      data-paper={torn.paper}
      style={{ clipPath: tornSheet(seedOf(torn.id), "left", 9, 12) }}
    >
      <p className="tray-vote" data-vote={torn.vote}>
        {torn.word}
      </p>
      <div>
        <p className="tray-name">{torn.name}</p>
        <p className="tray-headline">{torn.headline}</p>
        <p className="tray-actions">
          {page && hasVoice(page) && (
            <button
              type="button"
              onClick={() => {
                onLeave();
                hold(page);
              }}
            >
              Play
            </button>
          )}
          <CopyLink address={`/t/${torn.id}`} />
          <Link to={`/tab/${torn.id}`} onClick={onLeave}>
            Open
          </Link>
          <button type="button" onClick={() => putBack([torn.id])}>
            Put it back
          </button>
        </p>
      </div>
    </li>
  );
}

/** A tab off Congress's pole. A roll call is never taken down, and there is nothing to play. */
function MemberTrayTab({ torn, onLeave }: { torn: Torn; onLeave: () => void }) {
  const { state: code = "", key = "", who = "" } = torn.congress ?? {};
  const page = tabOf({ code }, key, who);
  return (
    <li
      className="tray-tab sheet"
      data-paper={torn.paper}
      style={{ clipPath: tornSheet(seedOf(torn.id), "left", 9, 12) }}
    >
      <p className="tray-vote" data-vote={torn.vote}>
        {torn.word}
      </p>
      <div>
        <p className="tray-name">{torn.name}</p>
        <p className="tray-headline">{torn.headline}</p>
        <p className="tray-actions">
          <Link to={page} onClick={onLeave}>
            Open
          </Link>
          <CopyLink address={page} />
          <button type="button" onClick={() => putBack([torn.id])}>
            Put it back
          </button>
        </p>
      </div>
    </li>
  );
}

/** A torn tab whose flyer is not up any more. It says so, claims nothing, and can go in the bin. */
function GoneTab({ torn: { id, paper, name, headline } }: { torn: Torn }) {
  return (
    <li
      className="tray-tab tray-gone sheet"
      data-paper={paper}
      style={{ clipPath: tornSheet(seedOf(id), "left", 9, 12) }}
    >
      <div>
        <p className="tray-headline">
          {name}, {headline}
        </p>
        <p>This tab&rsquo;s flyer is not on a pole any more.</p>
        <p className="tray-actions">
          <button type="button" onClick={() => putBack([id])}>
            Put it in the bin
          </button>
        </p>
      </div>
    </li>
  );
}
