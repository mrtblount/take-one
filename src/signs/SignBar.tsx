import { Link, NavLink } from "react-router";
import { CongressParts } from "../congress/CongressSign";
import { useKeepMyState } from "../congress/data";
import { sheetOfVotes } from "../congress/places";
import { heldBy } from "../data/towns";
import { signDate } from "../lib/format";
import { polesOn } from "../street/street";
import { votersOn } from "../votes/sheet";
import {
  DecisionList,
  MeetingList,
  MemberList,
  PoleList,
  StateList,
  VoteList,
} from "./lists";
import { Counted, OnThisPole, Plate } from "./Plate";
import { useAddress, type Address } from "./useAddress";

/** The street sign over every page: where this is, part by part, and the way to anywhere else. */
export function SignBar() {
  const address = useAddress();
  const { place, congress, town } = address;
  useKeepMyState(place);
  const sheet = congress
    ? congress.place && sheetOfVotes(congress.place)
    : town && `/votes/${town.city.slug}`;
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
        <Parts {...address} />
      </nav>
      <nav className="signs-more" aria-label="Main">
        {sheet && (
          <NavLink to={sheet} className="signs-every">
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
function Parts(address: Address) {
  const { place, street, standsHere, sign, towns, congress, onSheet } = address;
  // Until it is known where this is, there is nothing to say.
  if (street === undefined) return null;
  return (
    <ol>
      <Plate
        label="State"
        list={<StateList towns={towns ?? []} here={place} />}
      >
        {street ? (
          <>
            <span className="signs-whole">{street.name}</span>
            <span className="signs-short">{street.code}</span>
          </>
        ) : (
          "Pick your state"
        )}
      </Plate>
      {place && sign && (
        <Plate
          label="Who votes"
          list={
            <PoleList
              place={place}
              poles={polesOn(place, towns ?? [])}
              here={standsHere}
              onSheet={onSheet}
            />
          }
        >
          {congress ? (
            sign.body
          ) : (
            <>
              {sign.name} <span className="signs-roomy">{sign.body}</span>
            </>
          )}
        </Plate>
      )}
      {congress ? (
        <CongressParts at={congress} />
      ) : (
        <CouncilParts {...address} />
      )}
    </ol>
  );
}

/** What comes after the council: which of its meetings, which decision, and whose vote. */
function CouncilParts({
  town,
  meeting,
  decisions,
  tab,
  onSheet,
  member,
}: Address) {
  const flyer = decisions?.find(({ id }) => id === tab?.flyer.id);
  const voters = onSheet && decisions ? votersOn(decisions) : [];
  return (
    <>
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
          label={tab ? "Decision" : <OnThisPole />}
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
          {tab ? (
            tab.flyer.headline
          ) : (
            <Counted n={meeting.flyers} one="decision" />
          )}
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
    </>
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
