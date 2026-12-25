import { vWorkflowId } from "@convex-dev/workflow";
import { defineSchema, defineTable } from "convex/server";
import { v, type Validator } from "convex/values";
import { flyerState } from "./states";
import { paper, timedWord, vote } from "./views";

const orNull = <T extends Validator<string | number | boolean, "required", string>>(x: T) => v.union(x, v.null());
const span = v.object({ startMs: v.number(), endMs: v.number() });
const literals = <T extends string>(...names: T[]) => v.union(...names.map((name) => v.literal(name)));

export default defineSchema({
  // A council. `legistar` names its clerk's public records API, where it has one.
  cities: defineTable({ slug: v.string(), name: v.string(), state: v.string(), body: v.string(), seats: v.number(), legistar: orNull(v.string()) })
    .index("by_slug", ["slug"]),

  // A seated member.
  members: defineTable({ cityId: v.id("cities"), slug: v.string(), name: v.string(), lastName: v.string() })
    .index("by_city", ["cityId", "slug"]),

  // One meeting. It becomes a pole once its flyers are posted. "waiting": seen on the clerk's
  // calendar, and nobody has brought the recording yet.
  meetings: defineTable({
    cityId: v.id("cities"),
    key: v.string(),
    date: v.string(),
    title: v.string(),
    sourceUrl: v.string(),
    playerUrl: v.string(),
    durationMs: v.number(),
    status: literals("waiting", "listening", "reading", "writing", "cutting", "posted", "failed"),
    // The durable run that is turning it into a pole, and the Sentry trace every step of that run continues.
    workflowId: v.optional(vWorkflowId),
    trace: v.optional(v.string()),
    flyers: v.number(),
    tabs: v.number(),
    // The flyer that gives the pole its face on the street: the most divided vote.
    lead: v.optional(v.object({ headline: v.string(), outcomeWord: v.string(), ayes: v.number(), noes: v.number() })),
  })
    .index("by_key", ["key"])
    .index("by_status_date", ["status", "date"]),

  // One decision: a vote on one item, or on several passed together. Its life is a state machine
  // (flyers.ts): `state` can only be changed by the rules, and the checks are the rules' guards.
  flyers: defineTable({
    meetingId: v.id("meetings"),
    order: v.number(),
    kind: literals("decision", "together"),
    motion: literals("passage", "amendment", "procedural"),
    motionText: v.string(),
    items: v.array(v.object({ lineId: v.string(), fileNumber: orNull(v.string()), title: v.string() })),
    headline: v.string(),
    gist: v.string(),
    stage: orNull(v.string()),
    // What the item's own page says, read by Firecrawl. A source for the "invents nothing" check.
    background: v.optional(v.string()),
    outcome: v.object({ word: v.string(), passed: v.boolean(), ayes: v.number(), noes: v.number(), absent: v.number(), abstain: v.number() }),
    announcedAyes: orNull(v.number()),
    paper,
    // Which roll call and which decision of the stored reading this flyer came from.
    rollCall: v.number(),
    decision: v.number(),
    voteAtMs: v.number(),
    // The stretch in which the item was debated, and who held the floor in it, worked out by code from the chair's words.
    floor: span,
    turns: v.array(v.object({ member: v.string(), startMs: v.number(), endMs: v.number() })),
    state: flyerState,
    searchText: v.string(),
  })
    .index("by_meeting", ["meetingId", "order"])
    // One index per timer, so the timers' loop finds the flyers that are due without a scan.
    .index("by_state_checkBy", ["state.kind", "state.checkBy"])
    .index("by_state_reviewBy", ["state.kind", "state.reviewBy"])
    .searchIndex("words", { searchField: "searchText", filterFields: ["meetingId"] }),

  // One member's vote on one flyer. `vote: null` is a blank tab: a check failed, so nothing is claimed.
  tabs: defineTable({
    flyerId: v.id("flyers"),
    meetingId: v.id("meetings"),
    memberId: v.id("members"),
    order: v.number(),
    vote: v.union(vote, v.null()),
    blankReason: orNull(v.string()),
    settledBy: v.union(literals("heard", "count", "exception", "not-called"), v.null()),
    // The roll-call moment in the recording: the clerk calls the name, the member answers.
    answer: v.union(
      v.object({ heard: v.string(), calledAs: v.string(), saidBy: literals("member", "clerk"), startMs: v.number(), atMs: v.number(), endMs: v.number() }),
      v.null(),
    ),
    // What the member said about the item, word for word, and the turn it was found in.
    remark: v.union(v.object({ startMs: v.number(), endMs: v.number(), text: v.string(), words: v.array(timedWord), turn: span }), v.null()),
    clip: v.union(v.object({ storageId: v.id("_storage"), ms: v.number(), answerOffsetMs: v.number(), remarkOffsetMs: orNull(v.number()) }), v.null()),
    // What the clerk's own record says, in cities that publish one. null: not compared.
    clerkVote: v.union(vote, v.null()),
    // Set when the speech models heard this answer two ways: what each heard, in words.
    note: v.optional(v.string()),
  })
    .index("by_flyer", ["flyerId", "order"])
    .index("by_meeting", ["meetingId"]),

  // One visitor tearing one tab. Counted by the aggregate component (counts.ts), never by reading rows.
  tears: defineTable({ tabId: v.id("tabs"), flyerId: v.id("flyers"), meetingId: v.id("meetings"), visitor: v.string() })
    .index("by_visitor_tab", ["visitor", "tabId"])
    .index("by_meeting", ["meetingId"]),

  // A reader saying a flyer or a tab is wrong. Filed with Sentry as feedback (corrections.ts).
  corrections: defineTable({
    flyerId: v.id("flyers"),
    tabId: v.optional(v.id("tabs")),
    visitor: v.string(),
    about: literals("vote", "voice", "words", "headline", "other"),
    note: v.string(),
    status: literals("open", "upheld", "dismissed"),
    sentryId: v.optional(v.string()),
  })
    .index("by_flyer", ["flyerId"])
    .index("by_status", ["status"]),

  // A town somebody asked for, with how many have asked; and one row per visitor per town.
  towns: defineTable({ key: v.string(), name: v.string(), asks: v.number() })
    .index("by_key", ["key"])
    .index("by_asks", ["asks"]),
  asks: defineTable({ townKey: v.string(), visitor: v.string(), note: v.optional(v.string()) })
    .index("by_visitor_town", ["visitor", "townKey"]),

  // Simple totals, changed in the same transaction as the thing they count (totals.ts).
  totals: defineTable({ name: v.string(), n: v.number() }).index("by_name", ["name"]),

  // The public agenda of a meeting: what was known before it started.
  agendaLines: defineTable({
    meetingId: v.id("meetings"),
    lineId: v.string(),
    order: v.number(),
    agendaNumber: orNull(v.string()),
    fileNumber: orNull(v.string()),
    title: v.string(),
    matterType: orNull(v.string()),
  }).index("by_meeting", ["meetingId", "order"]),

  // The clerk's record of a vote, in cities that publish one. The recording is read without it: it is the answer key.
  clerkRows: defineTable({
    meetingId: v.id("meetings"),
    rowId: v.string(),
    fileNumber: orNull(v.string()),
    sequence: v.number(),
    action: v.string(),
    passed: orNull(v.boolean()),
    votes: v.array(v.object({ member: v.string(), vote })),
  }).index("by_meeting", ["meetingId", "sequence"]),

  // Ten minutes of audio waiting to be heard, uploaded by whoever brought the recording.
  audioChunks: defineTable({
    meetingKey: v.string(),
    index: v.number(),
    offsetMs: v.number(),
    storageId: v.id("_storage"),
    format: v.string(),
    // True once it has been transcribed. Uploading the piece again makes it false, and it is heard again.
    heard: v.boolean(),
    // True when every frame of the MP3 stands alone, so clips can be cut from it by copying frames (mp3.ts).
    standsAlone: v.boolean(),
  }).index("by_meeting", ["meetingKey", "index"]),

  // Ten minutes of a recording as heard: every word with the millisecond it starts and ends, and its speaker label when there is one.
  transcriptChunks: defineTable({
    meetingKey: v.string(),
    index: v.number(),
    offsetMs: v.number(),
    text: v.string(),
    words: v.array(v.object({ w: v.string(), s: v.number(), e: v.number(), sp: v.optional(v.string()) })),
    model: v.string(),
    costUsd: v.optional(v.number()),
  }).index("by_meeting", ["meetingKey", "index"]),

  // The reader's full output for a meeting, kept for the record and for the evaluation.
  readings: defineTable({ meetingId: v.id("meetings"), json: v.string(), words: v.number(), ms: v.number() })
    .index("by_meeting", ["meetingId"]),

  // How the reader did against the clerks' own records, as published on the "how it works" page.
  scorecards: defineTable({
    name: v.string(),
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
  }).index("by_name", ["name"]),

  // Each step of turning a meeting into a pole, with how long it took.
  runs: defineTable({
    meetingId: v.id("meetings"),
    step: v.string(),
    status: literals("running", "done", "failed"),
    startedAt: v.number(),
    ms: v.optional(v.number()),
    detail: v.optional(v.string()),
    costUsd: v.optional(v.number()),
  }).index("by_meeting", ["meetingId", "startedAt"]),
});
