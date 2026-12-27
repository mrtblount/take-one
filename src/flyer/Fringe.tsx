import type { FlyerView, PoleView } from "../../convex/views";
import { pageOf } from "../data/pages";
import { BlankTab, QuietTab, Tab } from "./Tab";
import { Tabs } from "./Tabs";
import { hasVoice } from "./votes";

type Props = {
  pole: PoleView;
  flyer: FlyerView;
  torn: ReadonlySet<string>;
  /** The tab the hand-lettered cue points at, and what it says. */
  cue?: { tabId: string; words: string };
};

/** A council's tabs: a voice to tear off, a blank one, or a vote with no moment in the recording. */
export function Fringe({ pole, flyer, torn, cue }: Props) {
  const { tabs, voteAtMs } = flyer;
  return (
    <Tabs
      cue={cue}
      tabs={tabs.map((tab) => {
        const page = pageOf(pole, flyer, tab);
        return {
          id: tab.id,
          lastName: tab.lastName,
          tab: hasVoice(page) ? (
            <Tab page={page} torn={torn.has(tab.id)} />
          ) : tab.state === "blank" ? (
            <BlankTab tab={tab} atMs={tab.answer?.atMs ?? voteAtMs} />
          ) : (
            <QuietTab tab={tab} />
          ),
        };
      })}
    />
  );
}
