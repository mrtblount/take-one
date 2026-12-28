// The members of a council on the day of a meeting, for every place in the app that lists a council's
// members for a meeting or counts its seats.
//
// The `members` table holds everyone who sat on a council, each with the first and last day seated
// where they are known (`from`, `until`). A row with neither is a member seated all along, which is
// what every row was before members carried their days. Who is seated on a day is decided in one
// place, reader/roster.ts, the same function the scripts and the scorer use.
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { rosterOn } from "./reader";

type Db = GenericDatabaseReader<DataModel>;

/** Everyone the council's list holds, seated now or earlier. For finding a person by name across meetings. */
export async function everyMember(db: Db, cityId: Id<"cities">): Promise<Doc<"members">[]> {
  return await db
    .query("members")
    .withIndex("by_city", (q) => q.eq("cityId", cityId))
    .take(120);
}

/** The members seated on the day of the meeting: who the reader is handed, who gets a tab, how many seats there are to count. */
export async function seatedAt(db: Db, meeting: Pick<Doc<"meetings">, "cityId" | "date">): Promise<Doc<"members">[]> {
  return rosterOn({ members: await everyMember(db, meeting.cityId) }, meeting.date);
}
