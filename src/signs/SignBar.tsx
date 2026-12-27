import { Link, NavLink } from "react-router";
import { useCongress } from "../congress/address";
import { CongressParts } from "../congress/CongressSign";
import { sheetOfVotes } from "../congress/places";
import { heldBy } from "../data/towns";
import { count, signDate } from "../lib/format";
import { votersOn } from "../votes/sheet";
import {
  DecisionList,
  MeetingList,
  MemberList,
  TownList,
  VoteList,
} from "./lists";
import { Plate } from "./Plate";
import { useAddress } from "./useAddress";

/** The street sign over every page: where this is, part by part, and the way to anywhere else. */
export function SignBar() {
  const address = useAddress();
  const congress = useCongress();
  const slug = (address.town ?? address.towns?.[0])?.city.slug;
  return (
    <header className="signs">
      <div className="signs-name">
        <Link to="/" aria-label="Take One, home">
          Take One
        </Link>
        <p>
          {congress
            ? "See how your state voted in Congress"
            : "Hear how your city council voted"}
        </p>
      </div>
      <nav className="signs-address" aria-label="Where you are">
        {congress ? <CongressParts at={congress} /> : <Parts {...address} />}
      </nav>
      <nav className="signs-more" aria-label="Main">
        {(congress ? congress.place : slug) && (
          <NavLink
            to={
              congress?.place
                ? sheetOfVotes(congress.place)
                : `/votes/${slug ?? ""}`
            }
            className="signs-every"
          >
            <span className="sign-label">
              {congress ? "All days" : "All meetings"}
            </span>{" "}
            <span className="sign-value">Every vote</span>
          </NavLink>
        )}
        <NavLink to="/how">How it works</NavLink>
        <NavLink to="/ask">Ask for your town</NavLink>
      </nav>
    </header>
  );
}

/** The address, widest part first. Each part that has others beside it opens a list of them. */
function Parts({
  towns,
  town,
  body,
  meeting,
  decisions,
  tab,
  onSheet,
  member,
}: ReturnType<typeof useAddress>) {
  if (!towns) return null;
  const flyer = decisions?.find(({ id }) => id === tab?.flyer.id);
  const voters = onSheet && decisions ? votersOn(decisions) : [];
  return (
    <ol>
      <Plate
        label="Town"
        list={<TownList towns={towns} here={town} onSheet={onSheet} />}
      >
        {town ? (
          <>
            {town.city.name} <small>{town.city.state}</small>
          </>
        ) : (
          "Pick a town"
        )}
      </Plate>
      {town && body && <Plate label="Who votes">{body}</Plate>}
      {town && (meeting || onSheet) && (
        <Plate
          label="Meeting"
          list={<MeetingList town={town} here={meeting} />}
        >
          {meeting ? (
            <SignDate date={meeting.date} />
          ) : (
            `All ${heldBy(town).length || ""}`
          )}
        </Plate>
      )}
      {meeting && (
        <Plate
          label={tab ? "Decision" : "On this pole"}
          long={!!tab}
          list={
            !!decisions?.length && (
              <DecisionList
                meeting={meeting}
                decisions={decisions}
                here={tab?.flyer.id}
              />
            )
          }
        >
          {tab ? tab.flyer.headline : count(meeting.flyers, "decision")}
        </Plate>
      )}
      {tab && (
        <Plate
          label="Whose vote"
          list={flyer && <VoteList flyer={flyer} here={tab.tab.id} />}
        >
          {tab.tab.lastName}
        </Plate>
      )}
      {town && onSheet && (
        <Plate
          label="Whose vote"
          list={
            <MemberList city={town.city.slug} members={voters} here={member} />
          }
        >
          {voters.find(({ id }) => id === member)?.lastName ?? "Everyone"}
        </Plate>
      )}
    </ol>
  );
}

/** "Mon Dec 21, 2026", and where there is less room, "Dec 21". The page itself says the rest. */
function SignDate({ date }: { date: string }) {
  const [weekday, ...day] = signDate(date).split(" ");
  return (
    <time dateTime={date}>
      <span className="signs-roomy">{weekday} </span>
      {day.slice(0, 2).join(" ").replace(",", "")}
      <span className="signs-roomy">, {day[2]}</span>
    </time>
  );
}
