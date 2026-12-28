/** How far the tabs stick out over the hem on a wide screen, in pixels. The first one leans the most. */
const STICKS_OUT = 52;

/** How far up the window the pocket reaches: as it is now, and as it would with tabs in it. */
export function pocketReach(): { now: number; full: number } {
  const pocket = document.querySelector(".pocket");
  if (!pocket) return { now: window.innerHeight, full: window.innerHeight };
  const hem = pocket.getBoundingClientRect().top;
  const tabs = [...pocket.querySelectorAll(".pocket-tab")].map(
    (tab) => tab.getBoundingClientRect().top,
  );
  const now = Math.min(hem, ...tabs);
  return { now, full: Math.min(now, hem - STICKS_OUT) };
}
