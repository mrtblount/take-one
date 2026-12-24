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
});
