import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { motionState } from "./states";

export default defineSchema({
  // Left over from the starter; removed once the real tables land.
  numbers: defineTable({
    value: v.number(),
  }),

  motions: defineTable({
    text: v.string(),
    mover: v.string(),
    state: motionState,
  })
    // One index per timer, so the timers' loop finds the motions due without a scan.
    .index("by_state_secondBy", ["state.kind", "state.secondBy"]),

  // A stretch of a meeting's recording as heard: every word with the millisecond it starts and ends,
  // measured from the start of the recording. Ten minutes per row keeps each document small.
  transcriptChunks: defineTable({
    meetingKey: v.string(),
    index: v.number(),
    offsetMs: v.number(),
    text: v.string(),
    words: v.array(v.object({ w: v.string(), s: v.number(), e: v.number() })),
    model: v.string(),
    costUsd: v.optional(v.number()),
  }).index("by_meeting", ["meetingKey", "index"]),
});
