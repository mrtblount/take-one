import {
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { pocketReach } from "../pocket/reach";
import { usePocket } from "../pocket/torn";
import { InHandContext } from "../tear/tearing";
import { standAt, type Standing, type Tried } from "./standing";

/** Street kept clear between the signpost's last blade and the pocket, in pixels. */
const CLEAR = 8;
/** Between the last sign on a pole and the tip of the signpost under it. */
const UNDER = 2;
/** And between those signs and a blade beside them. */
const ASIDE = 6;
/** With no pole in sight, the wires overhead are the only thing the signpost has to stay below. */
const OVERHEAD = 130;
/** What hangs on a pole, and what the signpost must not be moved up over. */
const HANGS =
  ".pole-name > .blade, .far-name > .blade, .far-latest > .day-plate, .plate, .far-earlier";

/** Where a sign ends. One that is only words is as wide as they are, and not as the room they were given. */
function edgeOf(sign: Element): DOMRect {
  if (!sign.matches(".plate:not(.plate-going-up)"))
    return sign.getBoundingClientRect();
  const words = document.createRange();
  words.selectNodeContents(sign);
  return words.getBoundingClientRect();
}

type Stands = Standing & {
  /** The pocket has just filled or emptied, so the move is one to be seen. */
  slides: boolean;
};

const AS_IT_COMES = { room: Infinity, raise: 0, slides: false };

/** Measures the signpost as it would be with so many poles in sight. Nothing is drawn in between. */
function tryOn(street: HTMLElement, poles: number): Tried {
  street.dataset.poles = `${poles}`;
  const post = street.querySelector<HTMLElement>(".signpost")!;
  const list = post.querySelector("ul")!;
  const top = street.getBoundingClientRect().top;
  const [more, ...signs] = [
    ...list.querySelectorAll<HTMLElement>("li"),
  ].reverse();
  // Those poles that are in sight have no blade.
  const blades = signs.reverse().slice(poles);

  // Each sign on a pole holds down the first part of the signpost that is under it.
  const head = post.querySelector("p")!;
  const parts = [head, ...blades].map((part) => ({
    left: part.getBoundingClientRect().left,
    right: part.getBoundingClientRect().right,
    // The tip of the post is over its first sign.
    down: part === head ? 0 : list.offsetTop + part.offsetTop,
  }));
  const over = [...street.parentElement!.querySelectorAll(HANGS)]
    .map(edgeOf)
    .filter(({ width }) => width > 0)
    .flatMap(({ left, right, bottom }) =>
      parts
        .filter((part) => part.left < right + ASIDE && part.right > left)
        .map(({ down }) => bottom - top + UNDER - down),
    );
  // Where it is laid out, which being moved up from there does not change.
  const stands = post.offsetTop;
  const height = (sign: HTMLElement) => sign.getBoundingClientRect().height;
  const page = top + window.scrollY;
  return {
    stands: page + stands,
    highest: page + Math.min(stands, Math.max(poles ? 0 : OVERHEAD, ...over)),
    head: list.offsetTop,
    blades: blades.map(height),
    more: height(more),
    gap: parseFloat(getComputedStyle(list).rowGap) || 0,
  };
}

/** Tries on one pole after another, and leaves the page as it found it. */
function measure(
  street: HTMLElement,
  poles: number,
  reach: ReturnType<typeof pocketReach>,
): Standing {
  const drawn = street.dataset.poles;
  // Every blade is up while this is on.
  street.dataset.trying = "";
  const at = standAt(poles, (n) => tryOn(street, n), {
    now: reach.now - CLEAR,
    full: reach.full - CLEAR,
  });
  street.dataset.poles = drawn;
  delete street.dataset.trying;
  return at;
}

/**
 * How much street is in sight, and where the signpost at the end of it stands, so that the pocket in the
 * corner never covers a blade. How tall its blades come out, and how far down the signs on the poles go,
 * depends on the names on them, so it is tried on, before anything is drawn. Where the street is under
 * the pole and not beside it, as on a phone, everything stays where it is.
 *
 * `poles` is how many there are to be seen at most.
 */
export function useStanding(
  street: RefObject<HTMLElement | null>,
  poles: number,
): Stands {
  const [stands, setStands] = useState<Stands | null>(null);
  const last = useRef({ now: 0, height: 0 });
  // Asked again when a tab goes into the pocket or comes out of it. One in the hand is not in it yet.
  usePocket();
  use(InHandContext);

  const stand = () => {
    const nav = street.current;
    if (!nav?.querySelector(".signpost")) return;
    const reach = pocketReach();
    const { now, height } = last.current;
    last.current = { now: reach.now, height: window.innerHeight };
    const next: Stands = window.matchMedia("(width >= 68rem)").matches
      ? {
          ...measure(nav, poles, reach),
          slides: height === window.innerHeight && now !== reach.now,
        }
      : { poles, ...AS_IT_COMES };
    setStands((was) =>
      was?.poles === next.poles &&
      was.room === next.room &&
      was.raise === next.raise
        ? was
        : next,
    );
  };

  useLayoutEffect(stand);
  useEffect(() => {
    const nav = street.current;
    if (!nav) return;
    // The names, the days and the letters they are set in all arrive after the poles do.
    const grown = new ResizeObserver(stand);
    for (const part of nav.querySelectorAll(".far-pole, .signpost li"))
      grown.observe(part);
    window.addEventListener("resize", stand);
    return () => {
      grown.disconnect();
      window.removeEventListener("resize", stand);
    };
  });
  return stands ?? { poles, ...AS_IT_COMES };
}
