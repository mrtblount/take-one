import { persisted } from "../lib/persisted";
import { usePocket } from "../pocket/torn";

// Notes in somebody's hand that name the parts of the street for a newcomer. They are up until the first
// tab is torn, or until they are put away. This browser remembers.
const isKept = (value: unknown): value is boolean | null =>
  value === null || typeof value === "boolean";
const up = persisted<boolean | null>("take-one/notes", null, isKept);

/** Whether the notes are up. Somebody with a tab in their pocket already knows what one is. */
export function useNotes(): boolean {
  const kept = up.use();
  const pocket = usePocket();
  return kept ?? pocket.length === 0;
}

export const putNotesUp = () => up.set(true);
export const putNotesAway = () => up.set(false);
