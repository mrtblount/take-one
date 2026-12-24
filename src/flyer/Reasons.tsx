import type { FlyerView, TabView } from "../../convex/views";
import { clock } from "../lib/format";
import { differs, isBlank } from "./caveats";
import { blankReason, onRecord } from "./votes";

type Props = Pick<FlyerView, "tabs" | "voteAtMs"> & { id: string };

/** The reasons behind the caveats beside a count. One reason can cover several members, and is then said once. */
export function Reasons({ id, tabs, voteAtMs }: Props) {
  const reasons = new Map<string, TabView[]>();
  for (const tab of tabs.filter(isBlank)) {
    const why = [tab.note, blankReason(tab)].filter(Boolean).join(" ");
    reasons.set(why, [...(reasons.get(why) ?? []), tab]);
  }
  return (
    <ul id={id} className="flyer-reasons toner">
      {[...reasons].map(([why, members]) => (
        <li key={why}>
          <p>{why}</p>
          <Listen tabs={members} voteAtMs={voteAtMs} />
        </li>
      ))}
      {tabs.filter(differs).map((tab) => (
        <li key={tab.id}>
          <p>
            {tab.memberName}: the recording says{" "}
            {tab.vote && onRecord(tab.vote)}
            {tab.answer?.saidBy === "clerk" && ", read out by the clerk"}. The
            clerk&rsquo;s written record says{" "}
            {tab.clerkVote && onRecord(tab.clerkVote)}.
          </p>
          <Listen tabs={[tab]} voteAtMs={voteAtMs} />
        </li>
      ))}
    </ul>
  );
}

/** Where to hear it for yourself: one moment in the full recording for each member. */
function Listen({ tabs, voteAtMs }: Pick<Props, "tabs" | "voteAtMs">) {
  return (
    <p className="flyer-listen">
      Listen:{" "}
      {tabs.map(({ id, lastName, listenUrl, answer }) => (
        <a key={id} href={listenUrl} target="_blank" rel="noreferrer">
          {lastName} {clock(answer?.atMs ?? voteAtMs)}
        </a>
      ))}
    </p>
  );
}
