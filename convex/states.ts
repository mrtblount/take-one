// The states a flyer can be in. One member per state, each holding only that state's data, so a
// combination that makes no sense (posted with a failed check, say) cannot be stored.
import { v } from "convex/values";

export const flyerState = v.union(
  // Read out of the recording. Waiting for its words and its checks. `checkBy` is the deadline for them.
  v.object({ kind: v.literal("drafted"), checkBy: v.number() }),
  // A check failed. It is not on the pole, and the reasons are kept.
  v.object({ kind: v.literal("held"), reasons: v.array(v.string()) }),
  // Every check passed. Waiting for its audio to be cut from the recording.
  v.object({ kind: v.literal("checked") }),
  v.object({ kind: v.literal("posted"), postedAt: v.number() }),
  // A reader says something on it is wrong. It stays up, marked, until `reviewBy`.
  v.object({ kind: v.literal("flagged"), since: v.number(), reviewBy: v.number() }),
  v.object({ kind: v.literal("withdrawn"), reason: v.string() }),
);
