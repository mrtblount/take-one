import { useLayoutEffect, type RefObject } from "react";
import { tooTight } from "./follow";

/** The least of the words that is worth showing by itself, in pixels: the first two lines and the top of a third. */
const LEAST = 76;

/** Where the sign over the street ends. On a phone the top of it goes up with the page, and the rest stays. */
function keepUnderSign(card: HTMLElement) {
  const sign = document.querySelector(".signs");
  if (!sign) return;
  const { bottom } = sign.getBoundingClientRect();
  card.style.setProperty("--sign-foot", `${Math.max(0, bottom)}px`);
}

/**
 * The words on a card give up what the card has no room for. If that leaves next to nothing of them, as in
 * a very low window with a long note under the vote, everything between the name and the buttons moves.
 */
function share(card: HTMLElement) {
  const all = card.querySelector<HTMLElement>(".slip-body > .roll > *")!;
  const words = all.querySelector<HTMLElement>(".roll-sheet");
  const at = all.scrollTop;
  card.removeAttribute("data-all");
  const tight =
    !!words &&
    tooTight(
      { at: 0, shows: words.clientHeight, long: words.scrollHeight },
      LEAST,
    );
  card.toggleAttribute("data-all", tight);
  if (tight) all.scrollTop = at;
}

/** Keeps a card in the hand clear of the sign, and shares out the room that leaves among what is on it. */
export function useRoom(card: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = card.current!;
    const place = () => keepUnderSign(el);
    const fit = () => {
      place();
      share(el);
    };
    fit();
    const changed = new ResizeObserver(fit);
    changed.observe(el);
    for (const part of el.querySelectorAll(
      ".roll-sheet, .roll-sheet > *, .slip-foot",
    ))
      changed.observe(part);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", fit);
    return () => {
      changed.disconnect();
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", fit);
    };
  }, [card]);
}
