// Shapes that only the site's smaller surfaces read. The main ones live in convex/views.ts.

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

/** The rules a flyer lives by, read from the state machine that runs them. */
export type Rulebook = {
  description: string;
  states: { kind: string; description: string; count: number }[];
  transitions: {
    from: string;
    to: string | null;
    event: string;
    by: "server" | "reader" | "timer";
    description: string;
    /** What the rules answer when they refuse this step. */
    whyNot: string | null;
  }[];
};

/** How the votes on the tabs compare with the clerks' own records. */
export type Score = {
  note: string;
  rows: {
    city: string;
    meetings: number;
    decisions: number;
    found: number;
    votes: number;
    right: number;
    wrong: number;
    blank: number;
  }[];
};

/** A meeting that has happened and whose recording nobody has brought yet. */
export type WaitingMeeting = {
  city: string;
  date: string;
  title: string;
  playerUrl: string;
};
