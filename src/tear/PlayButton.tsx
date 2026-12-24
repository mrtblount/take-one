import { player } from "../audio/player";
import { useClip } from "../audio/usePlayer";
import type { VoicedTab } from "../flyer/votes";

type Props = { tab: VoicedTab; className?: string };

/** Play, pause or play again. When a clip will not load it says so and points at the full recording. */
export function PlayButton({ tab, className }: Props) {
  const status = useClip(tab.id);
  const { id, clipUrl } = tab;
  if (status === "failed") {
    return (
      <p role="alert">
        This clip did not load.{" "}
        <a href={tab.listenUrl} target="_blank" rel="noreferrer">
          Hear it in the full recording
        </a>
      </p>
    );
  }
  const seconds = Math.round(tab.clipMs / 1000);
  const words = {
    playing: "Pause",
    loading: "Pause",
    paused: "Carry on",
    ended: "Play again",
    blocked: "Press to play",
    idle: `Play (${seconds} seconds)`,
  };
  return (
    <button
      type="button"
      className={className}
      onClick={() => player.toggle({ id, url: clipUrl })}
    >
      {words[status]}
    </button>
  );
}
