// The states a motion can be in. One member per state, each holding only that state's data,
// so a combination that makes no sense cannot be stored.
import { v } from "convex/values";

export const motionState = v.union(
  // Moved, and waiting for another member to second it. `secondBy` is the deadline for a second.
  v.object({ kind: v.literal("moved"), secondBy: v.number() }),
  // Seconded, and waiting for the chair to state the question.
  v.object({ kind: v.literal("seconded"), seconder: v.string() }),
  // Stated by the chair: it now belongs to the assembly and is open to debate.
  v.object({ kind: v.literal("open"), seconder: v.string() }),
  // The chair has put the question and members are voting.
  v.object({ kind: v.literal("voting"), seconder: v.string() }),
  v.object({ kind: v.literal("adopted"), ayes: v.number(), noes: v.number() }),
  v.object({ kind: v.literal("lost"), ayes: v.number(), noes: v.number() }),
  // Nobody seconded it in time, so it was never considered.
  v.object({ kind: v.literal("died") }),
  v.object({ kind: v.literal("withdrawn") }),
);
