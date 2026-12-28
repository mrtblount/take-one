// The shapes the transcript reader works with.
//
// Everything under convex/reader/ is plain code with no Convex or Node imports, so the same functions
// run inside a Convex function, in a test, and in a script. Nothing here calls a model.

/**
 * A word and when it is spoken, in milliseconds from the start of the recording. `sp` is a speaker
 * label, when the transcript has one. `unsure`: another speech model heard this word differently.
 */
export type Word = { w: string; s: number; e: number; sp?: string; unsure?: boolean };

/**
 * A member of the council. `from` and `until` are the first and last day seated, where the council's
 * list gives them (roster.ts). The reader is handed the members seated on the meeting's day and does
 * not look at these days itself.
 */
export type Member = { id: string; name: string; lastName: string; aliases?: string[]; from?: string; until?: string };

/** One line of the public agenda. Nothing here says what happened at the meeting. */
export type AgendaLine = {
  id: string;
  order: number;
  agendaNumber: string | null;
  fileNumber: string | null;
  title: string;
  matterType: string | null;
};

/** How a member answered a roll call. */
export type Answer = "aye" | "no" | "abstain" | "recused" | "excused" | "absent" | "present";

/** A stretch of the transcript: word positions (`to` is exclusive) and the times they cover. */
export type Span = { from: number; to: number; startMs: number; endMs: number };

/** An answer that applies to some items only: "No on 1123 and 1124. Aye on all other bills." */
export type Exception = {
  memberId: string;
  answer: Answer;
  /** The items it applies to, as spoken: file numbers ("2026-1123", "1123") or agenda numbers ("6.5"). */
  refs: string[];
  /** Where the transcript says so. */
  evidence: Span;
  /** Whether the member said it in their own answer, or the chair or clerk noted it for them. */
  saidBy: "member" | "clerk";
};

/**
 * A note in the motion that names its items and not, for certain, its members: "noting nos on item 6.33
 * from Council Member Ramachandran" (more than one no, and one name), "with a no vote on item 3" (no
 * name). Somebody's vote on those items differs from their answer in the roll call, and the words do
 * not settle whose. Nobody's vote on those items is stated from the roll call; the other items are
 * not touched.
 */
export type PartialNote = {
  answer: Answer;
  /** The items it names, as spoken: file numbers ("2026-1123", "1123") or agenda numbers ("6.5"). */
  refs: string[];
  /**
   * The members whose names could be read in it. Their votes are not taken from the note, because it
   * speaks of others too. They are kept so that a member's own statement is not printed against it.
   */
  named: string[];
  /** Where the transcript says so. */
  evidence: Span;
  /**
   * "no-name": no member's name could be read. "one-name-for-several": the words speak of several
   * members (a plural answer noun, or a plural title) and one name was read. "name-not-read": the list
   * of names goes on to a word the reader does not know ("from Council Members Boone and Quill").
   */
  why: "no-name" | "one-name-for-several" | "name-not-read";
};

/** One name called in a roll call, and what came back. */
export type Call = {
  /** Who the clerk called. null when the name matched nobody on the roster. */
  memberId: string | null;
  /** The name as the transcript spelled it. */
  calledAs: string;
  /** "position": the spelling was unrecognisable, but only one member fits this place in the calling order. */
  matchedBy: "name" | "position" | null;
  name: Span;
  /** null: no answer was heard. */
  answer: Answer | null;
  /** The answer as the transcript spelled it. */
  heard: string | null;
  answerSpan: Span | null;
  /** "count": the word was unclear, and only this answer makes the count the clerk announced. */
  settledBy: "heard" | "count" | null;
  exceptions: Exception[];
};

/** What the clerk or chair announced after the last answer. */
export type Announcement = {
  span: Span;
  text: string;
  ayes: number | null;
  noes: number | null;
  abstain: number | null;
  excused: number | null;
  absent: number | null;
  present: number | null;
  result: "passed" | "failed" | null;
  /** The words that carry the result: "has been adopted", "ordered published", "motion passes". */
  resultWords: string | null;
  /** Counts announced item by item: "Bill 1123, aye 6, 3 nos. All other bills, 9 ayes." */
  byRef: { ref: string; ayes: number | null; noes: number | null }[];
  /** Members the clerk names straight after a count: "7 ayes, 1 no. Gallo." */
  named?: { answer: Answer; memberIds: string[]; complete?: boolean }[];
};

export type RollCall = {
  index: number;
  kind: "attendance" | "vote";
  /** From the first name to the last answer. */
  span: Span;
  /** What was said just before the first name: what the call is on. */
  lead: Span;
  leadText: string;
  /**
   * Set when this roll call is taken again from the top ("we will start the vote over") after one that
   * was broken off: the words that led into the roll call it starts over, where its motion was stated.
   */
  startedOver?: { lead: Span; leadText: string };
  calls: Call[];
  /** Roster members whose names were not called. */
  notCalled: string[];
  announcement: Announcement | null;
  /** Exceptions noted in the motion or by the clerk rather than in a member's own answer. */
  exceptions: Exception[];
  /**
   * Notes in the motion whose items were read and whose members were not. Code still decides the roll
   * call when every item they name is one of its items: on those items every member is left blank
   * (and with no announced result nothing at all is stated about them), and the other items are
   * decided as if the note were not there.
   */
  partialNotes?: PartialNote[];
  /**
   * Words that state someone's vote on particular items in a form code could not read at all: a note
   * in the motion with no item ("with two abstentions"), or a statement inside the roll call whose
   * speaker is not clear. When there are any, code does not turn this roll call into decisions.
   */
  unreadNotes?: Span[];
  /** Plain-words notes on anything that did not parse cleanly. */
  problems: string[];
};

/** "passage": the item itself. "amendment": a change to it. "procedural": anything else (open a hearing, reorder the agenda). */
export type MotionKind = "passage" | "amendment" | "procedural";

/**
 * What a motion does to an item when it puts the item off to another day and does not decide it. A
 * vote on such a motion is a vote on the item, and a clerk records it as one ("Continued"). When the
 * motion carries, the item is continued, scheduled, rescheduled, postponed or referred. It has not
 * passed.
 */
export type PutOff = "continued" | "scheduled" | "rescheduled" | "postponed" | "referred";

/**
 * What a motion does to an item when it turns the item down: the motion is to reject or deny, and
 * the item is what it rejects, or would accept what it rejects ("to reject the slate", on a resolution
 * accepting the slate). When the motion carries, the item is rejected or denied. It has not passed,
 * and it has not failed on a vote to adopt it either: the members' ayes are ayes for turning it down.
 */
export type TurnedDown = "rejected" | "denied";

/** How an agenda line was tied to a roll call. */
export type LinkHow = "file-number" | "agenda-number" | "block-list" | "read-aloud" | "section" | "title";

/** One member's vote on one decision. `vote: null` is a blank: the reader declines to say, and `blankReason` says why. */
export type MemberVote = {
  memberId: string;
  vote: Answer | null;
  blankReason: string | null;
  /** Position of this member's call within the roll call, or null when they were not called. */
  call: number | null;
  nameAtMs: number | null;
  answerAtMs: number | null;
  answerEndMs: number | null;
  calledAs: string | null;
  heard: string | null;
  /**
   * How the vote was settled. "heard": the member's answer after their name. "count": the answer was
   * unclear and only this vote makes the announced count. "exception": the member, or the clerk for
   * them, said they vote differently on this item. "not-called": the clerk did not call them, so they
   * were away. "not-called-again": the clerk called them, no answer came, the announced count is
   * complete without them, and the clerk did not call them in any later roll call: they are absent.
   */
  settledBy: "heard" | "count" | "exception" | "not-called" | "not-called-again" | null;
  /**
   * For "not-called-again", and for an absence made by a count of both sides: the reason in the
   * reader's own plain words. The app has its own sentence for the first, with the member's name.
   */
  settledWhy?: string;
  /** For a vote that comes from an exception: where the transcript says so. */
  exceptionEvidence: Span | null;
};

/** One vote on one item, or on several items passed together. */
export type Decision = {
  rollCall: number;
  kind: "decision" | "together";
  motion: MotionKind;
  /**
   * Set when the motion puts these items off to another day: what it does to them when it carries.
   * `result` still says whether the motion carried, so a continuance that carried reads "passed"
   * there. Whatever shows the outcome must say this word instead (`outcomeWord`).
   */
  putOff?: PutOff;
  /**
   * Set when the motion turns these items down: what became of them when it carried. As with
   * `putOff`, `result` says whether the motion carried, so a rejection that carried reads "passed"
   * there, and whatever shows the outcome must say this word instead (`outcomeWord`).
   */
  turnedDown?: TurnedDown;
  /** The chair's or clerk's words for what is being voted on. */
  motionText: string;
  items: { lineId: string; fileNumber: string | null; how: LinkHow; evidence: Span }[];
  /** One entry per roster member. */
  votes: MemberVote[];
  tally: { ayes: number; noes: number; abstain: number; excused: number; absent: number; blank: number };
  announcedAyes: number | null;
  announcedNoes: number | null;
  result: "passed" | "failed" | null;
  resultWords: string | null;
  checks: {
    /** Every roster member has a vote or a stated reason for a blank. */
    everyoneAccountedFor: boolean;
    /** The tally equals what was announced. null when nothing was announced. */
    matchesAnnouncement: boolean | null;
  };
  /** The stretch of the meeting in which this item was on the floor, ending where the roll call starts. */
  floor: Span;
};

export type Reading = {
  rollCalls: RollCall[];
  decisions: Decision[];
  /** Vote roll calls that could not be tied to any agenda line. A model may propose a link; code checks it. */
  unlinked: number[];
};

/** A member holding the floor, as far as the chair's words establish it. */
export type Turn = {
  memberId: string;
  /** The member's words: from just after the chair names them to just before the chair speaks again. */
  span: Span;
  /** The chair's words that hand over the floor. */
  cue: Span;
  cueText: string;
  /** True when the member's first words acknowledge the chair ("Thank you, Madam President"). */
  acknowledged: boolean;
  /** The words of that acknowledgement, when there is one. */
  ackText?: string;
  /** True when the turn ends with the member being thanked by name ("Thank you, Councilmember Ramachandran."), which confirms whose words came before. */
  closedByChair?: boolean;
};

/** A model's suggestion for what an unlinked roll call was on. Code checks every part of it against the words. */
export type LinkProposal = {
  rollCall: number;
  motion: MotionKind;
  lineIds: string[];
  exceptions: { memberId: string; answer: Answer; refs: string[] }[];
};

/** What the evaluation scorer reads: the same file whether it came from a script or from the deployed app. */
export type DecisionsExport = {
  meetingKey: string;
  decisions: {
    atMs: number;
    kind: "decision" | "together";
    motion: MotionKind;
    /** Set when the motion puts the items off to another day. It decides which rows of the clerk's record the decision may be paired with (eval/scoring.md). */
    putOff?: PutOff;
    /** Set when the motion turns the items down. It decides which rows the decision may be paired with, as `putOff` does. */
    turnedDown?: TurnedDown;
    fileNumbers: string[];
    lineIds: string[];
    result: "passed" | "failed" | null;
    votes: { memberId: string; vote: Answer | null }[];
  }[];
};
