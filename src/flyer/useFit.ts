import { useLayoutEffect, type RefObject } from "react";

/** Narrower than this and a flyer is laid out for a phone, with its tabs in two rows. */
const NARROWEST = 474;
const STEP = 6;

/**
 * Cuts the first flyer on a pole small enough that all of it is in the window: the words, every tab, and
 * the hand-lettered cue under them. How tall a flyer comes out depends on where its words break, so it is
 * tried on, before anything is drawn. A phone has its own layout and is left alone. If even the smallest
 * is too tall, that is what it gets.
 *
 * `counted` turns true when the count of torn tabs arrives, which can add a line. It is tried on again
 * then, and never because a tab was torn: nothing may move under the hand that is tearing.
 */
export function useFit(
  hung: RefObject<HTMLElement | null>,
  first: boolean,
  counted: boolean,
) {
  useLayoutEffect(() => {
    const sheet = hung.current;
    if (!first || !sheet) return;
    const fit = () => {
      sheet.style.removeProperty("--fit");
      if (!window.matchMedia("(width >= 68rem)").matches) return;
      const top = sheet.getBoundingClientRect().top + window.scrollY;
      const tooTall = () => {
        // The words of the cue hang lowest. A flyer without one ends with its tabs.
        const parts = sheet.querySelectorAll<HTMLElement>(
          ".fringe, .cue-words",
        );
        const lowest = Math.max(
          ...[...parts].map((part) => part.getBoundingClientRect().bottom),
        );
        return lowest + window.scrollY > window.innerHeight - 4;
      };
      if (top > window.innerHeight / 2) return;
      for (
        let width = sheet.offsetWidth;
        width >= NARROWEST && tooTall();
        width -= STEP
      )
        sheet.style.setProperty("--fit", `${width}px`);
    };
    fit();
    window.addEventListener("resize", fit);
    void document.fonts.ready.then(fit);
    return () => window.removeEventListener("resize", fit);
  }, [hung, first, counted]);
}
