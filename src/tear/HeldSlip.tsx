import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useClip } from "../audio/usePlayer";
import type { VoicedPage } from "../flyer/votes";
import { prefersStillness } from "../lib/media";
import { CopyLink } from "./CopyLink";
import { PlayButton } from "./PlayButton";
import { Said } from "./Said";
import { RecordsDiffer, Settled } from "./Settled";
import { Slip } from "./Slip";
import { useTearing, type Grip } from "./tearing";

/** How long a tab stays in the hand once the voice has finished. */
const LINGER_MS = 5000;

type Props = {
  page: VoicedPage;
  grip?: Grip;
  leaving: boolean;
  onGone: () => void;
};

/** The tab in the visitor's hand, with the member's voice playing from it. */
export function HeldSlip({ page, grip, leaving, onGone }: Props) {
  const { tab, flyer } = page;
  const { letGo } = useTearing();
  const [arrived, setArrived] = useState(!grip || prefersStillness());
  const [busy, setBusy] = useState(false);
  const status = useClip(tab.id);

  // Another voice has started somewhere else, or this one finished a while ago: put the tab away.
  const interrupted = arrived && status === "idle";
  useEffect(() => {
    if (leaving || busy || (status !== "ended" && !interrupted)) return;
    const timer = setTimeout(letGo, interrupted ? 0 : LINGER_MS);
    return () => clearTimeout(timer);
  }, [status, interrupted, leaving, busy, letGo]);

  return (
    <Slip
      strip={{
        id: tab.id,
        lastName: tab.lastName,
        note: tab.remark ? "says why" : undefined,
      }}
      name={tab.memberName}
      paper={flyer.paper}
      grip={grip}
      leaving={leaving}
      onGone={onGone}
      onArrived={() => setArrived(true)}
      onBusy={setBusy}
      foot={
        <>
          <PlayButton tab={tab} />
          <CopyLink address={`/t/${tab.id}`} />
          <Link to={`/tab/${tab.id}`}>Open</Link>
          <button type="button" onClick={letGo}>
            Pocket it
          </button>
        </>
      }
    >
      <Said tab={tab} />
      <Settled page={page} />
      <RecordsDiffer tab={tab} />
    </Slip>
  );
}
