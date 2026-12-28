import type { TabPage } from "../../convex/views";
import { useAnnounced } from "../data/hooks";
import { onRecord, settledWords } from "../flyer/votes";

/** How a vote was settled when no answer settled it. Most votes were simply heard, and need nothing said. */
export function Settled({ page }: { page: TabPage }) {
  const { vote, settledBy } = page.tab;
  if (settledBy === "count" && vote) return <ByCount page={page} />;
  const words = settledWords(page.tab);
  return words && <p className="settled">{words}</p>;
}

function ByCount({ page }: { page: TabPage }) {
  const announced = useAnnounced(page.meeting.key, page.flyer.id);
  return <p className="settled">{settledWords(page.tab, announced)}</p>;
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
