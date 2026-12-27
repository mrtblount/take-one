import type { Place } from "./places";
import { wordFor, type Ballot, type RollCall } from "./words";

/** One member's tab: how they voted on one roll call, on the pole of the state they are from. */
export type MemberTab = {
  place: Place;
  rollCall: Omit<RollCall, "ballots">;
  ballot: Ballot;
};

/** The same tab has the same id wherever it is printed. */
export const idOf = ({ rollCall, ballot }: MemberTab) =>
  `${rollCall.key}/${ballot.who}`;

/** "Jason Crow, Nay.": all there is on it, for somebody listening to the page. */
export const inWords = ({ ballot }: MemberTab) =>
  `${ballot.name}, ${wordFor(ballot.vote)}.`;
