import type { FunctionReturnType } from "convex/server";
import { Link, useParams } from "react-router";
import type { api } from "../../convex/_generated/api";
import { longDate } from "../lib/format";
import { tornSheet } from "../paper/edges";
import { seedOf } from "../paper/random";
import { Nothing } from "../pages/Nothing";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { Staple } from "../scene/Staple";
import { CopyLink } from "../tear/CopyLink";
import { WoodType } from "../type/WoodType";
import { useRollCall } from "./data";
import { placeOf, poleOf, sheetOfVotes, tabOf } from "./places";
import { idOf, type MemberTab } from "./tab";
import { Office, SeatAndVote, Source } from "./Voted";
import {
  billPage,
  CHAMBER,
  headlineOf,
  paperOf,
  summaryOf,
  wordFor,
} from "./words";

/** One tab off Congress's pole, on its own page: what a shared link opens. */
export function MemberPage() {
  const { state, key, who } = useParams();
  const place = placeOf(state);
  const page = useRollCall(place ? key : undefined);
  const ballot = page?.ballots.find(
    (candidate) => candidate.who === who && candidate.state === place?.code,
  );
  if (!place || page === null || (page && !ballot))
    return <Nothing title="There is no tab here." />;
  if (!page || !ballot)
    return (
      <Scene here="" beside={null} loading>
        {null}
      </Scene>
    );
  const tab = { place, rollCall: page.rollCall, ballot };
  return (
    <Scene here="" beside={<WhatThisIs tab={tab} />}>
      <LooseTab tab={tab} />
      <About tab={tab} bill={page.bill} />
    </Scene>
  );
}

function WhatThisIs({ tab: { place, rollCall, ballot } }: { tab: MemberTab }) {
  return (
    <div className="grid gap-3">
      <p>
        Somebody tore this tab off a flyer. The flyer is one vote in the{" "}
        {CHAMBER[rollCall.chamber].full} on {longDate(rollCall.date)}. The tab
        is how one of {place.said}&rsquo;s members voted.
      </p>
      <p>
        <Link
          to={{
            pathname: sheetOfVotes(place),
            search: `?member=${ballot.who}`,
          }}
          className="font-bold underline"
        >
          See all of {ballot.name}&rsquo;s votes
        </Link>
      </p>
    </div>
  );
}

function LooseTab({ tab }: { tab: MemberTab }) {
  const { place, rollCall, ballot } = tab;
  const flyer = `${poleOf(place, rollCall.date)}#${rollCall.key}`;
  return (
    <article className="loose-tab" data-paper={paperOf(rollCall)}>
      <title>
        {`${ballot.name}, ${wordFor(ballot.vote).toLowerCase()} on ${headlineOf(rollCall)} | Take One`}
      </title>
      <div
        className="loose-paper sheet"
        style={{ clipPath: tornSheet(seedOf(idOf(tab)), "top", 20, 44) }}
      >
        <WoodType as="h1" className="toner" height={0.2} largest={0.3}>
          {ballot.name}
        </WoodType>
        <SeatAndVote tab={tab} to={flyer} />
        <Source tab={tab} />
        <Office ballot={ballot} />
        <div className="loose-controls">
          <Link to={flyer} className="block-button voted-everyone">
            See how all of {place.said}&rsquo;s members voted
          </Link>
          <CopyLink
            address={tabOf(place, rollCall.key, ballot.who)}
            className="block-button block-button-plain"
          />
        </div>
      </div>
      <Staple className="top-[34px] left-[47%]" turn={-8} />
    </article>
  );
}

type Bill = NonNullable<
  FunctionReturnType<typeof api.uscongress.rollCall>
>["bill"];

/** What the vote was, what it was on, and the one thing that was checked. */
function About({ tab: { rollCall }, bill }: { tab: MemberTab; bill: Bill }) {
  const { chamber, said, measure, billKey, addsUp } = rollCall;
  const page = billPage(billKey);
  return (
    <Notice name={`${rollCall.key} about`} torn="bottom">
      <WoodType as="h2" height={0.2} maxLines={1}>
        What the vote was
      </WoodType>
      <p>{said}</p>
      {bill?.summary && (
        <p>
          Congress&rsquo;s own researchers sum it up: {summaryOf(bill.summary)}
        </p>
      )}
      {page && (
        <p>
          <a href={page} target="_blank" rel="noreferrer">
            Read {measure} at congress.gov
          </a>
        </p>
      )}
      <p className="made">
        {addsUp
          ? `Every member’s vote in this file was added up, and it comes to the total the ${CHAMBER[chamber].name} printed.`
          : `The members’ votes in this file do not add up to the total the ${CHAMBER[chamber].name} printed.`}
      </p>
    </Notice>
  );
}
