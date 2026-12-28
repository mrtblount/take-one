// The Congress tools: what an agent can ask about the House and the Senate. Each reads the record in
// uscongress.ts, and none can change it.
//
// Everything here is copied from the chambers' own published files: the House Clerk's and the Senate's.
// No model is involved, and there is no audio, because the House votes by card and these are files,
// not recordings. Every answer carries the address of the file it came from, so a person can check it.
import type { FunctionReturnType } from "convex/server";
import { api, internal } from "../_generated/api";
import { easternToUtc } from "../rollcall/clock";
import { HOUSE_ROSTER, SENATE_ROSTER } from "../rollcall/rosters";
import { cut } from "../rollcall/types";
import { list, orNull, shape, some, takes, text, textOrNull, when, whole, yesNo, type Tool } from "./shapes";

type OnPole = FunctionReturnType<typeof api.uscongress.pole>[number];
type RollCall = Omit<OnPole, "ballots">;
type Ballot = OnPole["ballots"][number];
type Newest = FunctionReturnType<typeof api.uscongress.newest>;

// ---- States ----

const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky",
  LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri",
  MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  // The places that send a delegate, or a resident commissioner, and no senators.
  DC: "District of Columbia", AS: "American Samoa", GU: "Guam", MP: "Northern Mariana Islands", PR: "Puerto Rico", VI: "U.S. Virgin Islands",
};
const letters = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");
const BY_NAME = new Map<string, string>([
  ...Object.entries(STATES).map(([code, name]) => [letters(name), code] as const),
  ["washingtondc", "DC"],
  ["virginislands", "VI"],
  ["usvirginislands", "VI"],
  ["northernmarianas", "MP"],
]);

/**
 * A state's two letters, from its two letters or its name. Null when it is neither. A name is never
 * cut down to its first two letters: that would take Alaska for Alabama.
 */
function stateOf(given: string): string | null {
  const code = given.trim().toUpperCase();
  return code in STATES ? code : (BY_NAME.get(letters(given)) ?? null);
}
const notAState = (given: string) => `"${given}" is not a state or territory here. Give its two letters, such as CO, or its name, such as Colorado.`;

// ---- Time ----

/**
 * The moment to look back from: a day such as 2026-12-01, taken as the start of that day in
 * Washington, or a full moment, which is what an answer gives as `older`. Null when it is neither.
 */
function momentOf(before: string): number | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(before.trim());
  if (day) return easternToUtc({ year: Number(day[1]), month: Number(day[2]), day: Number(day[3]) }, 0, 0);
  const moment = Date.parse(before.trim());
  return Number.isFinite(moment) ? moment : null;
}
const NOT_A_DAY = '"before" has to be a day such as 2026-12-01, or the "older" value from an earlier answer.';

/** How far the record goes, for every answer: the newest roll call stored for each chamber. */
function currentThrough(newest: Newest) {
  const said = [
    newest.house ? `House roll call ${newest.house.number} of ${newest.house.date}` : null,
    newest.senate ? `Senate vote ${newest.senate.number} of ${newest.senate.date}` : null,
  ].filter(Boolean);
  return {
    data: { house: newest.house ? { key: newest.house.key, date: newest.house.date } : null, senate: newest.senate ? { key: newest.senate.key, date: newest.senate.date } : null },
    words: said.length > 0 ? `Current through ${said.join(" and ")}.` : "No roll call of Congress is stored yet.",
  };
}

const WHERE_FROM = "Copied from the House Clerk's and the Senate's published files. No model is involved, and there is no audio for Congress.";

// ---- Shapes ----

const through = shape(
  {
    house: orNull(shape({ key: text("The newest House roll call stored."), date: text("Its day in Washington, as YYYY-MM-DD.") })),
    senate: orNull(shape({ key: text("The newest Senate vote stored."), date: text("Its day in Washington, as YYYY-MM-DD.") })),
  },
  "How far the record goes. It was last brought up to date from the chambers' files on 2026-12-28.",
);

const delegation = shape(
  {
    yea: list({ type: "string" }, "Members who voted yea, each with their party's letter."),
    nay: list({ type: "string" }, "Members who voted nay."),
    present: list({ type: "string" }, "Members who answered present."),
    notVoting: list({ type: "string" }, "Members who did not vote."),
    other: list(shape({ member: text("The member."), vote: text("The word printed by their name.") }), "Members whose vote is printed as some other word, such as a name when the House elects its Speaker."),
  },
  "How the state's members voted in this roll call. A House roll call has its representatives, a Senate vote its senators.",
);

/** What every roll call carries, wherever it is given. */
const rollCallFields = {
  key: text("The roll call's key, such as house-2026-383. congress_roll_call takes it."),
  chamber: text("house or senate."),
  date: text("The day in Washington, as YYYY-MM-DD."),
  at: text("The moment of the vote, as an ISO 8601 time in UTC."),
  said: text("One plain sentence saying what the chamber did, built by rule from the words and numbers the chamber printed. No model writes it."),
  question: text("The question as the chamber printed it."),
  measure: textOrNull("The bill, resolution or nomination it was on, such as H.R. 6504, when it names one."),
  needs: textOrNull("What it took to carry: a majority, two thirds or three fifths. Null for a call of the roll, which decides nothing."),
  result: text("The result as the chamber printed it."),
  passed: { type: ["boolean", "null"], description: "Whether the question carried. Null when the printed result is not a yes or a no." },
  yeas: whole("Yeas, as the file prints the total."),
  nays: whole("Nays."),
  present: whole("Members who answered present."),
  notVoting: whole("Members who did not vote."),
  addsUp: yesNo("True when the members' votes in the chamber's file add up to the totals the same file prints."),
  sourceUrl: text("The chamber's own file for this roll call: the House Clerk's or the Senate's. Open it to check."),
};

/** A roll call as an agent is given it. */
const rollCallOf = (rollCall: RollCall) => ({
  key: rollCall.key,
  chamber: rollCall.chamber,
  date: rollCall.date,
  at: new Date(rollCall.at).toISOString(),
  said: rollCall.said,
  question: rollCall.question,
  measure: rollCall.measure,
  needs: rollCall.needs,
  result: rollCall.result,
  passed: rollCall.passed,
  yeas: rollCall.yeas,
  nays: rollCall.nays,
  present: rollCall.present,
  notVoting: rollCall.notVoting,
  addsUp: rollCall.addsUp,
  sourceUrl: rollCall.sourceUrl,
});

/** One state's members in a roll call, by how they voted. A member is their last name and party, or their whole name where two share a last name. */
function delegationOf(ballots: Ballot[]) {
  const shared = new Set(ballots.map((ballot) => ballot.lastName).filter((name, at, all) => all.indexOf(name) !== at));
  const name = (ballot: Ballot) => `${shared.has(ballot.lastName) ? ballot.name : ballot.lastName}${ballot.party ? ` (${ballot.party})` : ""}`;
  const voted = (vote: string) => ballots.filter((ballot) => ballot.vote === vote).map(name);
  return {
    yea: voted("yea"),
    nay: voted("nay"),
    present: voted("present"),
    notVoting: voted("not-voting"),
    other: ballots.filter((ballot) => !["yea", "nay", "present", "not-voting"].includes(ballot.vote)).map((ballot) => ({ member: name(ballot), vote: ballot.vote })),
  };
}

const numbered = (rollCall: Pick<RollCall, "chamber" | "key">) => `${rollCall.chamber === "house" ? "House roll call" : "Senate vote"} ${Number(rollCall.key.split("-")[2])}`;
const fileOf = (rollCall: Pick<RollCall, "chamber" | "sourceUrl">) => `${rollCall.chamber === "house" ? "The House Clerk's file" : "The Senate's file"}: ${rollCall.sourceUrl}`;
const printed = (rollCall: Pick<RollCall, "question" | "result" | "yeas" | "nays" | "present" | "notVoting">) =>
  `As printed: “${rollCall.question}”, ${rollCall.result}. Yeas ${rollCall.yeas}, nays ${rollCall.nays}, present ${rollCall.present}, not voting ${rollCall.notVoting}.`;
const DOES_NOT_ADD_UP = "The members' votes in this file do not add up to the totals it prints.";

/** "Colorado: yea Crank (R), Hurd (R); nay Crow (D); not voting DeGette (D)." */
function delegationInWords(state: string, votes: ReturnType<typeof delegationOf>): string {
  const groups = [
    ...(["yea", "nay", "present"] as const).filter((vote) => votes[vote].length > 0).map((vote) => `${vote} ${votes[vote].join(", ")}`),
    ...when(votes.notVoting.length > 0, `not voting ${votes.notVoting.join(", ")}`),
    ...votes.other.map(({ member, vote }) => `${member} is printed as “${vote}”`),
  ];
  return groups.length > 0 ? `${STATES[state]}: ${groups.join("; ")}.` : `${STATES[state]}: none of its members is in this roll call.`;
}

// ---- The tools ----

export const CONGRESS: Tool[] = [
  {
    name: "congress_votes",
    title: "Congress: the newest votes, or votes on a subject",
    description:
      "The roll-call votes of the U.S. House and Senate, newest first: each as one plain sentence, with the result and count as printed. " +
      "Give a state to see how its senators and representatives voted on each. Give `about` to get instead the votes on bills whose name, subjects or official summary have those words. " +
      "These are copied from the House Clerk's and the Senate's own published files and counted against the totals in the same file. No model is involved. " +
      "There is no audio for Congress: the House votes by card, and these are files, not recordings. Each roll call comes with the address of the chamber's file.",
    inputSchema: takes({
      state: text("A state or territory, by its two letters or its name, such as CO or Colorado. Leave it out for the roll calls alone.", { minLength: 2, maxLength: 40 }),
      about: text("Words to look for in the bills, such as “Haiti tariffs”. A vote on a nominee names no bill, so it is not found this way.", { minLength: 2, maxLength: 80 }),
      before: text("Only roll calls before this: a day such as 2026-12-01, or the `older` value from an earlier answer to go further back.", { minLength: 8, maxLength: 40 }),
      limit: whole("The most roll calls to return. 10 when left out, 20 at most.", { minimum: 1, maximum: 20 }),
    }),
    outputSchema: shape({
      currentThrough: through,
      state: textOrNull("The state whose members are shown, as two letters. Null when none was given."),
      about: textOrNull("The words that were looked for, when there were any."),
      everyWord: yesNo("True when the bills found have every word that was looked for. False when no bill has them all and these have only some. True when nothing was looked for."),
      rollCalls: list(shape({ ...rollCallFields, delegation: orNull(delegation) }), "The roll calls, newest first. `delegation` is null when no state was given."),
      older: textOrNull("Give this as `before` for the roll calls before these. Null when there are no more."),
    }),
    run: async (ctx, { state, about, before, limit = 10 }: { state?: string; about?: string; before?: string; limit?: number }) => {
      const code = state === undefined ? null : stateOf(state);
      if (state !== undefined && code === null) return { failed: true, text: notAState(state) };
      const upTo = before === undefined ? undefined : momentOf(before);
      if (upTo === null) return { failed: true, text: NOT_A_DAY };
      const words = about?.trim();
      const [searched, newest] = await Promise.all([
        words
          ? ctx.runQuery(internal.uscongress.onBills, { words, state: code ?? undefined, before: upTo, limit })
          : ctx.runQuery(api.uscongress.pole, { state: code ?? "", before: upTo, limit }).then((rollCalls) => ({ every: true, rollCalls })),
        ctx.runQuery(api.uscongress.newest, {}),
      ]);
      const found = searched.rollCalls;
      const upToNow = currentThrough(newest);
      const rollCalls = found.map(({ ballots, ...rollCall }) => ({ ...rollCallOf(rollCall), delegation: code ? delegationOf(ballots) : null }));
      // A full page may have more behind it. The last moment on it is where the next one starts.
      const older = found.length >= limit ? new Date(found[found.length - 1].at).toISOString() : null;
      const opening = words
        ? rollCalls.length === 0
          ? `No bill with a roll call has the words “${words}”${before ? " before then" : ""}. The search looks in the names, subjects and official summaries of bills, for the words themselves. A vote on a nominee names no bill.`
          : searched.every
            ? `${some(rollCalls.length, "roll call")} on bills that have the words “${words}”, newest first.`
            : `No bill has all of the words “${words}”. On bills that have some of them: ${some(rollCalls.length, "roll call")}, newest first.`
        : rollCalls.length === 0
          ? "No roll call is stored before then."
          : `The ${rollCalls.length === 1 ? "newest roll call" : `${rollCalls.length} newest roll calls`} of Congress${before ? " before then" : ""}, newest first.`;
      const lines = [
        `${opening} ${upToNow.words}`,
        WHERE_FROM,
        ...rollCalls.flatMap((one, at) => [
          "",
          `${at + 1}. ${one.date}, ${numbered(one)}. ${one.said}`,
          `   ${printed(one)}`,
          ...when(!one.addsUp, `   ${DOES_NOT_ADD_UP}`),
          ...(code && one.delegation ? [`   ${delegationInWords(code, one.delegation)}`] : []),
          `   Key ${one.key}. ${fileOf(one)}`,
        ]),
        ...when(older !== null, "", `For the ones before these, call congress_votes again with before "${older}".`),
      ];
      return { text: lines.join("\n"), data: { currentThrough: upToNow.data, state: code, about: words ?? null, everyWord: searched.every, rollCalls, older } };
    },
  },
  {
    name: "congress_roll_call",
    title: "Congress: one roll call",
    description:
      "One roll call of the U.S. House or Senate: the question as printed, what it needed to carry, the result and count, one plain sentence saying what happened, " +
      "and the bill it was on with the Congressional Research Service's official summary and subjects, where those are stored. Give a state to see how its members voted. " +
      "It never returns every member's vote: the chamber's own file, whose address is in the answer, has them all. " +
      "Copied from the House Clerk's and the Senate's published files, with no model involved and no audio.",
    inputSchema: takes(
      {
        key: text("The roll call's key from congress_votes or congress_member_votes, such as house-2026-383 or senate-2026-340.", { minLength: 6, maxLength: 40 }),
        state: text("A state or territory, by its two letters or its name, to see how its members voted.", { minLength: 2, maxLength: 40 }),
      },
      ["key"],
    ),
    outputSchema: shape({
      currentThrough: through,
      rollCall: shape({
        ...rollCallFields,
        congress: whole("Which Congress, such as 119."),
        session: whole("Which of its two sessions."),
        number: whole("The roll call's number in its chamber and year."),
        kind: text("What kind of vote it was, worked out by rule from the printed question: passage, amendment, nomination, procedure, quorum, election or other."),
        title: text("The chamber's own short description of what the vote was on."),
        about: textOrNull("The longer line the Senate prints under it: the bill's official title, the nominee, or what an amendment would do. Cut at 400 characters and ending in … when longer."),
        amendment: orNull(shape({ number: text("The amendment's number."), by: textOrNull("Whose it is."), purpose: textOrNull("What it would do, as printed, cut at 400 characters.") })),
        tieBreaker: orNull(shape({ by: text("Who broke the tie."), vote: text("How they voted.") }, "The Vice President's vote when the Senate tied. It is printed apart from the count.")),
      }),
      bill: orNull(
        shape(
          {
            key: text("The bill's key."),
            title: text("The bill's title in its status file."),
            policyArea: textOrNull("The policy area the Congressional Research Service files it under."),
            subjects: list({ type: "string" }, "Its subjects, the first fifteen."),
            moreSubjects: whole("How many more subjects the file lists."),
            summary: textOrNull("The Congressional Research Service's summary, as plain text. It ends in … when it was cut at 1,500 characters. Null when none is published yet."),
            summaryAsOf: textOrNull("The day of the version of the bill the summary describes."),
            latestAction: orNull(shape({ date: text("The day."), text: text("What happened, as the file says it.") }, "The latest thing that happened to the bill.")),
            sourceUrl: text("The bill's status file at govinfo.gov."),
          },
          "The bill or resolution the roll call names, from its status file. Null when it names none, or when the file is not stored.",
        ),
      ),
      state: textOrNull("The state whose members are shown, as two letters. Null when none was given."),
      delegation: orNull(delegation),
    }),
    run: async (ctx, { key, state }: { key: string; state?: string }) => {
      const code = state === undefined ? null : stateOf(state);
      if (state !== undefined && code === null) return { failed: true, text: notAState(state) };
      const [found, newest] = await Promise.all([
        ctx.runQuery(internal.uscongress.called, { key: key.trim().toLowerCase(), state: code ?? undefined }),
        ctx.runQuery(api.uscongress.newest, {}),
      ]);
      const upToNow = currentThrough(newest);
      if (!found) {
        return { failed: true, text: `No roll call has the key "${key}". A key looks like house-2026-383 or senate-2026-340. ${upToNow.words} congress_votes gives keys.` };
      }
      const { rollCall, bill, ballots } = found;
      const votes = code ? delegationOf(ballots) : null;
      const amendment = rollCall.amendment ? { ...rollCall.amendment, purpose: rollCall.amendment.purpose ? cut(rollCall.amendment.purpose, 400) : null } : null;
      const data = {
        currentThrough: upToNow.data,
        rollCall: {
          ...rollCallOf(rollCall),
          congress: rollCall.congress,
          session: rollCall.session,
          number: rollCall.number,
          kind: rollCall.kind,
          title: rollCall.title,
          about: rollCall.about ? cut(rollCall.about, 400) : null,
          amendment,
          tieBreaker: rollCall.tieBreaker,
        },
        bill: bill
          ? {
              key: bill.key,
              title: bill.title,
              policyArea: bill.policyArea,
              subjects: bill.subjects.slice(0, 15),
              moreSubjects: Math.max(0, bill.subjects.length - 15),
              summary: bill.summary,
              summaryAsOf: bill.summaryAsOf,
              latestAction: bill.latestAction,
              sourceUrl: bill.sourceUrl,
            }
          : null,
        state: code,
        delegation: votes,
      };
      const one = data.rollCall;
      const lines = [
        `${numbered(one)}, ${one.date}. ${one.said}`,
        printed(one),
        `What it was on, as printed: ${[one.measure, one.title].filter(Boolean).join(", ") || "nothing is named"}.`,
        ...when(one.about !== null, `The Senate's longer line: ${one.about}`),
        ...(amendment ? [`Amendment ${amendment.number}${amendment.by ? `, by ${amendment.by}` : ""}${amendment.purpose ? `: ${amendment.purpose}` : "."}`] : []),
        one.needs ? `It needed ${one.needs} to carry.` : "It decided nothing, so it needed nothing to carry.",
        ...(one.tieBreaker ? [`The ${one.tieBreaker.by} voted ${one.tieBreaker.vote.toLowerCase()} to break the tie.`] : []),
        one.addsUp ? "The members' votes in the file add up to the totals it prints." : DOES_NOT_ADD_UP,
        ...(code && votes ? [delegationInWords(code, votes)] : []),
        fileOf(one),
        ...(data.bill
          ? [
              "",
              `The bill, from its status file: ${[one.measure, `“${data.bill.title}”`].filter(Boolean).join(", ")}`,
              ...when(data.bill.policyArea !== null, `Policy area: ${data.bill.policyArea}.`),
              ...when(data.bill.subjects.length > 0, `Subjects: ${data.bill.subjects.join("; ")}${data.bill.moreSubjects > 0 ? `; and ${data.bill.moreSubjects} more` : ""}.`),
              ...(data.bill.latestAction ? [`Latest action, ${data.bill.latestAction.date}: ${data.bill.latestAction.text}`] : []),
              data.bill.summary
                ? `The Congressional Research Service's summary${data.bill.summaryAsOf ? `, of the bill as it stood on ${data.bill.summaryAsOf}` : ""}:\n${data.bill.summary}`
                : "No official summary of it is published yet.",
              `The bill's file: ${data.bill.sourceUrl}`,
            ]
          : when(rollCall.billKey !== null, "", "The status file of the bill it names is not stored here.")),
        "",
        `${upToNow.words} ${WHERE_FROM}`,
      ];
      return { text: lines.join("\n"), data };
    },
  },
  {
    name: "congress_member_votes",
    title: "Congress: one member's votes",
    description:
      "How one senator or representative voted, newest first, with each roll call as one plain sentence and a tally of all their votes that are stored. " +
      "Give the member's name or id, and the state as well when the name is a common one. " +
      "Copied from the House Clerk's and the Senate's published files, with no model involved and no audio. Each vote comes with the address of the chamber's file.",
    inputSchema: takes(
      {
        member: text("The member's name, such as DeGette or Michael Bennet, or their id from congress_members.", { minLength: 2, maxLength: 80 }),
        state: text("The member's state or territory, by its two letters or its name. Needed only when the name fits more than one member.", { minLength: 2, maxLength: 40 }),
        before: text("Only votes before this: a day such as 2026-12-01, or the `older` value from an earlier answer to go further back.", { minLength: 8, maxLength: 40 }),
        limit: whole("The most votes to return. 15 when left out, 30 at most.", { minimum: 1, maximum: 30 }),
      },
      ["member"],
    ),
    outputSchema: shape({
      currentThrough: through,
      member: shape({
        id: text("The member's id."),
        name: text("The member's name."),
        party: text("Their party's letter: D, R or I."),
        chamber: text("house or senate."),
        state: text("Their state or territory, as two letters."),
        district: { type: ["integer", "null"], description: "Their district, for a representative. 0 is a member at large." },
        seated: yesNo("True when their chamber's own list of its members has them now."),
        phone: textOrNull("Their office's phone."),
        office: textOrNull("Their office in Washington."),
        site: textOrNull("Their own website."),
      }),
      stored: whole("How many votes of theirs the tally counts: all that are stored, or the newest 1,500 when there are more."),
      tally: shape(
        { yea: whole("Yeas."), nay: whole("Nays."), present: whole("Times they answered present."), notVoting: whole("Times they did not vote."), other: whole("Votes printed as some other word.") },
        "All their stored votes, counted the way the chambers count them.",
      ),
      votes: list(
        shape({
          vote: text("Their vote: yea, nay, present, not-voting, or the printed word when it is something else."),
          key: rollCallFields.key,
          chamber: rollCallFields.chamber,
          date: rollCallFields.date,
          said: rollCallFields.said,
          result: rollCallFields.result,
          passed: rollCallFields.passed,
          sourceUrl: rollCallFields.sourceUrl,
        }),
        "Their votes, newest first.",
      ),
      older: textOrNull("Give this as `before` for the votes before these. Null when there are no more."),
    }),
    run: async (ctx, { member, state, before, limit = 15 }: { member: string; state?: string; before?: string; limit?: number }) => {
      const code = state === undefined ? null : stateOf(state);
      if (state !== undefined && code === null) return { failed: true, text: notAState(state) };
      const upTo = before === undefined ? undefined : momentOf(before);
      if (upTo === null) return { failed: true, text: NOT_A_DAY };
      const meant = await ctx.runQuery(internal.uscongress.who, { member, state: code ?? undefined });
      if (!meant.ok) return { failed: true, text: meant.problem };
      const [record, newest] = await Promise.all([ctx.runQuery(api.uscongress.record, { who: meant.who, before: upTo, limit }), ctx.runQuery(api.uscongress.newest, {})]);
      if (!record) return { failed: true, text: `No member of Congress has the id "${meant.who}" here.` };
      const upToNow = currentThrough(newest);
      const person = record.member;
      const votes = record.ballots.map(({ vote, rollCall }) => ({
        vote,
        key: rollCall.key,
        chamber: rollCall.chamber,
        date: rollCall.date,
        said: rollCall.said,
        result: rollCall.result,
        passed: rollCall.passed,
        sourceUrl: rollCall.sourceUrl,
      }));
      const older = record.ballots.length >= limit ? new Date(record.ballots[record.ballots.length - 1].at).toISOString() : null;
      const tally = { yea: meant.tally.yeas, nay: meant.tally.nays, present: meant.tally.present, notVoting: meant.tally.notVoting, other: meant.tally.other };
      const seat = person.chamber === "senate" ? `senator for ${STATES[person.state] ?? person.state}` : `representative for ${STATES[person.state] ?? person.state}${person.district === null ? "" : person.district === 0 ? ", at large" : `, district ${person.district}`}`;
      const lines = [
        `${person.name} (${person.party}), ${seat}${person.seated ? "" : ". Not on the list of sitting members now"}. Id ${person.who}.`,
        `${meant.capped ? `Their newest ${meant.votes} votes` : `${some(meant.votes, "vote")} stored`}: ${tally.yea} yea, ${tally.nay} nay, ${tally.present} present, ${tally.notVoting} not voting${tally.other > 0 ? `, ${tally.other} printed as some other word` : ""}.`,
        `${upToNow.words} ${WHERE_FROM}`,
        ...when(votes.length === 0, "", before ? "No vote of theirs is stored before then." : "No vote of theirs is stored."),
        ...votes.flatMap((one, at) => ["", `${at + 1}. ${one.date}, ${numbered(one)}: ${one.vote === "not-voting" ? "did not vote" : one.vote}. ${one.said}`, `   Key ${one.key}. ${fileOf(one)}`]),
        ...when(older !== null, "", `For the ones before these, call congress_member_votes again with before "${older}".`),
      ];
      return {
        text: lines.join("\n"),
        data: {
          currentThrough: upToNow.data,
          member: {
            id: person.who,
            name: person.name,
            party: person.party,
            chamber: person.chamber,
            state: person.state,
            district: person.district,
            seated: person.seated,
            phone: person.phone,
            office: person.office,
            site: person.site,
          },
          stored: meant.votes,
          tally,
          votes,
          older,
        },
      };
    },
  },
  {
    name: "congress_members",
    title: "Congress: who sits for a state",
    description:
      "The senators and representatives of one state or territory, with party, district, office in Washington, phone and website, and the id congress_member_votes takes. " +
      "Who is sitting, and each member's name, party, district, office and phone, come from the House Clerk's and the Senate's own lists of their members. " +
      "Websites and the day a term ends come from the public list that volunteers keep at github.com/unitedstates/congress-legislators. All three are read once a day. " +
      "Somebody whose votes are stored and who is no longer sitting is shown apart.",
    inputSchema: takes({ state: text("A state or territory, by its two letters or its name, such as CO or Colorado.", { minLength: 2, maxLength: 40 }) }, ["state"]),
    outputSchema: shape({
      state: text("The state or territory, as two letters."),
      name: text("Its name."),
      members: list(
        shape({
          id: text("The member's id. congress_member_votes takes it."),
          name: text("The member's name. For somebody no longer sitting it is the name the House's list gives for whoever left a seat, or else the name as a vote file printed it."),
          party: text("Their party's letter: D, R or I."),
          chamber: text("house or senate."),
          district: { type: ["integer", "null"], description: "Their district, for a representative the House's list names. 0 is a member at large." },
          phone: textOrNull("Their office's phone."),
          office: textOrNull("Their office in Washington."),
          site: textOrNull("Their own website."),
          termEnds: textOrNull("The day their term ends. For somebody the House's list says has left a seat, the day they left it."),
          seated: yesNo("True when their chamber's own list of its members has them now. False: votes of theirs are stored, and they are not sitting now."),
        }),
        "Senators first, then representatives by district, then anybody who is no longer sitting.",
      ),
      sourceUrl: text("The public list kept by volunteers, one of the three lists these details come from. The text names the two chambers' own lists."),
    }),
    run: async (ctx, { state }: { state: string }) => {
      const code = stateOf(state);
      if (code === null) return { failed: true, text: notAState(state) };
      const { members: rows, listUrl } = await ctx.runQuery(internal.uscongress.seats, { state: code });
      const members = rows.map((person) => ({
        id: person.who,
        name: person.name,
        party: person.party,
        chamber: person.chamber,
        district: person.district,
        phone: person.phone,
        office: person.office,
        site: person.site,
        termEnds: person.termEnds,
        seated: person.seated,
      }));
      const reached = (person: (typeof members)[number]) =>
        [person.phone ? `Phone ${person.phone}` : null, person.office, person.site, person.termEnds ? `Term ends ${person.termEnds}` : null, `Id ${person.id}`].filter(Boolean).join(". ");
      const sitting = members.filter((person) => person.seated);
      const senators = sitting.filter((person) => person.chamber === "senate");
      const representatives = sitting.filter((person) => person.chamber === "house");
      const gone = members.filter((person) => !person.seated);
      const lines = [
        `${STATES[code]} in Congress: ${some(senators.length, "senator")} and ${some(representatives.length, "representative")} on the list of sitting members.`,
        ...when(senators.length > 0, "", "Senators:"),
        ...senators.map((person) => `  ${person.name} (${person.party}). ${reached(person)}.`),
        ...when(representatives.length > 0, "", "Representatives:"),
        ...representatives.map((person) => `  ${person.district === null ? "" : person.district === 0 ? "At large: " : `District ${person.district}: `}${person.name} (${person.party}). ${reached(person)}.`),
        ...when(gone.length > 0, "", "Not on the list of sitting members now, though votes of theirs are stored:"),
        ...gone.map((person) => `  ${person.name} (${person.party}), ${person.chamber === "house" ? "House" : "Senate"}. Id ${person.id}.`),
        "",
        `Who is sitting, with name, district, office and phone, is from the House Clerk's and the Senate's own lists of their members: ${HOUSE_ROSTER} and ${SENATE_ROSTER}`,
        `Websites and term dates are from the public list kept by volunteers: ${listUrl}. All three are read once a day.`,
        "Call congress_member_votes with a name or an id for how one of them voted.",
      ];
      return { text: lines.join("\n"), data: { state: code, name: STATES[code], members, sourceUrl: listUrl } };
    },
  },
];
