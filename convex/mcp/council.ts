// The council tools: what an agent can ask about city councils. Each reads the record the pages read
// (poles.ts), and none can change it.
//
// The rule for every answer is the app's own: say only what is stored. A blank vote stays blank with
// its reason, a flagged flyer says it is flagged, a difference from the clerk's record is shown as one.
import { api, internal } from "../_generated/api";
import { motionBehind } from "../checks";
import type { FlyerView, TabView, Vote } from "../views";
import type { Json } from "./protocol";
import { cut, list, orNull, shape, some, takes, text, textOrNull, when, whole, yesNo, type Tool } from "./shapes";

const VOTES: Vote[] = ["aye", "no", "absent", "abstain", "excused", "recused"];
const voteOrNull = (description: string) => ({ type: ["string", "null"], enum: [...VOTES, null], description });

const result = shape(
  {
    word: text(
      "The stamp on the flyer, in the chair's own words where there were any: PASSED, FAILED, ADOPTED, ORDERED PUBLISHED, AMENDED. " +
        "When the vote was on a motion to put the item off or to turn it down, the stamp says what became of the item: CONTINUED, SCHEDULED, RESCHEDULED, POSTPONED, REFERRED, REJECTED, DENIED, " +
        "or the same with NOT in front when that motion lost. On such a decision an aye is a vote for that motion, not for the item: `motion` names it.",
    ),
    passed: yesNo("Whether the motion carried. For REJECTED this is true: the motion to reject carried, and the item did not pass."),
    motion: textOrNull("The motion the vote was on, when it was not on adopting the item: “to reject it”, “to continue it”. Null when the vote was on the item itself."),
    ayes: whole("Members heard voting aye."),
    noes: whole("Members heard voting no."),
    absent: whole("Members away: absent or excused."),
    abstain: whole("Members who sat the vote out: abstained or recused."),
    notMadeOut: whole("Answers that could not be made out. Their tabs are blank and they are in none of the counts."),
    announcedAyes: { type: ["integer", "null"], description: "The number of ayes the clerk read out, when one was read out." },
  },
  "How the vote came out.",
);

const decision = shape({
  id: text("The decision's id. get_tab takes it."),
  url: text("The flyer on the site, for a person to open and check."),
  headline: text(
    "The headline printed on the flyer: a model's words, or the clerk's own title cut short, or for items passed together a count written by code. " +
      "Code checked that every number in it is in the agenda, the item's own documents or the recording, and that it does not report the vote.",
  ),
  summary: textOrNull("What the item does, in plain words, as printed on the flyer. A model wrote it and code checked it the same way. Null when the flyer has none."),
  stage: textOrNull("Where the item is in its life, when the flyer says."),
  fileNumber: textOrNull("The clerk's file number. Null when there is none, or when several items were passed together."),
  together: orNull(
    shape(
      {
        count: whole("How many items were passed on the one roll call."),
        items: list(
          shape({ fileNumber: textOrNull("The clerk's file number."), title: text("The clerk's own title, cut at 120 characters and ending in … when it is longer.") }),
          "The items. get_meeting lists them all. find_decisions lists only the ones with the searched words.",
        ),
      },
      "Set when this flyer is several items passed on one roll call, such as a consent agenda. Null for a single item.",
    ),
  ),
  result,
  votes: shape(
    Object.fromEntries(VOTES.map((vote) => [vote, list({ type: "string" }, `Members whose vote is ${vote}.`)])),
    "Every member's vote, by last name. A member in none of these lists is in `blank`.",
  ),
  blank: list(
    shape({ member: text("The member."), why: textOrNull("Why nothing is claimed for them.") }),
    "Members whose tab is blank: a check failed, so no vote is claimed for them.",
  ),
  quoted: list({ type: "string" }, "Members whose tab carries their own words about the item. get_tab has the words and the audio."),
  flagged: yesNo("True when a reader has said something on this flyer is wrong. It stays up, marked, while someone looks."),
  clerkRecord: shape(
    {
      votesCompared: whole("How many of these votes were compared with the clerk's own record. 0 means none were."),
      differ: list(
        shape({ member: text("The member."), recording: voteOrNull("The vote read from the recording."), clerk: voteOrNull("The vote in the clerk's record.") }),
        "Votes where the recording and the clerk's record differ. Both are given: the app does not pick one.",
      ),
    },
    "The check against the clerk's own record of the vote, in cities that publish one.",
  ),
});

type Decision = ReturnType<typeof decisionOf>;

// ---- Words ----

/**
 * Of several items passed together, the ones somebody was searching for: those with every searched
 * word, or when no item has them all, those with any. A file number such as 26-1801 is two words.
 */
function sought<Item extends { fileNumber: string | null; title: string }>(items: Item[], words: string): Item[] {
  const wanted = words.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const has = (item: Item, word: string) => `${item.fileNumber ?? ""} ${item.title}`.toLowerCase().includes(word);
  const withAll = items.filter((item) => wanted.length > 0 && wanted.every((word) => has(item, word)));
  return withAll.length > 0 ? withAll : items.filter((item) => wanted.some((word) => has(item, word)));
}

/** What to call each member in a list: the last name, or the whole name where two members share one. */
function namer(tabs: TabView[]) {
  const shared = new Set(tabs.map((tab) => tab.lastName).filter((name, at, all) => all.indexOf(name) !== at));
  return (tab: TabView) => (shared.has(tab.lastName) ? tab.memberName : tab.lastName);
}

/** One flyer as an agent is given it. `words`: the words of a search, when it was found by one. */
function decisionOf(flyer: FlyerView, poleUrl: string, words?: string) {
  const name = namer(flyer.tabs);
  const blank = flyer.tabs.filter((tab) => tab.vote === null);
  const compared = flyer.tabs.filter((tab) => tab.checks.matchesClerk !== null);
  const items = words === undefined ? (flyer.together ?? []) : sought(flyer.together ?? [], words);
  const { word, passed, ayes, noes, absent, abstain } = flyer.outcome;
  return {
    id: flyer.id,
    url: `${poleUrl}#${flyer.id}`,
    headline: flyer.headline,
    summary: flyer.gist || null,
    stage: flyer.stage,
    // A flyer for several items has the first item's number on it, which would mislead here.
    fileNumber: flyer.together ? null : flyer.fileNumber,
    together: flyer.together
      ? { count: flyer.together.length, items: items.map(({ fileNumber, title }) => ({ fileNumber, title: cut(title, 120) })) }
      : null,
    result: { word, passed, motion: motionOf(word), ayes, noes, absent, abstain, notMadeOut: blank.length, announcedAyes: flyer.checks.announcedAyes },
    votes: Object.fromEntries(VOTES.map((vote) => [vote, flyer.tabs.filter((tab) => tab.vote === vote).map(name)])) as Record<Vote, string[]>,
    // The site prints a blank tab's note with its reason, so they are given together here too.
    blank: blank.map((tab) => ({ member: name(tab), why: [tab.note, tab.blankReason].filter(Boolean).join(" ") || null })),
    quoted: flyer.tabs.filter((tab) => tab.remark !== null).map(name),
    flagged: flyer.state === "flagged",
    clerkRecord: {
      votesCompared: compared.length,
      differ: compared
        .filter((tab) => tab.checks.matchesClerk === false)
        .map((tab) => ({ member: name(tab), recording: tab.vote, clerk: tab.clerkVote })),
    },
  };
}

/** The motion a vote was on, when it was not on adopting the item: "to reject it". Null for a vote on the item itself. */
const motionOf = (stamp: string) => {
  const verb = motionBehind(stamp);
  return verb === null ? null : `to ${verb} it`;
};

const resultInWords = ({ word, motion, ayes, noes, absent, abstain, notMadeOut, announcedAyes }: Decision["result"]) =>
  [
    `${word}: ${some(ayes, "aye")}, ${some(noes, "no", "noes")}`,
    absent > 0 ? `, ${absent} absent or excused` : "",
    abstain > 0 ? `, ${abstain} abstained or recused` : "",
    notMadeOut > 0 ? `, ${some(notMadeOut, "answer")} not made out` : "",
    announcedAyes !== null ? `. The clerk announced ${some(announcedAyes, "aye")}` : "",
    ".",
    // The stamp says what became of the item. The votes are on the motion that did it.
    motion !== null ? ` The vote was on a motion ${motion}: an aye is a vote for that motion, not for the item.` : "",
  ].join("");

/** A decision as lines of text, saying everything the data says. */
function decisionInWords(one: Decision): string[] {
  const lines = [`“${one.headline}”${one.fileNumber ? ` (File ${one.fileNumber})` : ""}`, `  ${resultInWords(one.result)}`];
  if (one.summary) lines.push(`  ${one.summary}`);
  if (one.stage) lines.push(`  Stage: ${one.stage}.`);
  if (one.together) {
    const { count, items } = one.together;
    const which = items.length === count ? ":" : items.length === 0 ? ". get_meeting lists them." : `. The ${items.length} with the searched words:`;
    lines.push(`  ${some(count, "item")} decided on this one roll call${which}`);
    for (const item of items) lines.push(`    ${item.fileNumber ?? "No file number"}: ${item.title}`);
  }
  const voted = VOTES.filter((vote) => one.votes[vote].length > 0).map((vote) => `${vote}: ${one.votes[vote].join(", ")}`);
  if (voted.length > 0) lines.push(`  Votes. ${voted.join(". ")}.`);
  for (const { member, why } of one.blank) lines.push(`  Blank, nothing is claimed for ${member}: ${why ?? "no reason is stored."}`);
  if (one.quoted.length > 0) lines.push(`  Their own words are on the tab of: ${one.quoted.join(", ")}.`);
  const { votesCompared, differ } = one.clerkRecord;
  if (votesCompared === 0) lines.push("  Not compared with a clerk's record.");
  else if (differ.length === 0) lines.push(`  Clerk's record: ${some(votesCompared, "vote")} compared, none differ.`);
  else {
    const each = differ.map(({ member, recording, clerk }) => `${member} (recording: ${recording}, clerk's record: ${clerk})`);
    lines.push(`  Clerk's record: ${some(votesCompared, "vote")} compared. They differ for ${each.join("; ")}.`);
  }
  if (one.flagged) lines.push(`  ${FLAGGED}`);
  lines.push(`  Decision id: ${one.id}. Flyer: ${one.url}`);
  return lines;
}

/** What a flagged flyer is, in the words of the rules that run it (flyers.ts). */
const FLAGGED = "Flagged: a reader says something on this flyer is wrong. It stays up, marked, while someone looks.";

/** The roll-call moment in a sentence or two. Either part can be missing: a name nobody called, an answer with no word in it. */
type Remark = NonNullable<TabView["remark"]>;

/** The words of a quote from one position, as they are printed. */
const printedAt = (remark: Remark, at: number, words: number) =>
  remark.words
    .slice(at, at + words)
    .map((word) => word.w)
    .join(" ");

/**
 * What a second speech model made of a quote: every place it differs, as the quote's own words there
 * and what it wrote instead, with whether the site marks the place.
 */
function heardAgainOf(remark: Remark | null) {
  if (!remark?.heardAgain) return null;
  const { differences, apart } = remark.heardAgain;
  return {
    same: !apart && differences.length === 0,
    apart,
    differences: differences.map(({ at, words, heard, marked }) => ({ at, printed: printedAt(remark, at, words), heard, marked })),
  };
}

/**
 * The same in sentences. Neither hearing is called the right one. A difference the site marks gets a
 * sentence of its own. The smaller ones, which it keeps and does not mark, are given together.
 */
function heardAgainInWords(remark: Remark | null): string[] {
  const second = heardAgainOf(remark);
  if (!remark || !second) return ["No second speech model has heard these words yet."];
  if (second.apart) return ["A second speech model wrote this passage differently, in too many places to set side by side. Neither is picked: the audio is the record."];
  if (second.same) return ["A second speech model wrote the same words."];
  const marked = second.differences.filter((one) => one.marked);
  const smaller = second.differences.filter((one) => !one.marked);
  return [
    ...marked.map(({ at, printed, heard }) => {
      if (printed === "") return `After “${printedAt(remark, at - 1, 1)}”, a second speech model also wrote “${heard}”.`;
      return heard === "" ? `A second speech model wrote nothing for “${printed}”.` : `Where these words have “${printed}”, a second speech model wrote “${heard}”.`;
    }),
    ...when(marked.length === 0, "A second speech model wrote no different word of substance."),
    ...when(
      smaller.length > 0,
      `Smaller differences are kept and not marked on the site (a word said twice, a false start, a small word such as “a” for “an”): ${smaller
        .map(({ at, printed, heard }) => (printed === "" ? `“${heard}” also written after “${printedAt(remark, at - 1, 1)}”` : heard === "" ? `nothing written for “${printed}”` : `“${heard}” written for “${printed}”`))
        .join("; ")}.`,
    ),
    ...when(marked.length > 0, "The words given are the first model's. Neither is picked: the audio is the record."),
  ];
}

function momentInWords({ heard, calledAs, saidBy }: { heard: string; calledAs: string; saidBy: string }): string {
  const called = calledAs ? `In the roll call the clerk called “${calledAs}”. ` : "";
  const answered = heard ? `${calledAs ? "The answer" : "What was said"}, as a speech model wrote it: “${heard}”` : "No word of an answer was made out.";
  return `${called}${answered}${saidBy === "clerk" ? " The clerk said it for them." : ""}`;
}

/** How a vote was settled, as the reader's rules put it. */
const SETTLED: Record<NonNullable<TabView["settledBy"]>, string> = {
  heard: "Heard: the member's answer, right after the clerk called their name.",
  count: "Count: the answer was not clear, and only this vote makes the count the clerk announced.",
  exception: "Exception: the member, or the clerk for them, said they vote differently on this item.",
  "not-called": "Not called: the clerk did not call this member in the roll call, so they were away.",
  "not-called-again": "Not called again: the clerk called this member and no answer came. The count the clerk announced is complete without them, and the clerk did not call them in any later roll call of the meeting, so they were away.",
};

// ---- The tools ----

export const COUNCIL: Tool[] = [
  {
    name: "list_poles",
    title: "List the cities and their meetings",
    description:
      "Start here. Take One is a public record of how city council members voted, read from the official recordings of council meetings. " +
      "Each city council has one pole. A meeting's decisions hang on it as flyers, and each flyer has one tab per member with that member's vote. " +
      "Returns every city with a pole and its meetings: key, date and number of decisions. Give a meeting's key to get_meeting.",
    inputSchema: takes({}),
    outputSchema: shape({
      poles: list(
        shape({
          city: text("The city's id. get_member_votes takes it."),
          name: text("The city's name."),
          state: text("The state, as two letters."),
          meetings: list(
            shape({
              key: text("The meeting's key. get_meeting takes it."),
              date: text("The day of the meeting, as YYYY-MM-DD."),
              title: text("What the clerk calls the meeting."),
              decisions: whole("How many decisions are on the pole from this meeting. A meeting still being put up is not counted until it is finished: get_meeting has the ones up so far."),
              status: text("posted: the whole meeting is up. listening, reading, writing or cutting: it is being put up now, and only some decisions are there yet."),
              lead: orNull(
                shape(
                  { headline: text("Its headline."), result: text("The stamp on it."), ayes: whole("Ayes."), noes: whole("Noes.") },
                  "The decision at the top of the pole: the most divided vote of the meeting. Null when there is none.",
                ),
              ),
              url: text("The meeting on the site."),
            }),
            "The city's meetings, newest first.",
          ),
        }),
        "One pole per city council.",
      ),
    }),
    run: async (ctx, _args, site) => {
      const street = await ctx.runQuery(api.poles.street, {});
      const poles: { city: string; name: string; state: string; meetings: Json[] }[] = [];
      const lines: string[] = [];
      for (const meeting of street) {
        let pole = poles.find((one) => one.city === meeting.city.slug);
        if (!pole) poles.push((pole = { city: meeting.city.slug, name: meeting.city.name, state: meeting.city.state, meetings: [] }));
        const { lead } = meeting;
        const url = `${site}/pole/${meeting.key}`;
        pole.meetings.push({
          key: meeting.key,
          date: meeting.date,
          title: meeting.title,
          decisions: meeting.flyers,
          status: meeting.stage,
          lead: lead ? { headline: lead.headline, result: lead.outcomeWord, ayes: lead.ayes, noes: lead.noes } : null,
          url,
        });
      }
      for (const pole of poles) {
        lines.push("", `${pole.name}, ${pole.state} (city: ${pole.city})`);
        for (const meeting of street.filter((one) => one.city.slug === pole.city)) {
          const holds = meeting.stage === "posted" ? `${some(meeting.flyers, "decision")}.` : `still going up (${meeting.stage}), so not counted yet. get_meeting has the decisions up so far.`;
          lines.push(`  ${meeting.date} ${meeting.title}: ${holds} Meeting key: ${meeting.key}. ${site}/pole/${meeting.key}`);
          if (meeting.lead) lines.push(`    At the top: “${meeting.lead.headline}”, ${meeting.lead.outcomeWord}, ${some(meeting.lead.ayes, "aye")} to ${some(meeting.lead.noes, "no", "noes")}.`);
        }
      }
      const opening =
        poles.length === 0
          ? "No meeting is on a pole yet."
          : `${some(poles.length, "city council has a pole", "city councils have a pole")}. Call get_meeting with a meeting key for its decisions and how each member voted.`;
      return { text: [opening, ...lines].join("\n"), data: { poles } };
    },
  },
  {
    name: "get_meeting",
    title: "One meeting's decisions and votes",
    description:
      "One council meeting as it hangs on its city's pole: every decision with its headline, what it does, the result with the count, and how each member voted. " +
      "Decisions come in the order they hang: the most divided votes first, items passed together last. " +
      "A blank vote says why it is blank. Each decision says how many votes were compared with the clerk's own record and which differ. " +
      "Decisions that failed a check or were taken down are listed apart, with the reasons. Votes were read from the roll call by code, never decided by a model.",
    inputSchema: takes({ key: text("The meeting's key from list_poles, such as denver-13100.", { minLength: 1, maxLength: 80 }) }, ["key"]),
    outputSchema: shape({
      meeting: shape({
        key: text("The meeting's key."),
        city: text("The city."),
        cityId: text("The city's id. get_member_votes takes it."),
        council: text("What the council is called."),
        seats: whole("How many members were seated on the council on the day of the meeting."),
        date: text("The day of the meeting, as YYYY-MM-DD."),
        title: text("What the clerk calls the meeting."),
        status: text("posted: the whole meeting is up. Anything else: it is being put up now, and only some decisions are here yet."),
        url: text("The meeting on the site."),
        clerkRecordUrl: text("The clerk's own page for this meeting, where its files are listed."),
        recordingUrl: textOrNull("The official recording."),
      }),
      members: list(shape({ id: text("The member's id."), name: text("The member's name.") }), "The council's members on the day of the meeting. get_tab and get_member_votes take an id or a name."),
      decisions: list(decision, "The decisions on the pole, in the order they hang."),
      offThePole: list(
        shape({ fileNumber: textOrNull("The clerk's file number."), title: text("Its headline."), reasons: list({ type: "string" }, "Why it is not up.") }),
        "Decisions that failed a check, or were taken down after the clerk's record said otherwise. Nothing is claimed about them.",
      ),
      clerkRecord: shape({
        decisionsCompared: whole("Decisions with at least one vote compared with the clerk's own record."),
        votesCompared: whole("Votes compared."),
        votesThatDiffer: whole("Votes where the recording and the clerk's record differ."),
      }),
    }),
    run: async (ctx, { key }: { key: string }, site) => {
      const pole = await ctx.runQuery(api.poles.pole, { key: key.trim() });
      if (!pole) return { failed: true, text: `No meeting with the key "${key}" is on a pole. Call list_poles for the keys of the meetings that are.` };
      const { city, meeting } = pole;
      const url = `${site}/pole/${meeting.key}`;
      const decisions = pole.flyers.map((flyer) => decisionOf(flyer, url));
      const compared = decisions.filter((one) => one.clerkRecord.votesCompared > 0);
      const clerkRecord = {
        decisionsCompared: compared.length,
        votesCompared: compared.reduce((sum, one) => sum + one.clerkRecord.votesCompared, 0),
        votesThatDiffer: compared.reduce((sum, one) => sum + one.clerkRecord.differ.length, 0),
      };
      const offThePole = pole.held.map(({ fileNumber, title, reasons }) => ({ fileNumber, title, reasons }));
      const lines = [
        `${city.name} ${city.body}, ${meeting.date} (${meeting.title}). ${some(decisions.length, "decision")} on the pole, the most divided first.`,
        ...when(pole.stage !== "posted", `Still going up (${pole.stage}): only some decisions are here yet.`),
        `The meeting on the site: ${url}`,
        `The clerk's page for the meeting: ${meeting.sourceUrl}`,
        ...when(meeting.playerUrl !== "", `The official recording: ${meeting.playerUrl}`),
        clerkRecord.decisionsCompared === 0
          ? "No vote of this meeting has been compared with a clerk's record."
          : `Compared with the clerk's own record: ${clerkRecord.decisionsCompared} of ${some(decisions.length, "decision")}, ${some(clerkRecord.votesCompared, "vote")}, ${clerkRecord.votesThatDiffer} ${clerkRecord.votesThatDiffer === 1 ? "differs" : "differ"}.`,
        ...decisions.flatMap((one, at) => ["", `${at + 1}. ${decisionInWords(one).join("\n")}`]),
        ...when(offThePole.length > 0, "", "Not on the pole. Nothing is claimed about these:"),
        ...offThePole.map(({ fileNumber, title, reasons }) => `  “${title}”${fileNumber ? ` (File ${fileNumber})` : ""}: ${reasons.join(" ")}`),
        "",
        "Call get_tab with a decision id and a member for that member's vote, their words and the audio.",
      ];
      return {
        text: lines.join("\n"),
        data: {
          meeting: {
            key: meeting.key,
            city: city.name,
            cityId: city.slug,
            council: city.body,
            seats: city.seats,
            date: meeting.date,
            title: meeting.title,
            status: pole.stage,
            url,
            clerkRecordUrl: meeting.sourceUrl,
            recordingUrl: meeting.playerUrl || null,
          },
          members: pole.members.map(({ id, name }) => ({ id, name })),
          decisions,
          offThePole,
          clerkRecord,
        },
      };
    },
  },
  {
    name: "find_decisions",
    title: "Find decisions by their words",
    description:
      "Searches the words printed on every decision on every pole: its headline, what it does, and the clerk's own titles and file numbers. " +
      "Give plain words such as “police overtime”, or a file number. It matches the words themselves, not their meaning, and the last word also matches the start of a longer word. No model is involved. " +
      "Returns the matching decisions with the meeting each is from, the result with the count, and how each member voted.",
    inputSchema: takes(
      {
        query: text("The words to look for, between 2 and 80 characters.", { minLength: 2, maxLength: 80 }),
        limit: whole("The most decisions to return. 5 when left out, 10 at most.", { minimum: 1, maximum: 10 }),
      },
      ["query"],
    ),
    outputSchema: shape({
      query: text("The words that were looked for."),
      decisions: list(
        {
          ...decision,
          properties: {
            meeting: shape({
              key: text("The meeting's key. get_meeting takes it."),
              city: text("The city."),
              council: text("What the council is called."),
              date: text("The day of the meeting, as YYYY-MM-DD."),
              clerkRecordUrl: text("The clerk's own page for the meeting, where its files are listed."),
            }),
            ...decision.properties,
          },
          required: ["meeting", ...decision.required],
        },
        "The matching decisions, best match first. Empty when nothing matches.",
      ),
    }),
    run: async (ctx, { query, limit = 5 }: { query: string; limit?: number }, site) => {
      const words = query.trim();
      const hung = await ctx.runQuery(internal.poles.found, { text: words, limit });
      const decisions = hung.map(({ city, meeting, flyer }) => ({
        meeting: { key: meeting.key, city: city.name, council: city.body, date: meeting.date, clerkRecordUrl: meeting.sourceUrl },
        ...decisionOf(flyer, `${site}/pole/${meeting.key}`, words),
      }));
      const lines =
        decisions.length === 0
          ? [`No decision on any pole has the words “${words}”. The search looks for the words themselves, so try fewer or other words, or read a meeting with list_poles and get_meeting.`]
          : [
              `${some(decisions.length, "decision has", "decisions have")} the words “${words}”.`,
              ...decisions.flatMap((one, at) => [
                "",
                `${at + 1}. ${one.meeting.city} ${one.meeting.council}, ${one.meeting.date} (meeting key ${one.meeting.key})`,
                ...decisionInWords(one).map((line) => `   ${line}`),
                `     The clerk's page for the meeting: ${one.meeting.clerkRecordUrl}`,
              ]),
            ];
      return { text: lines.join("\n"), data: { query: words, decisions } };
    },
  },
  {
    name: "get_member_votes",
    title: "One member's votes",
    description:
      "How one council member voted on every decision on their city's pole, across its finished meetings, newest first, with what they said about an item where their own words are on the tab. " +
      "Give the city (from list_poles) and the member's name or id. A blank vote says why it is blank, and a vote that differs from the clerk's own record says what the clerk's record has.",
    inputSchema: takes(
      {
        city: text("The city's id or name, such as denver.", { minLength: 1, maxLength: 80 }),
        member: text("The member's id, last name or whole name, such as Gilmore.", { minLength: 1, maxLength: 80 }),
        limit: whole("The most votes to return. 30 when left out, 60 at most.", { minimum: 1, maximum: 60 }),
      },
      ["city", "member"],
    ),
    outputSchema: shape({
      member: shape({ id: text("The member's id."), name: text("The member's name."), city: text("The city."), council: text("What the council is called.") }),
      meetings: whole("How many finished meetings of this council are on the pole."),
      total: whole("How many decisions on the pole have a tab for this member. `votes` may hold fewer."),
      tally: shape(
        Object.fromEntries([...VOTES, "blank"].map((vote) => [vote, whole(`Tabs that are ${vote}.`)])),
        "Their votes counted, over every decision on the pole. blank: no vote is claimed.",
      ),
      votes: list(
        shape({
          decision: text("The decision's id."),
          headline: text("The headline on the flyer."),
          meeting: text("The meeting's key."),
          date: text("The day of the meeting, as YYYY-MM-DD."),
          result: text("The stamp on the flyer."),
          motion: textOrNull("The motion the vote was on, when it was not on adopting the item: “to reject it”, “to continue it”. Their vote is then a vote on that motion. Null when the vote was on the item itself."),
          ayes: whole("Ayes on the decision."),
          noes: whole("Noes on the decision."),
          vote: voteOrNull("Their vote. Null: the tab is blank and no vote is claimed."),
          blank: textOrNull("Why the tab is blank, when it is."),
          said: textOrNull("What they said about the item, word for word as a speech model heard it, when their words are on the tab."),
          clerkDiffers: voteOrNull("What the clerk's own record has, when it differs from the vote read from the recording. Null otherwise."),
          tab: text("The tab's id. get_tab takes it."),
          url: text("The tab's share page, where a person can hear it."),
        }),
        "Their votes, newest meeting first.",
      ),
    }),
    run: async (ctx, { city, member, limit = 30 }: { city: string; member: string; limit?: number }, site) => {
      const found = await ctx.runQuery(internal.poles.memberTabs, { city, member, limit });
      if (!found.ok) return { failed: true, text: found.problem };
      const votes = found.rows.map((row) => ({
        decision: row.flyerId,
        headline: row.headline,
        meeting: row.key,
        date: row.date,
        result: row.outcome.word,
        motion: motionOf(row.outcome.word),
        ayes: row.outcome.ayes,
        noes: row.outcome.noes,
        vote: row.vote,
        blank: row.vote === null ? row.blankReason : null,
        said: row.said,
        clerkDiffers: row.matchesClerk === false ? row.clerkVote : null,
        tab: row.tabId,
        url: `${site}/t/${row.tabId}`,
      }));
      const counted = [...VOTES, "blank" as const].filter((vote) => found.tally[vote] > 0).map((vote) => `${found.tally[vote]} ${vote}`);
      const lines = [
        `${found.member.name}, ${found.city.name} ${found.city.body}: ${some(found.total, "decision")} on the pole from ${some(found.meetings, "finished meeting")}.`,
        ...when(counted.length > 0, `In all: ${counted.join(", ")}.`),
        ...when(votes.length < found.total, `The first ${votes.length} are below. Ask for more with "limit".`),
        ...votes.flatMap((one) => [
          "",
          `${one.date} “${one.headline}” (${one.result}, ${some(one.ayes, "aye")} to ${some(one.noes, "no", "noes")}): ${
            one.vote === null ? `blank, nothing is claimed. ${one.blank ?? "No reason is stored."}` : `${one.vote}${one.motion !== null ? `, on the motion ${one.motion}` : ""}`
          }`,
          ...when(one.clerkDiffers !== null, `  The clerk's own record has ${one.clerkDiffers}. Both are shown: the app does not pick one.`),
          ...when(one.said !== null, `  Their words, as a speech model heard them: “${one.said}”`),
          `  Tab: ${one.url}`,
        ]),
      ];
      return {
        text: lines.join("\n"),
        data: { member: { ...found.member, city: found.city.name, council: found.city.body }, meetings: found.meetings, total: found.total, tally: found.tally, votes },
      };
    },
  },
  {
    name: "get_tab",
    title: "One member's vote on one decision",
    description:
      "One tab: one member's vote on one decision, with everything behind it. The vote, how it was settled (heard in the roll call, by the clerk's announced count, and so on), " +
      "what the member said about the item word for word, the audio clip cut from the official recording, the same moment in the full recording, and a share page for a person to open. " +
      "Give either a tab id, or a decision id and the member's name or id. The printed words are one speech model's hearing and a word can be wrong. " +
      "A second model hears each quote, and `quoteHeardAgain` gives every place where it wrote something else, each saying whether it is a word of substance, which the site marks. Neither is picked: the audio is the record.",
    inputSchema: takes({
      tab: text("A tab's id, from get_member_votes or the end of a share link.", { minLength: 1, maxLength: 80 }),
      decision: text("A decision's id, from get_meeting or find_decisions. Give it together with `member`.", { minLength: 1, maxLength: 80 }),
      member: text("The member's id, last name or whole name. Give it together with `decision`.", { minLength: 1, maxLength: 80 }),
    }),
    outputSchema: shape({
      tab: text("The tab's id."),
      member: shape({ id: text("The member's id."), name: text("The member's name."), city: text("The city."), council: text("What the council is called.") }),
      meeting: shape({
        key: text("The meeting's key."),
        date: text("The day of the meeting, as YYYY-MM-DD."),
        title: text("What the clerk calls the meeting."),
        clerkRecordUrl: text("The clerk's own page for the meeting, where its files are listed."),
      }),
      decision: shape({
        id: text("The decision's id."),
        headline: text("The headline on the flyer."),
        summary: textOrNull("What the item does, as printed on the flyer."),
        fileNumber: textOrNull("The clerk's file number. Null when several items were passed together."),
        clerkTitle: textOrNull("The clerk's own title for the item, cut at 300 characters and ending in … when it is longer. Null when several items were passed together."),
        result,
        flagged: yesNo("True when a reader has said something on this flyer is wrong."),
        url: text("The flyer on the site."),
      }),
      vote: voteOrNull("The member's vote. Null: the tab is blank and no vote is claimed."),
      blank: textOrNull("Why the tab is blank, when it is."),
      settledBy: { type: ["string", "null"], enum: ["heard", "count", "exception", "not-called", "not-called-again", null], description: "How the vote was settled. `settled` says it in a sentence." },
      settled: textOrNull("How the vote was settled, in a sentence."),
      answer: orNull(
        shape(
          { heard: text("What was heard, as a speech model wrote it."), calledAs: text("The name as the clerk called it."), saidBy: text("member, or clerk when the clerk said the vote for them.") },
          "The roll-call moment. Null when there is none, such as a member who was not called, and null on a blank tab, which claims nothing.",
        ),
      ),
      quote: textOrNull("What the member said about the item, word for word as a speech model heard it. Null when no words are on the tab."),
      quoteHeardAgain: orNull(
        shape(
          {
            same: yesNo("True when the second model wrote the same words, with no difference of any size."),
            apart: yesNo("True when more than a third of the words differ in a way the site marks, or more than four places do. No single word is then pointed at, and `differences` is empty."),
            differences: list(
              shape({
                at: whole("Which word of the quote it starts at, counting the first word as 0."),
                printed: text("The word or words of the quote there. Empty when the second model wrote something between two words of the quote, just before this one."),
                heard: text("What the second model wrote there, without its fillers and stumbles. Empty when it wrote nothing for those words."),
                marked: yesNo(
                  "True when a word of substance differs, which is when the site marks the place on the tab. False for a smaller difference, kept and not marked: " +
                    "a word or phrase said twice, a false start, or small words only, such as “a” for “an”.",
                ),
              }),
              "Every place where the second model wrote something other than the quote, in order, marked on the site or not.",
            ),
          },
          "What a second speech model made of the same seconds as the quote, compared with it by code. The quote stays the first model's words and nothing in it is replaced. " +
            "Null when there is no quote, or no second model has heard it yet.",
        ),
      ),
      audio: orNull(shape({ url: text("The clip's address, an MP3."), seconds: { type: "number", description: "How long it runs." } }, "The clip cut from the official recording: their words when there are any, then their answer in the roll call. Null when there is nothing to play.")),
      listenUrl: text("The same moment in the full official recording."),
      shareUrl: text("The tab's own page, for a person to open, hear and pass on."),
      clerk: shape(
        {
          vote: voteOrNull("What the clerk's own record has for this member. Null when it was not compared, and on a blank tab, which is never filled from the clerk's record."),
          agrees: { type: ["boolean", "null"], description: "Whether it agrees with the vote read from the recording. Null when there is nothing to compare." },
        },
        "The clerk's own record, in cities that publish one.",
      ),
      note: textOrNull("Set when two speech models heard this answer two ways: what each wrote."),
    }),
    run: async (ctx, { tab, decision, member }: { tab?: string; decision?: string; member?: string }, site) => {
      if (!tab && !(decision && member)) {
        return { failed: true, text: 'get_tab needs either "tab" (a tab id), or both "decision" (a decision id) and "member" (a member\'s name or id).' };
      }
      const found = await ctx.runQuery(internal.poles.tabFor, tab ? { tab: tab.trim() } : { flyer: decision?.trim(), member });
      if (!found.ok) return { failed: true, text: found.problem };
      const { page, flagged, together } = found;
      const { tab: one, flyer, city, meeting } = page;
      const notMadeOut = Math.max(0, city.seats - flyer.outcome.ayes - flyer.outcome.noes - flyer.outcome.absent - flyer.outcome.abstain);
      const data = {
        tab: one.id,
        member: { id: one.memberId, name: one.memberName, city: city.name, council: city.body },
        meeting: { key: meeting.key, date: meeting.date, title: meeting.title, clerkRecordUrl: meeting.sourceUrl },
        decision: {
          id: flyer.id,
          headline: flyer.headline,
          summary: flyer.gist || null,
          fileNumber: together ? null : flyer.fileNumber,
          clerkTitle: together ? null : cut(found.officialTitle, 300),
          result: { ...flyer.outcome, motion: motionOf(flyer.outcome.word), notMadeOut, announcedAyes: found.announcedAyes },
          flagged,
          url: `${site}/pole/${meeting.key}#${flyer.id}`,
        },
        vote: one.vote,
        blank: one.vote === null ? one.blankReason : null,
        settledBy: one.settledBy,
        settled: one.settledBy ? SETTLED[one.settledBy] : null,
        // A blank tab claims nothing, so what a speech model wrote down for the answer is not passed on.
        answer: one.answer && one.vote !== null ? { heard: one.answer.heard, calledAs: one.answer.calledAs, saidBy: one.answer.saidBy } : null,
        quote: one.remark?.text ?? null,
        quoteHeardAgain: heardAgainOf(one.remark),
        audio: one.clipUrl ? { url: one.clipUrl, seconds: Math.round(one.clipMs / 100) / 10 } : null,
        listenUrl: one.listenUrl,
        shareUrl: `${site}/t/${one.id}`,
        // The site does not fill a blank tab from the clerk's record, which is the answer key, so neither does this.
        clerk: { vote: one.vote === null ? null : one.clerkVote, agrees: one.checks.matchesClerk },
        note: one.note,
      };
      const { answer, audio, quote } = data;
      const lines = [
        `${one.memberName}, ${city.name} ${city.body}, ${meeting.date}.`,
        `Decision: “${flyer.headline}”${data.decision.fileNumber ? ` (File ${data.decision.fileNumber})` : ""}. ${resultInWords(data.decision.result)}`,
        ...when(data.decision.clerkTitle !== null, `The clerk's title: ${data.decision.clerkTitle}`),
        ...when(flagged, FLAGGED),
        one.vote === null
          ? `Vote: blank. Nothing is claimed for this member. ${data.blank ?? "No reason is stored."}`
          : `Vote: ${one.vote}${data.decision.result.motion !== null ? `, on the motion ${data.decision.result.motion}` : ""}.`,
        ...when(data.settled !== null, `How it was settled. ${data.settled}`),
        ...(answer ? [momentInWords(answer)] : []),
        ...when(one.note !== null, `${one.note}`),
        ...when(quote !== null, `Their words, as a speech model heard them: “${quote}”`),
        ...when(quote !== null, ...heardAgainInWords(one.remark)),
        audio ? `Audio clip, ${audio.seconds} seconds, cut from the official recording: ${audio.url}` : "There is no audio clip for this tab.",
        `The same moment in the full recording: ${one.listenUrl}`,
        data.clerk.vote === null
          ? `Not compared with a clerk's record${one.vote === null ? ": a blank tab has nothing to compare" : ""}.`
          : `The clerk's own record has ${data.clerk.vote}${data.clerk.agrees ? ", which agrees." : ", which differs. Both are shown: the app does not pick one."}`,
        `Share page: ${data.shareUrl}`,
        `The flyer: ${data.decision.url}`,
        `The clerk's page for the meeting: ${meeting.sourceUrl}`,
      ];
      return { text: lines.join("\n"), data };
    },
  },
];
