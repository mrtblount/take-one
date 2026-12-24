import type { TabPage } from "../../convex/views";
import { useAnnounced } from "../data/hooks";
import { onRecord, settledByCount } from "../flyer/votes";

type Vote = NonNullable<TabPage["tab"]["vote"]>;

/** How a vote was settled when the answer was not clear. Most votes were simply heard, and need nothing said. */
export function Settled({ page }: { page: TabPage }) {
  const { note, vote, settledBy } = page.tab;
  if (settledBy === "count" && vote) return <ByCount page={page} vote={vote} />;
  return note && <p className="settled">{note}</p>;
}

function ByCount({ page, vote }: { page: TabPage; vote: Vote }) {
  const announced = useAnnounced(page.meeting.key, page.flyer.id);
  return (
    <p className="settled">
      {page.tab.note ?? "That answer was not clear."}{" "}
      {settledByCount(vote, announced)}
    </p>
  );
}

/** Said wherever the vote is, when the clerk's own record has a different one. Neither is picked. */
export function RecordsDiffer({ tab }: Pick<TabPage, "tab">) {
  const { vote, clerkVote, checks } = tab;
  if (checks.matchesClerk !== false || !vote || !clerkVote) return null;
  return (
    <p className="settled">
      The recording says {onRecord(vote)}. The clerk&rsquo;s written record says{" "}
      {onRecord(clerkVote)}. Take One shows both.
    </p>
  );
}
