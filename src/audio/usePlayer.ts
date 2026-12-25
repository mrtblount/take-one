import { useSyncExternalStore } from "react";
import { player, type Status } from "./player";

/** What the shared player is doing with this clip: "idle" whenever it is playing something else. */
export function useClip(id: string): Status {
  return useSyncExternalStore(player.onStatus, () => player.statusOf(id));
}

/**
 * Something about the current moment in a clip, such as how many words have been said. `read` is
 * asked on every frame, but the component renders again only when its answer changes. When the clip
 * is not under way it is asked about the end, so words that are not being spoken are simply printed.
 */
export function useMoment<T extends number | boolean>(
  id: string,
  read: (ms: number) => T,
): T {
  return useSyncExternalStore(player.onTime, () =>
    read(player.momentIn(id) ?? Infinity),
  );
}
