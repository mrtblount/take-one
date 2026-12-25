// Simple totals: one row per name, changed in the same transaction as the thing it counts, so a page
// never has to read rows to count them.
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Id } from "./_generated/dataModel";

// Just the three calls this file makes, so both an ordinary mutation's database and the one a state
// machine hands its hooks (which cannot write a flyer's state) fit.
type Writer = {
  query: GenericDatabaseReader<DataModel>["query"];
  insert: (table: "totals", value: { name: string; n: number }) => Promise<unknown>;
  patch: (table: "totals", id: Id<"totals">, value: { n: number }) => Promise<unknown>;
};

/** Adds `by` (which may be negative) to a total, creating it at zero first if it does not exist. */
export async function bump(db: Writer, name: string, by: number): Promise<void> {
  const total = await db
    .query("totals")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
  if (total) await db.patch("totals", total._id, { n: Math.max(0, total.n + by) });
  else await db.insert("totals", { name, n: Math.max(0, by) });
}

/** Reads a total. Zero when nothing has been counted yet. */
export async function totalOf(db: GenericDatabaseReader<DataModel>, name: string): Promise<number> {
  const total = await db
    .query("totals")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
  return total?.n ?? 0;
}
