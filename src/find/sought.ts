import { useLocation } from "react-router";

/** What a link from the search carries along: the words that were looked for. */
export type Sought = { sought: string };

/** The words the reader was looking for when they followed a link here, or nothing. */
export function useSought(): string {
  const state = useLocation().state as Partial<Sought> | null;
  return typeof state?.sought === "string" ? state.sought : "";
}

/** Whether a text has every word somebody is looking for. */
export function hasWords(text: string, sought: string): boolean {
  const words = sought.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const within = text.toLowerCase();
  return words.length > 0 && words.every((word) => within.includes(word));
}
