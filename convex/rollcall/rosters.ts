// Who sits in each chamber, read from the chamber's own list of its members: the House Clerk's
// (clerk.house.gov/xml/lists/MemberData.xml) and the Senate's
// (senate.gov/general/contact_information/senators_cfm.xml). These two lists, not anybody else's,
// say who is sitting, and give each member's name, party, district, office and phone.
import { isoDay, monthOf, type Chamber } from "./clock";
import { attr, field, kid, kids, root } from "./xml";

export const HOUSE_ROSTER = "https://clerk.house.gov/xml/lists/MemberData.xml";
export const SENATE_ROSTER = "https://www.senate.gov/general/contact_information/senators_cfm.xml";

/** A member as their chamber lists them. `who` is the id both chambers' lists and the House's vote files use. */
export type Sitting = {
  who: string;
  name: string;
  lastName: string;
  party: string;
  state: string;
  district: number | null;
  phone: string | null;
  office: string | null;
  site: string | null;
};

/** Somebody the House's list names as having left a seat during this Congress, and the day they left it. */
export type Left = { who: string; name: string; lastName: string; state: string; district: number; on: string };

/** A chamber's list, read. `printed` is the day the chamber put on it. */
export type Roster = { chamber: Chamber; printed: string; sitting: Sitting[]; left: Left[] };

// The three House office buildings, as the Clerk abbreviates them.
const BUILDINGS: Record<string, string> = {
  CHOB: "Cannon House Office Building",
  LHOB: "Longworth House Office Building",
  RHOB: "Rayburn House Office Building",
};

/** "(202) 225-4761" as "202-225-4761", the way every phone number here is written. Anything else is kept as printed. */
export function phoneOf(printed: string): string | null {
  const digits = /^\((\d{3})\)\s*(\d{3})-(\d{4})$/.exec(printed.trim());
  return digits ? `${digits[1]}-${digits[2]}-${digits[3]}` : printed.trim() || null;
}

/** Reads the House Clerk's list of members. Throws when the file is not that list, or is not whole. */
export function readHouseRoster(xml: string): Roster {
  const top = root(xml);
  const members = top?.name === "MemberData" ? kid(xml, top, "members") : null;
  // "December 3, 2026"
  const day = top ? /^([A-Za-z]+) (\d{1,2}), (\d{4})$/.exec(attr(top, "publish-date")) : null;
  if (!top || !members || !day || !monthOf(day[1])) throw new Error("The House's list of members is not the list, or has no date.");
  const sitting: Sitting[] = [];
  const left: Left[] = [];
  for (const seat of kids(xml, members)) {
    const info = kid(xml, seat, "member-info");
    // "CO04": the state, and the district as two digits. Members at large and delegates are 00.
    const place = /^[A-Z]{2}(\d{2})$/.exec(field(xml, seat, "statedistrict"));
    const state = info ? kid(xml, info, "state") : null;
    if (seat.name !== "member" || !info || !place || !state) continue;
    const district = Number(place[1]);
    const postal = attr(state, "postal-code");
    const who = field(xml, info, "bioguideID");
    // A seat with nobody in it has no id. The list still says who left it, below.
    if (who) {
      const room = field(xml, info, "office-room");
      const building = field(xml, info, "office-building");
      const zip = [field(xml, info, "office-zip"), field(xml, info, "office-zip-suffix")].filter(Boolean).join("-");
      sitting.push({
        who,
        name: field(xml, info, "official-name"),
        lastName: field(xml, info, "lastname"),
        party: field(xml, info, "party"),
        state: postal,
        district,
        phone: phoneOf(field(xml, info, "phone")),
        office: room && building ? `${room} ${BUILDINGS[building] ?? building} Washington DC ${zip}`.trim() : null,
        site: null,
      });
    }
    const before = kid(xml, seat, "predecessor-info");
    const gone = before ? kid(xml, before, "pred-vacate-date") : null;
    const on = gone ? /^(\d{4})(\d{2})(\d{2})$/.exec(attr(gone, "date")) : null;
    if (before && on && field(xml, before, "pred-memindex")) {
      left.push({
        who: field(xml, before, "pred-memindex"),
        name: field(xml, before, "pred-official-name"),
        lastName: field(xml, before, "pred-lastname"),
        state: postal,
        district,
        on: `${on[1]}-${on[2]}-${on[3]}`,
      });
    }
  }
  if (sitting.some((member) => !member.name || !member.lastName || !member.state)) throw new Error("The House's list has a member with no name or no state.");
  return { chamber: "house", printed: isoDay({ year: Number(day[3]), month: monthOf(day[1]), day: Number(day[2]) }), sitting, left };
}

/** Reads the Senate's list of senators. Throws when the file is not that list, or is not whole. */
export function readSenateRoster(xml: string): Roster {
  const top = root(xml);
  // "2026-12-15T10:08-05:00": the day in Washington is the first ten characters.
  const day = top ? /^(\d{4}-\d{2}-\d{2})/.exec(field(xml, top, "last_updated")) : null;
  if (!top || top.name !== "contact_information" || !day) throw new Error("The Senate's list of senators is not the list, or has no date.");
  const sitting: Sitting[] = [];
  for (const member of kids(xml, top)) {
    const who = field(xml, member, "bioguide_id");
    if (member.name !== "member" || !who) continue;
    const lastName = field(xml, member, "last_name");
    sitting.push({
      who,
      name: fullName(field(xml, member, "first_name"), lastName),
      lastName,
      party: field(xml, member, "party"),
      state: field(xml, member, "state"),
      district: null,
      phone: phoneOf(field(xml, member, "phone")),
      office: field(xml, member, "address") || null,
      site: field(xml, member, "website") || null,
    });
  }
  if (sitting.some((member) => !member.lastName || !member.state)) throw new Error("The Senate's list has a senator with no name or no state.");
  return { chamber: "senate", printed: day[1], sitting, left: [] };
}

/** The Senate prints "Angus S., Jr." as a first name and "King" as a last. People write "Angus S. King, Jr.". */
function fullName(first: string, last: string): string {
  const suffixed = /^(.*?),\s*(Jr\.?|Sr\.?|II|III|IV)$/.exec(first);
  return suffixed ? `${suffixed[1]} ${last}, ${suffixed[2]}` : `${first} ${last}`.trim();
}
