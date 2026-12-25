import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "react-router";
import { useClip } from "../audio/usePlayer";
import type { VoicedPage } from "../flyer/votes";
import { prefersStillness } from "../lib/media";
import { tornSheet } from "../paper/edges";
import { seedOf } from "../paper/random";
import { CopyLink } from "./CopyLink";
import { FlyingStrip } from "./FlyingStrip";
import { PlayButton } from "./PlayButton";
import { Said } from "./Said";
import { RecordsDiffer, Settled } from "./Settled";
import { useTearing, type Grip } from "./tearing";

/** How long a tab stays in the hand once the voice has finished. */
const LINGER_MS = 5000;

type Props = {
  page: VoicedPage;
  grip?: Grip;
  leaving: boolean;
  onGone: () => void;
};

/** The tab in the visitor's hand: it arrives folded, opens to show the words, and drops into the pocket. */
export function HeldSlip({ page, grip, leaving, onGone }: Props) {
  const { tab, flyer } = page;
  const { letGo } = useTearing();
  const [arrived, setArrived] = useState(!grip || prefersStillness());
  const [busy, setBusy] = useState(false);
  const slip = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const status = useClip(tab.id);
  const gone = useEffectEvent(onGone);

  // Another voice has started somewhere else, or this one finished a while ago: put the tab away.
  const interrupted = arrived && status === "idle";
  useEffect(() => {
    if (leaving || busy || (status !== "ended" && !interrupted)) return;
    const timer = setTimeout(letGo, interrupted ? 0 : LINGER_MS);
    return () => clearTimeout(timer);
  }, [status, interrupted, leaving, busy, letGo]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") letGo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [letGo]);

  // Fold up and fall. Without motion it is simply gone.
  useEffect(() => {
    if (!leaving) return;
    const paper = slip.current;
    if (!paper || prefersStillness()) return gone();
    const fall = paper.animate(
      [
        { transform: "none", clipPath: "inset(-20px -20px -20px -20px)" },
        {
          transform: "translateY(12px) rotate(3deg)",
          clipPath: "inset(-20px -20px 62% -20px)",
          offset: 0.35,
        },
        {
          transform: "translate(34%, 420px) rotate(62deg) scale(.45)",
          clipPath: "inset(-20px -20px 78% -20px)",
        },
      ],
      {
        duration: 460,
        easing: "cubic-bezier(.5, 0, .85, .5)",
        fill: "forwards",
      },
    );
    fall.onfinish = () => gone();
  }, [leaving]);

  return (
    <>
      <section
        ref={slip}
        aria-label={`The tab in your hand: ${tab.memberName}`}
        className="slip"
        data-paper={flyer.paper}
        data-open={arrived || undefined}
        inert={leaving}
        onPointerEnter={() => setBusy(true)}
        onPointerLeave={() => setBusy(false)}
        onFocus={() => setBusy(true)}
        onBlur={() => setBusy(false)}
      >
        <div className="slip-shadow" />
        <div
          className="slip-paper sheet"
          style={{ clipPath: tornSheet(seedOf(tab.id), "left", 10, 26) }}
        >
          <div ref={head} className="slip-head">
            <p>{tab.memberName}</p>
          </div>
          <div className="slip-body">
            <Said tab={tab} />
            <Settled page={page} />
            <RecordsDiffer tab={tab} />
            <div className="slip-foot">
              <PlayButton tab={tab} />
              <CopyLink tabId={tab.id} />
              <Link to={`/tab/${tab.id}`}>Open</Link>
              <button type="button" onClick={letGo}>
                Pocket it
              </button>
            </div>
          </div>
        </div>
      </section>
      {grip && !arrived && (
        <div data-paper={flyer.paper}>
          <FlyingStrip
            tab={tab}
            grip={grip}
            landing={head}
            onLanded={() => setArrived(true)}
          />
        </div>
      )}
    </>
  );
}
