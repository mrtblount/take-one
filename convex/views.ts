// The shapes the pages read. Queries return these; the site imports the types.
// Kept in one place so the backend and the interface cannot drift apart.
import { v, type Infer } from "convex/values";

/** How a member voted, as heard in the roll call. */
export const vote = v.union(
  v.literal("aye"),
  v.literal("no"),
  v.literal("absent"),
  v.literal("abstain"),
  v.literal("excused"),
  v.literal("recused"),
);

/** The colour of copy paper a flyer is printed on. */
export const paper = v.union(
  v.literal("canary"),
  v.literal("pink"),
  v.literal("green"),
  v.literal("blue"),
  v.literal("white"),
);

/** A word and when it is spoken, in milliseconds from the start of the clip. */
export const timedWord = v.object({ w: v.string(), s: v.number(), e: v.number() });

/**
 * Where a second speech model wrote something other than the printed words of a quote (quotes.ts).
 * `at` is the first printed word it covers, counted from 0, and `words` how many. With no words, the
 * second model heard something between two printed words, just before word `at`. `heard` is what it
 * wrote there, without its fillers and stumbles, and is empty when it wrote nothing for those words.
 */
const place = { at: v.number(), words: v.number(), heard: v.string() };
/**
 * One such place, as a page is given it. `marked` is true when a word of substance differs, which is
 * when a tab marks the place. A smaller difference (a word said twice, a false start, "a" for "an")
 * is kept and not marked.
 */
export const difference = v.object({ ...place, marked: v.boolean() });
/** One such place, as a tab keeps it. One kept before marks were weighed says nothing about its mark, and a page takes it as marked. */
export const keptDifference = v.object({ ...place, marked: v.optional(v.boolean()) });

/** One member's tab on one flyer. */
export const tabView = v.object({
  id: v.string(),
  memberId: v.string(),
  memberName: v.string(),
  lastName: v.string(),
  order: v.number(),
  // null on a blank tab.
  vote: v.union(vote, v.null()),
  // "posted": every check passed. "blank": a check failed, so nothing is claimed or played and the reason is shown.
  state: v.union(v.literal("posted"), v.literal("blank")),
  blankReason: v.union(v.string(), v.null()),
  // How the vote was settled. "heard": the member's answer right after their name. "count": the answer was
  // unclear and only this vote makes the clerk's announced count. "exception": the member (or the clerk for
  // them) said they vote differently on this item. "not-called": the clerk did not call them, so they were away.
  // "not-called-again": the clerk called them, no answer came, the announced count is complete without them,
  // and the clerk did not call them in any later roll call, so they were away for this one.
  settledBy: v.union(v.literal("heard"), v.literal("count"), v.literal("exception"), v.literal("not-called"), v.literal("not-called-again"), v.null()),
  // For "not-called-again": the reader's reason in its own words. The page says it with the member's name.
  settledWhy: v.optional(v.string()),
  // The audio for this tab: the member's remark (when there is one), a short gap, then their roll-call answer.
  clipUrl: v.union(v.string(), v.null()),
  clipMs: v.number(),
  // What the member said about this item, in their own words, with timings for word-by-word captions.
  remark: v.union(
    v.object({
      startMs: v.number(),
      endMs: v.number(),
      text: v.string(),
      words: v.array(timedWord),
      // What a second speech model made of the same seconds: every place where it wrote something else,
      // each saying whether a tab marks it. No differences and not apart: it wrote the same words.
      // `apart`: more than a third of the words differ in a way that is marked, or more than four places
      // do, so no single word is pointed at. null: no second model has heard these words yet.
      heardAgain: v.union(v.object({ differences: v.array(difference), apart: v.boolean() }), v.null()),
    }),
    v.null(),
  ),
  // The roll-call moment: what was said, how the clerk called them, who said it, and where it falls in the clip.
  // null when there is no such moment (a member who was not called).
  answer: v.union(
    v.object({
      heard: v.string(),
      calledAs: v.string(),
      saidBy: v.union(v.literal("member"), v.literal("clerk")),
      atMs: v.number(),
      clipOffsetMs: v.number(),
    }),
    v.null(),
  ),
  // The same moment in the official recording, or the start of the item when there is no moment.
  listenUrl: v.string(),
  // What the clerk's own record says for this member, where a clerk publishes one.
  clerkVote: v.union(vote, v.null()),
  // Set when the speech models heard this answer two ways: "One speech model wrote “Aye” for this answer. Another wrote “Nay”."
  note: v.union(v.string(), v.null()),
  checks: v.object({
    quoteFound: v.union(v.boolean(), v.null()),
    inOwnTurn: v.union(v.boolean(), v.null()),
    nameOnRoster: v.boolean(),
    // null when the clerk publishes no record to compare with.
    matchesClerk: v.union(v.boolean(), v.null()),
  }),
  // How many visitors have torn this tab.
  torn: v.number(),
});

/** One decision, as a flyer. */
export const flyerView = v.object({
  id: v.string(),
  order: v.number(),
  // "together": several items passed on one roll call (a consent agenda) share a flyer.
  kind: v.union(v.literal("decision"), v.literal("together")),
  fileNumber: v.union(v.string(), v.null()),
  headline: v.string(),
  gist: v.string(),
  stage: v.union(v.string(), v.null()),
  outcome: v.object({
    word: v.string(),
    passed: v.boolean(),
    ayes: v.number(),
    noes: v.number(),
    absent: v.number(),
    abstain: v.number(),
  }),
  paper,
  voteAtMs: v.number(),
  state: v.union(v.literal("posted"), v.literal("flagged")),
  checks: v.object({
    tallyAddsUp: v.boolean(),
    announcedAyes: v.union(v.number(), v.null()),
    everyoneAccountedFor: v.boolean(),
    matchesClerk: v.union(v.boolean(), v.null()),
  }),
  officialTitle: v.string(),
  sourceUrl: v.string(),
  // For a "together" flyer: the items that were passed on the one roll call.
  together: v.optional(v.array(v.object({ fileNumber: v.union(v.string(), v.null()), title: v.string() }))),
  tabs: v.array(tabView),
  tornTotal: v.number(),
});

/** Where a meeting is on its way to being up. */
export const stage = v.union(v.literal("listening"), v.literal("reading"), v.literal("writing"), v.literal("cutting"), v.literal("posted"));

/** One meeting, as it hangs on its city's pole. */
export const poleView = v.object({
  city: v.object({ slug: v.string(), name: v.string(), state: v.string(), body: v.string(), seats: v.number() }),
  meeting: v.object({
    key: v.string(),
    date: v.string(),
    title: v.string(),
    durationMs: v.number(),
    sourceUrl: v.string(),
    playerUrl: v.string(),
  }),
  members: v.array(v.object({ id: v.string(), name: v.string(), lastName: v.string() })),
  flyers: v.array(flyerView),
  // Decisions that failed a check and are not on the pole, with the reasons.
  held: v.array(v.object({ id: v.string(), fileNumber: v.union(v.string(), v.null()), title: v.string(), reasons: v.array(v.string()) })),
  // The tab to point a newcomer at: a dissenting member's own words on the most divided vote.
  takeFirst: v.union(v.string(), v.null()),
  // Where the meeting is on its way to being up. Flyers appear one by one while it is "cutting".
  stage,
  // How the run that put this meeting up went, step by step: "listening", "reading", "writing", "cutting".
  // `ms` is null for the step that is running now.
  made: v.array(v.object({ step: v.string(), ms: v.union(v.number(), v.null()), detail: v.union(v.string(), v.null()) })),
  note: v.optional(v.string()),
});

/** Live counts of tabs torn, kept apart from the pole so a tear does not resend the whole pole. */
export const tornCounts = v.object({
  total: v.number(),
  flyers: v.record(v.string(), v.number()),
  tabs: v.record(v.string(), v.number()),
});

/** A meeting as it appears on the street: enough to choose one. A city has one pole, and the pages hang its meetings on it, newest on top. */
export const poleSummary = v.object({
  key: v.string(),
  city: v.object({ slug: v.string(), name: v.string(), state: v.string() }),
  date: v.string(),
  title: v.string(),
  durationMs: v.number(),
  // "posted" for a meeting that is up; an earlier stage for one that is being put up right now.
  stage,
  flyers: v.number(),
  tabs: v.number(),
  torn: v.number(),
  // The flyer shown first, to give the meeting a face.
  lead: v.union(v.object({ headline: v.string(), outcomeWord: v.string(), ayes: v.number(), noes: v.number() }), v.null()),
});

/** One tab on its own page: the tab plus where it came from. */
export const tabPage = v.object({
  tab: tabView,
  flyer: v.object({
    id: v.string(),
    fileNumber: v.union(v.string(), v.null()),
    headline: v.string(),
    gist: v.string(),
    paper,
    outcome: flyerView.fields.outcome,
  }),
  city: poleView.fields.city,
  meeting: poleView.fields.meeting,
});

/** The life of a flyer, as the rules that run it describe it, with how many flyers are in each state now. */
export const rulebook = v.object({
  description: v.string(),
  states: v.array(v.object({ kind: v.string(), description: v.string(), count: v.number() })),
  transitions: v.array(
    v.object({
      from: v.string(),
      to: v.union(v.string(), v.null()),
      event: v.string(),
      by: v.union(v.literal("server"), v.literal("reader"), v.literal("timer")),
      description: v.string(),
      // The sentence a refused move comes back with, when this move has a condition.
      whyNot: v.union(v.string(), v.null()),
    }),
  ),
});

/** A flyer found by searching the words on every pole. */
export const foundFlyer = v.object({
  id: v.string(),
  key: v.string(),
  city: v.string(),
  date: v.string(),
  headline: v.string(),
  outcomeWord: v.string(),
  ayes: v.number(),
  noes: v.number(),
});

/** A meeting the app has seen on a clerk's calendar and nobody has brought the recording for yet. */
export const waitingMeeting = v.object({ city: v.string(), date: v.string(), title: v.string(), playerUrl: v.string() });

/** How well the reader did against the clerks' own records, with the counts behind every figure. */
export const score = v.object({
  note: v.string(),
  rows: v.array(
    v.object({
      city: v.string(),
      meetings: v.number(),
      decisions: v.number(),
      found: v.number(),
      votes: v.number(),
      right: v.number(),
      wrong: v.number(),
      blank: v.number(),
      // Votes in decisions the reader did not find at all.
      missed: v.number(),
    }),
  ),
});

export type Vote = Infer<typeof vote>;
export type Stage = Infer<typeof stage>;
export type Rulebook = Infer<typeof rulebook>;
export type WaitingMeeting = Infer<typeof waitingMeeting>;
export type FoundFlyer = Infer<typeof foundFlyer>;
export type Score = Infer<typeof score>;
export type Paper = Infer<typeof paper>;
export type TimedWord = Infer<typeof timedWord>;
export type Difference = Infer<typeof difference>;
export type TabView = Infer<typeof tabView>;
export type FlyerView = Infer<typeof flyerView>;
export type PoleView = Infer<typeof poleView>;
export type PoleSummary = Infer<typeof poleSummary>;
export type TabPage = Infer<typeof tabPage>;
export type TornCounts = Infer<typeof tornCounts>;
