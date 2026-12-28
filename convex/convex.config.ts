import actionCache from "@convex-dev/action-cache/convex.config.js";
import aggregate from "@convex-dev/aggregate/convex.config.js";
import presence from "@convex-dev/presence/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import stateMachines from "@convex-dev/state-machines/convex.config.js";
import staticHosting from "@convex-dev/static-hosting/convex.config.js";
import workflow from "@convex-dev/workflow/convex.config.js";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  // Every key is optional. Without one, the app still runs and says plainly what it cannot do yet.
  env: {
    // AssemblyAI's own API: speaker labels and the members' names as key terms. Without it, words and
    // timings come from AssemblyAI's model through the Convex AI Gateway.
    ASSEMBLYAI_API_KEY: v.optional(v.string()),
    // Firecrawl: reads the document a clerk attaches to an agenda item. It needs this key: Firecrawl answers
    // 429 to a call without one from Convex's addresses. Without it flyers are written from the agenda alone.
    FIRECRAWL_API_KEY: v.optional(v.string()),
    // Sentry: one trace per meeting, and every "this tab is wrong" as feedback.
    SENTRY_DSN: v.optional(v.string()),
  },
});

// The life of a flyer: drafted, checked, posted, flagged, withdrawn. The checks are its guards.
app.use(stateMachines);
// One durable run per meeting: listen, read, write, check, cut the clips, post.
app.use(workflow);
// Tabs torn, per tab, per flyer and per pole, without reading rows.
app.use(aggregate, { name: "tornTabs" });
// Who is standing at a pole right now.
app.use(presence);
// Tearing, flagging and asking for a town are open to everyone, so each is limited.
app.use(rateLimiter);
// The site itself, served from this deployment.
app.use(staticHosting);
// What Firecrawl read of an item's attachment, kept so that a meeting read again does not ask for it twice.
app.use(actionCache);

export default app;
