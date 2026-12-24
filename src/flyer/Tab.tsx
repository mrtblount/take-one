import type { TabView } from "../../convex/views";
import { player } from "../audio/player";
import { useClip } from "../audio/usePlayer";
import { clock } from "../lib/format";
import { stubPath, tornLine } from "../paper/edges";
import { seedOf } from "../paper/random";
import { Strip, TEAR_DEPTH } from "../tear/Strip";
import { useTearGesture } from "../tear/useTearGesture";
import { useTearing } from "../tear/tearing";
import { blankReason, voteWord, type VoicedPage } from "./votes";

type Props = { page: VoicedPage; torn: boolean };

/** One member's vote, on the end of the flyer. Tear it off to hear them. */
export function Tab({ page, torn }: Props) {
  const { tab } = page;
  const { tear, hold, letGo } = useTearing();
  const status = useClip(tab.id);
  const word = voteWord(tab);
  const note = tab.remark ? "says why" : undefined;
  const playing = status === "playing";

  const gesture = useTearGesture(torn, (grip) => {
    if (!torn) tear(page, grip);
    else if (playing) letGo();
    else hold(page);
  });

  // Starts with exactly what is printed, so that "click Nay Gilmore" works for people who speak to their browser.
  const label = torn
    ? `${word} ${playing ? "stop" : "again"}. ${tab.memberName}'s torn tab.`
    : `${[word, tab.lastName, note].filter(Boolean).join(" ")}. Tear this tab to hear ${tab.memberName}.`;

  return (
    <button
      {...gesture}
      type="button"
      className="tab"
      aria-label={label}
      onPointerEnter={() => player.warm(tab.clipUrl)}
      onFocus={() => player.warm(tab.clipUrl)}
    >
      <VoteCell vote={tab.vote} word={word} />{" "}
      {torn ? (
        <span
          className="stub"
          style={{
            clipPath: stubPath(tornLine(seedOf(tab.id), 9), TEAR_DEPTH),
          }}
        >
          {playing ? "stop" : "again"}
        </span>
      ) : (
        <Strip id={tab.id} name={tab.lastName} note={note} longer={!!note} />
      )}
    </button>
  );
}

/** A member with a vote but no moment in the recording, because the clerk did not call them. */
export function QuietTab({ tab }: { tab: TabView }) {
  const word = tab.vote ? voteWord({ vote: tab.vote, answer: tab.answer }) : "";
  return (
    <div className="tab tab-quiet">
      <p className="sr-only">
        {tab.memberName}, {word}. The clerk did not call them, so there is
        nothing to hear.
      </p>
      <VoteCell vote={tab.vote} word={word} />
      <Strip id={tab.id} name={tab.lastName} note="not called" />
    </div>
  );
}

/** A tab whose checks did not all pass. It claims nothing: it says where to listen instead. */
export function BlankTab({ tab, atMs }: { tab: TabView; atMs: number }) {
  const note = `listen ${clock(atMs)}`;
  return (
    <a
      className="tab tab-blank"
      href={tab.listenUrl}
      target="_blank"
      rel="noreferrer"
      aria-label={`${tab.lastName} ${note}. This tab is blank. ${blankReason(tab)}`}
    >
      <VoteCell vote={null} word="" />
      <Strip id={tab.id} name={tab.lastName} note={note} />
    </a>
  );
}

function VoteCell({ vote, word }: { vote: TabView["vote"]; word: string }) {
  return (
    <span aria-hidden className="vote" data-vote={vote ?? "blank"}>
      <span className="toner">{word}</span>
    </span>
  );
}
