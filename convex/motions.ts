// Spike endpoints for the motion machine. Internal for now: driven with `npx convex run`.
import { drawStateDiagram, explainTransitions } from "@convex-dev/state-machines";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./functions";
import { machines } from "./machines";
import { motion } from "./motion";

/** A member moves a motion. Returns the new row's id. */
export const move = internalMutation({
  args: { text: v.string(), mover: v.string() },
  handler: async (ctx, { text, mover }) => {
    return await motion.create(ctx, { text, mover }, { type: "MOVE" });
  },
});

/** Sends one event and reports whether the rules accepted it, with the reason when they did not. */
export const send = internalMutation({
  args: {
    motionId: v.id("motions"),
    event: v.union(motion.events.member, motion.events.chair),
  },
  handler: async (ctx, { motionId, event }) => {
    return await motion.trySend(ctx, motionId, event);
  },
});

/** What this motion can do next, and why not, with any pending timer. */
export const nextSteps = internalQuery({
  args: { motionId: v.id("motions") },
  handler: async (ctx, { motionId }) => {
    const row = await ctx.db.get("motions", motionId);
    return { row, inspect: await motion.inspect(ctx, motionId) };
  },
});

/** The rulebook as drawn from the rules themselves. */
export const rulebook = internalQuery({
  args: {},
  handler: async () => {
    const manifest = machines.manifests.find((m) => m.name === "motion");
    if (!manifest) return null;
    return { diagram: drawStateDiagram(manifest), inWords: explainTransitions(manifest) };
  },
});
