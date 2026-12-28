// One voice at a time. The whole site shares this player and its single audio element, so tearing a
// second tab stops the first.

export type Status =
  "idle" | "loading" | "playing" | "paused" | "ended" | "blocked" | "failed";
export type Clip = { id: string; url: string };
type Listeners = Set<() => void>;

function createPlayer() {
  const audio = new Audio();
  const statusListeners: Listeners = new Set();
  const timeListeners: Listeners = new Set();
  const warmed = new Set<string>();
  let clip: Clip | null = null;
  let status: Status = "idle";
  let ms = 0;
  let frame = 0;

  const listenWith = (listeners: Listeners) => (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const tell = (listeners: Listeners) =>
    listeners.forEach((listener) => listener());

  function become(next: Status) {
    status = next;
    cancelAnimationFrame(frame);
    if (next === "playing") tick();
    tell(statusListeners);
    tell(timeListeners);
  }

  // `timeupdate` fires about four times a second, too coarse to light up single words.
  function tick() {
    ms = audio.currentTime * 1000;
    tell(timeListeners);
    frame = requestAnimationFrame(tick);
  }

  function start() {
    const asked = clip;
    become("loading");
    audio.play().then(
      () => {
        if (clip === asked) become("playing");
      },
      (error: unknown) => {
        // Tearing another tab interrupts this promise. That is not a failure.
        const name = error instanceof DOMException ? error.name : "";
        if (clip !== asked || name === "AbortError") return;
        become(name === "NotAllowedError" ? "blocked" : "failed");
      },
    );
  }

  /** Plays a clip from its first word, or from a moment in it, stopping whatever was playing. */
  function play(next: Clip, fromMs = 0) {
    const from = Math.max(0, fromMs);
    if (clip?.url !== next.url) audio.src = next.url;
    audio.currentTime = from / 1000;
    // A clip that has not loaded yet may not keep the moment it was given, so it is given again when it has.
    if (from > 0 && audio.readyState === 0) {
      audio.addEventListener(
        "loadedmetadata",
        () => {
          if (clip === next) audio.currentTime = from / 1000;
        },
        { once: true },
      );
    }
    clip = next;
    ms = from;
    start();
  }

  /** Pause, carry on, or start from the top: whichever pressing the button again should mean. */
  function toggle(next: Clip) {
    if (clip?.id !== next.id || status === "ended" || status === "failed")
      play(next);
    else if (status === "playing") audio.pause();
    else start();
  }

  function stop() {
    audio.pause();
    clip = null;
    become("idle");
  }

  audio.addEventListener("pause", () => {
    if (status === "playing" && !audio.ended) become("paused");
  });
  audio.addEventListener("ended", () => become("ended"));

  return {
    play,
    toggle,
    stop,
    /** A phone may refuse sound that starts mid-drag. Lifting the finger is a gesture it accepts. */
    retryIfBlocked() {
      if (status === "blocked") start();
    },
    /** Fetches a clip ahead of time, so that the voice starts the moment the paper gives. */
    warm(url: string | null) {
      if (!url || warmed.has(url)) return;
      warmed.add(url);
      fetch(url, { mode: "no-cors", priority: "low" }).catch(() =>
        warmed.delete(url),
      );
    },
    /** Nobody is being listened to, so another sound would not talk over them. */
    isQuiet: () => status !== "playing" && status !== "loading",
    statusOf: (id: string): Status => (clip?.id === id ? status : "idle"),
    /** Milliseconds into the clip, or null when this clip is not under way. */
    momentIn: (id: string) =>
      clip?.id === id &&
      (status === "loading" || status === "playing" || status === "paused")
        ? ms
        : null,
    onStatus: listenWith(statusListeners),
    onTime: listenWith(timeListeners),
  };
}

export const player = createPlayer();
