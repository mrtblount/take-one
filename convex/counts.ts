// Tearing a tab, and counting the tears.
//
// Tearing is open to anyone with no sign-in. Each tear is one row; the count is never made by reading
// rows. The aggregate component keeps the tears sorted by flyer and then tab inside each meeting, so
// one structure answers "how many tore this tab", "this flyer" and "this meeting" in a few reads each.
import { TableAggregate } from "@convex-dev/aggregate";
import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { DataModel, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { tornCounts } from "./views";

export const torn = new TableAggregate<{
  Namespace: Id<"meetings">;
  Key: [Id<"flyers">, Id<"tabs">];
  DataModel: DataModel;
  TableName: "tears";
}>(components.tornTabs, {
  namespace: (tear) => tear.meetingId,
  sortKey: (tear) => [tear.flyerId, tear.tabId],
});

/** How many calls a minute one address may make through /mcp (mcp.ts). The guide there says this number too. */
export const MCP_CALLS_A_MINUTE = 120;

// Everything a visitor can write has a limit per visitor: tearing, flagging, asking for a town.
export const limits = new RateLimiter(components.rateLimiter, {
  tear: { kind: "token bucket", rate: 40, period: MINUTE, capacity: 20 },
  flag: { kind: "token bucket", rate: 6, period: HOUR, capacity: 3 },
  ask: { kind: "token bucket", rate: 4, period: HOUR, capacity: 2 },
  // What an agent reads through /mcp, per address it calls from: two a second, sixty at once. One address
  // can be many people, since every Claude or ChatGPT user's calls arrive from that company's servers.
  mcp: { kind: "token bucket", rate: MCP_CALLS_A_MINUTE, period: MINUTE, capacity: 60 },
});

/** A visitor's browser makes up its own id. It is only ever used to count them once. */
export const visitor = v.string();
export const isVisitor = (id: string) => /^[A-Za-z0-9_-]{8,64}$/.test(id);

/** Tear a tab. A visitor is counted once per tab, and a blank tab cannot be torn. */
export const tear = mutation({
  // The id arrives from a link or a visitor's pocket, so it is checked rather than trusted.
  args: { tabId: v.string(), visitor },
  returns: v.boolean(),
  handler: async (ctx, { tabId: given, visitor }) => {
    const tabId = ctx.db.normalizeId("tabs", given);
    if (!tabId || !isVisitor(visitor)) return false;
    const tab = await ctx.db.get("tabs", tabId);
    if (!tab || tab.vote === null) return false;
    const before = await ctx.db
      .query("tears")
      .withIndex("by_visitor_tab", (q) => q.eq("visitor", visitor).eq("tabId", tabId))
      .unique();
    if (before) return false;
    // Over the limit, the tab still tears on their screen. It is just not counted.
    const { ok } = await limits.limit(ctx, "tear", { key: visitor });
    if (!ok) return false;
    const tearId = await ctx.db.insert("tears", { tabId, flyerId: tab.flyerId, meetingId: tab.meetingId, visitor });
    const row = await ctx.db.get("tears", tearId);
    if (row) await torn.insert(ctx, row);
    return true;
  },
});

/** Live counts of tabs torn from one meeting: in all, per flyer and per tab. */
export const onPole = query({
  args: { key: v.string() },
  returns: tornCounts,
  handler: async (ctx, { key }) => {
    const meeting = await ctx.db
      .query("meetings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!meeting) return { total: 0, flyers: {}, tabs: {} };
    const namespace = meeting._id;
    const tabs = await ctx.db
      .query("tabs")
      .withIndex("by_meeting", (q) => q.eq("meetingId", namespace))
      .take(600);
    const flyerIds = [...new Set(tabs.map((tab) => tab.flyerId))];
    const [total, perFlyer, perTab] = await Promise.all([
      torn.count(ctx, { namespace }),
      torn.countBatch(
        ctx,
        flyerIds.map((flyerId) => ({ namespace, bounds: { prefix: [flyerId] as [Id<"flyers">] } })),
      ),
      torn.countBatch(
        ctx,
        tabs.map((tab) => ({ namespace, bounds: { prefix: [tab.flyerId, tab._id] as [Id<"flyers">, Id<"tabs">] } })),
      ),
    ]);
    const some = <T extends string>(ids: T[], numbers: number[]) =>
      Object.fromEntries(ids.map((id, i) => [id, numbers[i]] as const).filter(([, n]) => n > 0));
    return {
      total,
      flyers: some(flyerIds, perFlyer),
      tabs: some(
        tabs.map((tab) => tab._id),
        perTab,
      ),
    };
  },
});
