"use node";
// One trace per meeting. Every Node action that works on a meeting continues the same trace, so the
// whole run (each transcription, each model call, each reader's flag) reads as one story in Sentry.
// With no SENTRY_DSN set, nothing is sent and the work runs exactly the same.
import * as Sentry from "@sentry/node";
import { env } from "./_generated/server";

/**
 * Whether reports are sent. Asked each time, and Sentry is started the first time the answer is yes.
 *
 * The key used to be read once, when this file was loaded. A Node action stays loaded between calls, so a
 * key that was set later was never seen: on 2026-12-28, the first night a key existed, the nightly check-in
 * ran, returned, and nothing reached Sentry.
 */
export function reporting(): boolean {
  const dsn = env.SENTRY_DSN;
  if (!dsn) return false;
  if (!Sentry.isInitialized()) Sentry.init({ dsn, tracesSampleRate: 1 });
  return true;
}

/** Runs `work` as a span of the meeting's trace, reports what it throws, and sends before returning. */
export async function traced<T>(
  name: string,
  about: { trace?: string; meetingKey?: string },
  work: () => Promise<T>,
): Promise<T> {
  if (!reporting()) return await work();
  const run = () =>
    Sentry.withIsolationScope(async () => {
      if (about.meetingKey) {
        Sentry.setTag("meeting", about.meetingKey);
        Sentry.setConversationId(about.meetingKey);
      }
      try {
        return await Sentry.startSpan({ op: "function.convex", name }, work);
      } catch (error) {
        Sentry.captureException(error);
        throw error;
      } finally {
        // A Node action can be frozen the moment it returns, so nothing may be left unsent.
        await Sentry.flush(2000);
      }
    });
  return about.trace ? await Sentry.continueTrace({ sentryTrace: about.trace, baggage: undefined }, run) : await Sentry.startNewTrace(run);
}

export { Sentry };
