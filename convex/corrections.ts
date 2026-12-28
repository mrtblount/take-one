"use node";
// "This tab is wrong."
//
// A reader's note is stored by a mutation (tabs.ts), which marks the flyer through its state machine,
// runs its checks again, and schedules this action. The action files the note with Sentry as user
// feedback, tagged with the meeting and the flyer, so it lands beside the trace of the run that made
// the tab. Queries and mutations cannot reach Sentry; Node actions can.
import * as Sentry from "@sentry/node";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { reporting } from "./sentry";

export const file = internalAction({
  args: { correctionId: v.id("corrections") },
  handler: async (ctx, { correctionId }): Promise<string | null> => {
    const found = await ctx.runQuery(internal.tabs.correction, { correctionId });
    // With no SENTRY_DSN the note is still stored and still marks the flyer. It is just not filed.
    if (!found || !reporting()) return null;
    const { note, headline, meetingKey } = found;
    const sentryId = Sentry.captureFeedback({
      message: `A reader says the ${note.about} is wrong on “${headline}”. ${note.note}`.trim(),
      source: "take-one",
      tags: { meeting: meetingKey, flyer: note.flyerId, tab: note.tabId ?? "whole flyer", about: note.about },
    });
    await Sentry.flush(2000);
    await ctx.runMutation(internal.tabs.noteFiled, { correctionId, sentryId });
    return sentryId;
  },
});

/** The nightly look at the clerks' calendars reports in, so a night it does not run is noticed. */
export const checkIn = internalAction({
  args: { status: v.union(v.literal("ok"), v.literal("error")), found: v.number() },
  handler: async (_ctx, { status }) => {
    if (!reporting()) return null;
    Sentry.captureCheckIn(
      { monitorSlug: "nightly-look", status },
      { schedule: { type: "crontab", value: "17 11 * * *" }, checkinMargin: 30, maxRuntime: 10 },
    );
    await Sentry.flush(2000);
    return null;
  },
});
