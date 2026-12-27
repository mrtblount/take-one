import { Link } from "react-router";
import { Stamp } from "../flyer/Stamp";
import type { MemberTab } from "./tab";
import { CHAMBER, headlineOf, seatOf, wordFor, type Ballot } from "./words";

// What a tab off Congress's pole says, in the hand and on its own page.

/** Who they are, what it was about, and the vote, stamped. */
export function SeatAndVote({
  tab: { place, rollCall, ballot },
  to,
}: {
  tab: MemberTab;
  /** The flyer it came off, when it is not in front of the reader. */
  to?: string;
}) {
  return (
    <div className="voted">
      <div>
        <p>{seatOf(ballot, place.said)}</p>
        <p className="voted-on">
          {to ? (
            <Link to={to}>{headlineOf(rollCall)}</Link>
          ) : (
            headlineOf(rollCall)
          )}
        </p>
      </div>
      <Stamp className="said-stamp">{wordFor(ballot.vote)}</Stamp>
    </div>
  );
}

/** Where it is copied from, and why no voice comes with it. */
export function Source({ tab: { rollCall } }: { tab: MemberTab }) {
  const { chamber, number, sourceUrl } = rollCall;
  return (
    <p className="voted-source">
      Nothing to hear on this one.{" "}
      {chamber === "house" ? "The House votes by card, and this" : "This"} is
      copied from the{" "}
      <a href={sourceUrl} target="_blank" rel="noreferrer">
        {CHAMBER[chamber].file}, roll call {number}
      </a>
      .
    </p>
  );
}

/** How to reach them. Somebody who is not on the list of sitting members has no office on it either. */
export function Office({
  ballot: { phone, lastName, seated },
}: {
  ballot: Ballot;
}) {
  if (phone)
    return (
      <p className="voted-office">
        Call {lastName}&rsquo;s office:{" "}
        <a href={`tel:+1-${phone}`} className="whitespace-nowrap">
          {phone}
        </a>
      </p>
    );
  return (
    <p className="voted-office">
      {seated
        ? "The list of members has no phone number for them."
        : `${lastName} is not on the list of sitting members this is checked against, so there is no phone number here.`}
    </p>
  );
}
