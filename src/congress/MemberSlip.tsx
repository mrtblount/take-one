import { Link } from "react-router";
import { CopyLink } from "../tear/CopyLink";
import { Slip } from "../tear/Slip";
import { useTearing, type Grip } from "../tear/tearing";
import { sheetOfVotes, tabOf } from "./places";
import { idOf, type MemberTab } from "./tab";
import { Office, SeatAndVote, Source } from "./Voted";
import { paperOf } from "./words";

type Props = {
  tab: MemberTab;
  grip?: Grip;
  leaving: boolean;
  onGone: () => void;
};

/** A member of Congress's tab in the visitor's hand: the vote, where it is from, and how to reach them. */
export function MemberSlip({ tab, ...hand }: Props) {
  const { letGo } = useTearing();
  const { place, rollCall, ballot } = tab;
  return (
    <Slip
      strip={{ id: idOf(tab), lastName: ballot.lastName }}
      name={ballot.name}
      paper={paperOf(rollCall)}
      {...hand}
      foot={
        <>
          <button type="button" onClick={letGo}>
            Pocket it
          </button>
          <Link
            to={{
              pathname: sheetOfVotes(place),
              search: `?member=${ballot.who}`,
            }}
          >
            All of {ballot.lastName}&rsquo;s votes
          </Link>
          <Link to={tabOf(place, rollCall.key, ballot.who)}>Open</Link>
          <CopyLink address={tabOf(place, rollCall.key, ballot.who)} />
        </>
      }
    >
      <SeatAndVote tab={tab} />
      <Source tab={tab} />
      <Office ballot={ballot} />
    </Slip>
  );
}
