import { Link, useParams } from "react-router";
import { motionBehind, onTheVoteTo, voteWasTo } from "../../convex/checks";
import type { TabPage as TabPageView, TabView } from "../../convex/views";
import { useAnnounced, useFile, useTab, useTornCounts } from "../data/hooks";
import { FlagButton } from "../flag/FlagButton";
import { missing } from "../flyer/caveats";
import { Result } from "../flyer/Result";
import { Stamp } from "../flyer/Stamp";
import {
  blankReason,
  hasVoice,
  notCalledAgain,
  notMadeOut,
  voteWord,
} from "../flyer/votes";
import { clock, count, shortDate } from "../lib/format";
import { tornSheet } from "../paper/edges";
import { seedOf } from "../paper/random";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { Staple } from "../scene/Staple";
import { CopyLink } from "../tear/CopyLink";
import { PlayButton } from "../tear/PlayButton";
import { Said } from "../tear/Said";
import { Settled } from "../tear/Settled";
import { widthOf } from "../type/advance";
import { WoodType } from "../type/WoodType";
import { checksOf } from "./checks";
import { Nothing } from "./Nothing";

/** One torn tab on its own page: what a shared link opens. */
export function TabPage() {
  const { id = "" } = useParams();
  const page = useTab(id);
  if (page === null) return <Nothing title="This tab is gone." />;
  return (
    <Scene
      loading={page === undefined}
      beside={page && <WhatThisIs page={page} />}
    >
      {page && <TabSheets page={page} />}
    </Scene>
  );
}

/** The tab itself, what was checked, and the flyer it came off. */
export function TabSheets({ page }: { page: TabPageView }) {
  return (
    <>
      <LooseTab page={page} />
      <Checks page={page} />
      <CameFrom page={page} />
    </>
  );
}

/** Most people arrive here from a link, with no idea what they are looking at. */
function WhatThisIs({ page: { tab, city, meeting } }: { page: TabPageView }) {
  return (
    <div className="grid gap-3">
      <p>
        Somebody tore this tab off a flyer. The flyer is one decision by the{" "}
        {city.name} {city.body} on {shortDate(meeting.date)}. The tab is one
        member&rsquo;s vote.
      </p>
      <p>
        <Link
          to={{
            pathname: `/votes/${city.slug}`,
            search: `?member=${tab.memberId}`,
          }}
          className="font-bold underline"
        >
          See all of {tab.memberName}&rsquo;s votes
        </Link>
      </p>
    </div>
  );
}

function LooseTab({ page }: { page: TabPageView }) {
  const { tab, flyer, meeting } = page;
  const torn = useTornCounts(meeting.key)?.tabs[tab.id] ?? 0;
  const file = useFile(page);
  // On a vote to continue or to reject the item, the member's aye is an aye for that motion.
  const behind = motionBehind(flyer.outcome.word);
  const on = behind === null ? "on" : onTheVoteTo(behind);
  return (
    <article className="loose-tab" data-paper={flyer.paper}>
      <title>{`${tab.memberName} ${on} ${flyer.headline} | Take One`}</title>
      <div
        className="loose-paper sheet"
        style={{ clipPath: tornSheet(seedOf(tab.id), "top", 20, 44) }}
      >
        <WoodType as="h1" className="toner" height={0.2} largest={0.3}>
          {tab.memberName}
        </WoodType>
        <p className="loose-on">
          {on}{" "}
          <Link
            to={`/pole/${meeting.key}#${flyer.id}`}
            className="font-bold underline"
          >
            {flyer.headline}
          </Link>
        </p>
        <p className="loose-file">
          <a href={meeting.sourceUrl} target="_blank" rel="noreferrer">
            {file
              ? `File ${file}, in the clerk’s record`
              : "The clerk’s record of this meeting"}
          </a>
        </p>
        {hasVoice(page) ? (
          <>
            <Said tab={page.tab} />
            <Settled page={page} />
            <TwoRecords tab={tab} />
            <div className="loose-controls">
              <PlayButton tab={page.tab} className="block-button" />
              <CopyLink
                address={`/t/${tab.id}`}
                className="block-button block-button-plain"
              />
            </div>
          </>
        ) : (
          <Silent tab={tab} />
        )}
        <p className="loose-listen">
          <a href={tab.listenUrl} target="_blank" rel="noreferrer">
            Hear it in the full recording
            {tab.answer && `, at ${clock(tab.answer.atMs)}`}
          </a>
          {torn > 0 && <span>Torn by {count(torn, "person", "people")}</span>}
        </p>
        <FlagButton flyerId={flyer.id} tabId={tab.id} />
      </div>
      <Staple className="top-[34px] left-[47%]" turn={-8} />
    </article>
  );
}

/** The two records of one vote, stamped at the same size. */
function TwoRecords({ tab }: { tab: TabView }) {
  const { vote, clerkVote, answer, checks } = tab;
  if (checks.matchesClerk !== false || !vote || !clerkVote) return null;
  const heard = voteWord({ vote, answer });
  const written = voteWord({ vote: clerkVote, answer: null });
  // The letters of both are as large as the longer word allows, so that neither looks like the answer.
  const largest = 1 / Math.max(widthOf(heard), widthOf(written));
  return (
    <div className="two-records">
      <dl>
        <div>
          <dt>In the recording</dt>
          <dd>
            <Stamp largest={largest}>{heard}</Stamp>
          </dd>
        </div>
        <div>
          <dt>In the clerk&rsquo;s written record</dt>
          <dd>
            <Stamp largest={largest}>{written}</Stamp>
          </dd>
        </div>
      </dl>
      <p>Take One shows both and does not say which is right.</p>
    </div>
  );
}

/** A tab with nothing to play: either a check failed, or the clerk never called this member. */
function Silent({ tab }: { tab: TabView }) {
  if (tab.state === "blank" || tab.vote === null) {
    return (
      <div className="silent">
        <p>
          This tab is blank. {tab.note} {blankReason(tab)}
        </p>
        <p>Take One does not guess.</p>
      </div>
    );
  }
  // Called once and not again: the clerk did call them here, so the sentence below would be untrue.
  if (tab.settledBy === "not-called-again") {
    return (
      <div className="silent">
        <Stamp>{voteWord({ vote: tab.vote, answer: tab.answer })}</Stamp>
        <p>{notCalledAgain(tab.lastName)}</p>
      </div>
    );
  }
  return (
    <div className="silent">
      <Stamp>{voteWord({ vote: tab.vote, answer: tab.answer })}</Stamp>
      <p>
        The clerk did not call {tab.lastName} in this roll call, so there is
        nothing to play.
      </p>
    </div>
  );
}

function Checks({ page }: { page: TabPageView }) {
  const announced = useAnnounced(page.meeting.key, page.flyer.id);
  return (
    <Notice name={`${page.tab.id} checks`} className="checks">
      <WoodType as="h2" height={0.2} maxLines={1}>
        What was checked
      </WoodType>
      <ul>
        {checksOf(page, announced).map(({ text, detail, passed }) => (
          <li key={text} data-passed={passed}>
            <span className="sr-only">
              {passed === true
                ? "Passed: "
                : passed === false
                  ? "Did not pass: "
                  : "Not checked: "}
            </span>
            {text}
            {detail && <small>{detail}</small>}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/** The flyer this tab came off, without its fringe. */
function CameFrom({
  page: { tab, flyer, meeting, city },
}: {
  page: TabPageView;
}) {
  const caveat = missing(notMadeOut(flyer.outcome, city));
  const behind = motionBehind(flyer.outcome.word);
  return (
    <Notice name={`${tab.id} from`} paper={flyer.paper} torn="bottom">
      <p>It came off this flyer</p>
      <WoodType as="h2" className="toner">
        {flyer.headline}
      </WoodType>
      {flyer.gist && <p>{flyer.gist}</p>}
      {behind !== null && <p>{voteWasTo(behind)}.</p>}
      <Result outcome={flyer.outcome}>
        {caveat && <p className="caveats">{caveat}</p>}
      </Result>
      <p>
        <Link to={`/pole/${meeting.key}#${flyer.id}`}>
          See how everyone voted
        </Link>
      </p>
    </Notice>
  );
}
