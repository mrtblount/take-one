import { useEffect, useState } from "react";

/** How far down the window the reader is taken to be looking, in hundredths. */
const LOOKING_AT = 42;

/**
 * Which of these elements the reader is at, by id: the one across the middle of the window, or else
 * the last one they passed. Nothing runs while the page is scrolled, except when one of them gets there.
 */
export function useAtMiddle(ids: string[]): string | null {
  const [here, setHere] = useState<string | null>(null);
  const all = ids.join(" ");
  useEffect(() => {
    const elements = all
      .split(" ")
      .flatMap((id) => document.getElementById(id) ?? []);
    const look = () => {
      const line = (window.innerHeight * LOOKING_AT) / 100;
      const passed = elements.filter(
        (element) => element.getBoundingClientRect().top < line,
      );
      setHere((passed[passed.length - 1] ?? elements[0])?.id ?? null);
    };
    const watcher = new IntersectionObserver(look, {
      rootMargin: `-${LOOKING_AT}% 0px -${99 - LOOKING_AT}% 0px`,
    });
    elements.forEach((element) => watcher.observe(element));
    return () => watcher.disconnect();
  }, [all]);
  return here;
}
