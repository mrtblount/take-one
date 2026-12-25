// Shapes that only the site's smaller surfaces read. The ones a query returns live in convex/views.ts,
// so the pages and the backend cannot drift apart.
export type { Rulebook, Score, WaitingMeeting } from "../../convex/views";

/** What a reader can say is wrong. */
export type FlagAbout = "vote" | "voice" | "words" | "headline" | "other";
export type Flag = {
  flyerId: string;
  tabId?: string;
  about: FlagAbout;
  note: string;
};
/** Whether a flag was taken, and if not, why. */
export type FlagReply = { ok: boolean; why: string | null };
