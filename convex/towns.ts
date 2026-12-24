// "Ask for your town." A visitor names a town; the asks are counted in public.
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { limits, visitor } from "./tabs";

const keyOf = (town: string) =>
  town
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Ask for a town. One ask per visitor per town. */
export const ask = mutation({
  args: { town: v.string(), note: v.optional(v.string()), visitor },
  returns: v.object({ ok: v.boolean(), why: v.union(v.string(), v.null()) }),
  handler: async (ctx, { town, note, visitor }) => {
    const name = town.trim().replace(/\s+/g, " ").slice(0, 80);
    const key = keyOf(name);
    if (key.length < 2 || !/^[A-Za-z0-9_-]{8,64}$/.test(visitor)) return { ok: false, why: "Tell us the town's name." };
    const { ok } = await limits.limit(ctx, "ask", { key: visitor });
    if (!ok) return { ok: false, why: "That is a lot of towns in an hour. Try again later." };
    const before = await ctx.db
      .query("asks")
      .withIndex("by_visitor_town", (q) => q.eq("visitor", visitor).eq("townKey", key))
      .unique();
    if (before) return { ok: true, why: null };
    await ctx.db.insert("asks", { townKey: key, visitor, note: note?.trim().slice(0, 500) || undefined });
    const existing = await ctx.db
      .query("towns")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (existing) {
      await ctx.db.patch("towns", existing._id, { asks: existing.asks + 1 });
    } else {
      await ctx.db.insert("towns", { key, name, asks: 1 });
      // The number of towns is a plain total, bumped in the same transaction as the town it counts.
      const total = await ctx.db
        .query("totals")
        .withIndex("by_name", (q) => q.eq("name", "towns"))
        .unique();
      if (total) await ctx.db.patch("totals", total._id, { n: total.n + 1 });
      else await ctx.db.insert("totals", { name: "towns", n: 1 });
    }
    return { ok: true, why: null };
  },
});

/** How many towns have been asked for, and the ones asked for most. */
export const asked = query({
  args: {},
  returns: v.object({ towns: v.number(), most: v.array(v.object({ name: v.string(), asks: v.number() })) }),
  handler: async (ctx) => {
    const total = await ctx.db
      .query("totals")
      .withIndex("by_name", (q) => q.eq("name", "towns"))
      .unique();
    const most = await ctx.db.query("towns").withIndex("by_asks").order("desc").take(8);
    return { towns: total?.n ?? 0, most: most.map(({ name, asks }) => ({ name, asks })) };
  },
});
