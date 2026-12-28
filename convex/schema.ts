import { vWorkflowId } from "@convex-dev/workflow";
import { defineSchema, defineTable } from "convex/server";
import { v, type Validator } from "convex/values";
import { flyerState } from "./states";
import { keptDifference, paper, timedWord, vote } from "./views";

const orNull = <T extends Validator<string | number | boolean, "required", string>>(x: T) => v.union(x, v.null());
const span = v.object({ startMs: v.number(), endMs: v.number() });
const literals = <T extends string>(...names: T[]) => v.union(...names.map((name) => v.literal(name)));

export default defineSchema({
  // A council. `legistar` names its clerk's public records API, where it has one.
  cities: defineTable({ slug: v.string(), name: v.string(), state: v.string(), body: v.string(), seats: v.number(), legistar: orNull(v.string()) })
    .index("by_slug", ["slug"]),

  // A member of the council, seated now or earlier. `from` and `until` are the first and last day
  // seated ("2026-11-30"), where the council's list gives them: no `from` means seated since before
  // the list begins, no `until` means still seated. A row with neither is a member seated all along,
  // which is what every row was before members carried their days (seated.ts, reader/roster.ts).
  members: defineTable({ cityId: v.id("cities"), slug: v.string(), name: v.string(), lastName: v.string(), from: v.optional(v.string()), until: v.optional(v.string()) })
    .index("by_city", ["cityId", "slug"]),

  // One meeting. Its flyers go up on its city's pole once they are posted. "waiting": seen on the clerk's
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
    // The durable run that is putting it up, and the Sentry trace every step of that run continues.
    workflowId: v.optional(vWorkflowId),
    trace: v.optional(v.string()),
    flyers: v.number(),
    tabs: v.number(),
    // The flyer that gives the meeting its face on the street: the most divided vote.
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
    settledBy: v.union(literals("heard", "count", "exception", "not-called", "not-called-again"), v.null()),
    // For "not-called-again": the reader's reason in its own words. Absent on every other tab, and on
    // every tab stored before there was such a value.
    settledWhy: v.optional(v.string()),
    // The roll-call moment in the recording: the clerk calls the name, the member answers.
    answer: v.union(
      v.object({ heard: v.string(), calledAs: v.string(), saidBy: literals("member", "clerk"), startMs: v.number(), atMs: v.number(), endMs: v.number() }),
      v.null(),
    ),
    // What the member said about the item, word for word, and the turn it was found in.
    remark: v.union(
      v.object({
        startMs: v.number(),
        endMs: v.number(),
        text: v.string(),
        words: v.array(timedWord),
        turn: span,
        // A second speech model's hearing of the same seconds: which model, what it wrote each time it
        // listened (twice when the first time differed), and where code found that differs from `words`
        // (quotes.ts). Every difference is kept, and each says whether it is one a tab marks. It is part
        // of the remark, so new words never keep an old hearing. Absent until a second model has heard them.
        heardAgain: v.optional(v.object({ model: v.string(), listens: v.array(v.string()), differences: v.array(keptDifference), apart: v.boolean() })),
      }),
      v.null(),
    ),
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

  // Each step of putting a meeting up, with how long it took.
  runs: defineTable({
    meetingId: v.id("meetings"),
    step: v.string(),
    status: literals("running", "done", "failed"),
    startedAt: v.number(),
    ms: v.optional(v.number()),
    detail: v.optional(v.string()),
    costUsd: v.optional(v.number()),
  }).index("by_meeting", ["meetingId", "startedAt"]),

  // Congress. Everything from here down is copied from the House's and the Senate's own published
  // files (uscongress.ts). Nothing in it was heard in a recording, and nothing was written or decided by a model.

  // A member of the House or the Senate. `who` is the id the House prints for a member; for a senator
  // no list has yet tied to that id, it is the Senate's own. `seated`: sitting today, which each chamber's
  // own list of its members decides (rollcall/seating.ts). Somebody who voted and is on no list gets a row
  // made from the vote file, with `seated` false. `termEnds` is the day a term ends, or the day they left.
  legislators: defineTable({
    who: v.string(),
    senateId: orNull(v.string()),
    chamber: literals("house", "senate"),
    name: v.string(),
    lastName: v.string(),
    party: v.string(),
    state: v.string(),
    district: orNull(v.number()),
    phone: orNull(v.string()),
    office: orNull(v.string()),
    site: orNull(v.string()),
    termEnds: orNull(v.string()),
    seated: v.boolean(),
  })
    .index("by_who", ["who"])
    .index("by_senateId", ["senateId"])
    .index("by_state_chamber", ["state", "chamber"]),

  // One roll call, as the chamber printed it. `date` is the day in Washington and `at` the moment itself.
  // `kind`, `needs` and `passed` are worked out by rule from the printed question and result (rollcall/kinds.ts).
  rollCalls: defineTable({
    // "house-2026-383", "senate-2026-340"
    key: v.string(),
    chamber: literals("house", "senate"),
    congress: v.number(),
    session: v.number(),
    year: v.number(),
    number: v.number(),
    date: v.string(),
    at: v.number(),
    question: v.string(),
    kind: literals("passage", "amendment", "nomination", "procedure", "quorum", "election", "other"),
    // What it took to carry. null for a call of the roll, which decides nothing.
    needs: v.union(literals("a majority", "two thirds", "three fifths"), v.null()),
    result: v.string(),
    // null when the result is not a yes or a no.
    passed: orNull(v.boolean()),
    // "H.R. 6504", and "119-hr-6504" when it is a bill or a resolution with a status file.
    measure: orNull(v.string()),
    billKey: orNull(v.string()),
    // The chamber's own short description, and the longer line the Senate prints under it: the bill's
    // official title, the nominee, or what an amendment would do. The House prints one line only.
    title: v.string(),
    about: orNull(v.string()),
    amendment: v.union(v.object({ number: v.string(), by: orNull(v.string()), purpose: orNull(v.string()) }), v.null()),
    yeas: v.number(),
    nays: v.number(),
    present: v.number(),
    notVoting: v.number(),
    // The Vice President's vote when the Senate tied. It is printed apart from the count.
    tieBreaker: v.union(v.object({ by: v.string(), vote: v.string() }), v.null()),
    // True when the members' votes in the file add up to the totals the same file prints.
    addsUp: v.boolean(),
    sourceUrl: v.string(),
  })
    .index("by_key", ["key"])
    .index("by_chamber_year_number", ["chamber", "year", "number"])
    .index("by_at", ["at"])
    .index("by_bill_at", ["billKey", "at"]),

  // One member's vote in one roll call: "yea", "nay", "present", "not-voting", or the printed word when
  // it is something else, such as a name when the House elects its Speaker. `at` is copied from the
  // roll call so one member's record reads in date order.
  ballots: defineTable({
    rollCallId: v.id("rollCalls"),
    who: v.string(),
    state: v.string(),
    chamber: literals("house", "senate"),
    at: v.number(),
    vote: v.string(),
  })
    .index("by_rollCall_state", ["rollCallId", "state"])
    .index("by_who_at", ["who", "at"]),

  // A bill or resolution that a roll call names, from its status file at govinfo.gov. The summary is the
  // Congressional Research Service's, as plain text.
  bills: defineTable({
    key: v.string(),
    congress: v.number(),
    type: v.string(),
    number: v.number(),
    title: v.string(),
    policyArea: orNull(v.string()),
    subjects: v.array(v.string()),
    summary: orNull(v.string()),
    summaryAsOf: orNull(v.string()),
    latestAction: v.union(v.object({ date: v.string(), text: v.string() }), v.null()),
    sourceUrl: v.string(),
    searchText: v.string(),
  })
    .index("by_key", ["key"])
    .searchIndex("words", { searchField: "searchText" }),

  // The catch-up job's own notebook, one row: when it last read the lists of members, whether a run is
  // under way (so two runs never ask one site at the same time), and what it has done so far.
  congressWatch: defineTable({
    membersReadAt: v.number(),
    busyUntil: v.number(),
    runs: v.number(),
    requests: v.number(),
    ms: v.number(),
    kept: v.number(),
    ballots: v.number(),
    bills: v.number(),
    billsMissing: v.number(),
    lastRunAt: v.number(),
    // Why the last run stopped early, or the first file it could not read, in words. null when all went well.
    stopped: orNull(v.string()),
  }),
});
