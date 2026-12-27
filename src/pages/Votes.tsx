import { useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { usePole, usePoles, useTowns } from "../data/hooks";
import { byMonth, heldBy, type Town } from "../data/towns";
import { VOTE_ORDER, voteWord } from "../flyer/votes";
import { count, monthOf } from "../lib/format";
import { useMedia } from "../lib/media";
import { Staple } from "../scene/Staple";
import { WoodType } from "../type/WoodType";
import { Ledger } from "../votes/Ledger";
import { onlyOf, sheetOf, totalsOf, type Sheet } from "../votes/sheet";
import { Slips } from "../votes/Slips";
import { Nothing } from "./Nothing";

/** How many meetings are fetched at a time. A year of them would be a long wait for a reader who wants last week. */
const AT_A_TIME = 6;

/** The most columns that can be read across a page. A bigger body gets its votes in piles. */
const MOST_COLUMNS = 17;

/** Everything one council voted on, and how each member voted on it. */
export function Votes() {
  const { city = "" } = useParams();
  const towns = useTowns();
  const town = towns?.find((candidate) => candidate.city.slug === city);
  if (towns && !town) return <Nothing title="No votes from there yet." />;
  return (
    <div className="board" aria-busy={!town}>
      {/* Keyed, because how far back a reader has gone belongs to one council. */}
      {town && <Tallied key={city} town={town} />}
    </div>
  );
}

function Tallied({ town }: { town: Town }) {
  const { city, pole } = town;
  const [room, setRoom] = useState(AT_A_TIME);
  const meetings = heldBy(town);
  const asked = meetings.slice(0, room);
  const { poles, here } = usePoles(asked.map(({ key }) => key));
  const whole = useMemo(() => sheetOf(poles), [poles]);
  const body = usePole(pole.key)?.city.body ?? "";

  const [params] = useSearchParams();
  const member = whole.voters.find(({ id }) => id === params.get("member"));
  const sheet = member ? onlyOf(whole, member.id) : whole;
  const roomy = useMedia("(width >= 68rem)");
  const further = Math.min(meetings.length - asked.length, AT_A_TIME);
  const title = member ? `${member.name}’s votes` : "Every vote";

  return (
    <article className="tally-sheet sheet" data-paper="white">
      <title>{`${title}, ${city.name} ${body} | Take One`}</title>
      <header className="tally-top">
        <div>
          <p>
            {city.name} {body}
          </p>
          <WoodType as="h1" className="toner" height={0.14} largest={0.17}>
            {title}
          </WoodType>
        </div>
        <div>
          <p>
            {member
              ? "Press a vote to hear it. Press a decision to see its flyer."
              : "Each line is one decision. Press a vote to hear it. Press a name to see one member’s votes."}
          </p>
          {whole.voters.length > 0 && (
            <WhoseVotes city={city.slug} sheet={whole} here={member?.id} />
          )}
        </div>
      </header>
      {member && <Record sheet={sheet} />}
      <Marks sheet={sheet} />
      <Months sheet={sheet} />
      {member || !roomy || sheet.voters.length > MOST_COLUMNS ? (
        <Slips sheet={sheet} alone={!!member} />
      ) : (
        sheet.days.length > 0 && <Ledger sheet={sheet} city={city.slug} />
      )}
      {here && !meetings.length && <p>Nothing has been voted on here yet.</p>}
      {!here && <p role="status">Laying out the votes.</p>}
      {further > 0 && (
        <button
          type="button"
          className="block-button"
          onClick={() => setRoom(room + AT_A_TIME)}
        >
          Show {count(further, "earlier meeting")}
        </button>
      )}
      <Staple className="top-[12px] left-[16px]" turn={-24} />
      <Staple className="top-[14px] right-[18px]" turn={16} />
    </article>
  );
}

type WhoseProps = { city: string; sheet: Sheet; here: string | undefined };

/** One member or everyone. A plain list to choose from, which a phone shows in its own way. */
function WhoseVotes({ city, sheet, here = "" }: WhoseProps) {
  const go = useNavigate();
  return (
    <label className="tally-whose">
      Whose votes
      <select
        value={here}
        onChange={({ target: { value } }) =>
          void go({
            pathname: `/votes/${city}`,
            search: value && `?member=${value}`,
          })
        }
      >
        <option value="">Every member</option>
        {sheet.voters.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One member's votes, counted. What could not be made out is counted as that, and as nothing else. */
function Record({ sheet }: { sheet: Sheet }) {
  const { votes, blank, decisions } = totalsOf(sheet);
  const word = (vote: (typeof VOTE_ORDER)[number]) => {
    const one = sheet.days
      .flatMap(({ rows }) => rows.map(({ boxes: [box] }) => box))
      .find((box) => box?.vote === vote);
    return voteWord({ vote, answer: one?.answer ?? null });
  };
  return (
    <dl className="tally-record">
      <div>
        <dt>{decisions === 1 ? "decision" : "decisions"}</dt>
        <dd>{decisions}</dd>
      </div>
      {VOTE_ORDER.map(
        (vote) =>
          !!votes[vote] && (
            <div key={vote}>
              <dt>{word(vote)}</dt>
              <dd>{votes[vote]}</dd>
            </div>
          ),
      )}
      {blank > 0 && (
        <div>
          <dt>not made out</dt>
          <dd>{blank}</dd>
        </div>
      )}
    </dl>
  );
}

/** What the marks in the boxes mean: only the ones that are on this sheet. */
function Marks({ sheet }: { sheet: Sheet }) {
  const { blank, differ } = totalsOf(sheet);
  const why = sheet.days.some(({ rows }) =>
    rows.some(({ boxes }) => boxes.some((box) => box?.remark)),
  );
  if (!blank && !differ && !why) return null;
  return (
    <ul className="tally-marks" aria-label="Marks on this sheet">
      {why && (
        <li>
          <i data-why /> They also say why.
        </li>
      )}
      {blank > 0 && (
        <li>
          <i className="box" data-vote="blank" /> The answer could not be made
          out, so nothing is printed.
        </li>
      )}
      {differ > 0 && (
        <li>
          <i data-differs /> The clerk&rsquo;s written record says something
          else.
        </li>
      )}
    </ul>
  );
}

/** The way down to an older month, once there is more than one. */
function Months({ sheet: { days } }: { sheet: Sheet }) {
  const months = byMonth(days);
  if (months.length < 2) return null;
  return (
    <nav className="tally-months" aria-label="Months on this sheet">
      {months.map(({ month, of: [first] }) => (
        <a key={month} href={`#${first.key}`}>
          {monthOf(first.date)}
        </a>
      ))}
    </nav>
  );
}
