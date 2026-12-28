// A motion that notes a vote on an item without settling whose it is: "noting nos on item 4.2 from
// Councilmember Frost" (more than one no, one name), "noting a no vote on item 4.5" (no name). The
// doubt is about that item, so that item alone is left blank, for every member, and the rest of the
// roll call is decided as if the note were not there. Anything read less far than that still stops
// the whole roll call.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { checkLinkProposal, readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Reading, Word } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";

const roster: Member[] = ["Abel", "Boone", "Castro", "Dunn", "Ellis", "Frost"].map((name) => ({ id: name.toLowerCase(), name: `Robin ${name}`, lastName: name }));
const everyone = roster.map((member) => member.id);

const agenda: AgendaLine[] = [
  { id: "h4", order: 1, agendaNumber: "4", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  { id: "guards", order: 2, agendaNumber: "4.1", fileNumber: "41-0201", title: "A resolution awarding a contract for school crossing guards", matterType: "Resolution" },
  { id: "launch", order: 3, agendaNumber: "4.2", fileNumber: "41-0202", title: "A resolution setting fees for the municipal boat launch", matterType: "Resolution" },
  { id: "alley", order: 4, agendaNumber: "4.3", fileNumber: "41-0203", title: "An ordinance vacating the alley behind Juniper Street", matterType: "Ordinance" },
  { id: "benches", order: 5, agendaNumber: "4.4", fileNumber: "41-0204", title: "A resolution accepting a donation of park benches", matterType: "Resolution" },
  { id: "towing", order: 6, agendaNumber: "4.5", fileNumber: "41-0205", title: "A resolution renewing the contract for vehicle towing", matterType: "Resolution" },
  { id: "h7", order: 7, agendaNumber: "7", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "trees", order: 8, agendaNumber: "7.1", fileNumber: "41-0260", title: "An ordinance adopting a tree protection plan", matterType: "Ordinance" },
];

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

const consentRead =
  "We are now moving to item 4, the consent calendar. Item 4.1, a resolution awarding a contract for school crossing guards. Item 4.2, a resolution setting fees for the municipal boat launch. Item 4.3, an ordinance vacating the alley behind Juniper Street. Item 4.4, a resolution accepting a donation of park benches. Item 4.5, a resolution renewing the contract for vehicle towing. Are there any speakers? Seeing none.";
const motion = "There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve the consent calendar,";
const allAye = "Councilmember Abel? Aye. Councilmember Boone? Aye. Councilmember Castro? Aye. Councilmember Dunn? Aye. Councilmember Ellis? Aye. Councilmember Frost? Aye.";
const castroExcused = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro is excused.");

/** The consent calendar read out, the motion with `note` in it, the roll call, and what is announced. */
function consent(note: string, calls = allAye, announced = "Motion passes with a vote of 6 ayes."): { words: Word[]; reading: Reading } {
  const words = say(`${consentRead} ${motion} ${note} ${calls} ${announced}`);
  return { words, reading: readMeeting(words, roster, agenda) };
}

const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));

describe("a note that names its item and not, for certain, its members", () => {
  it("blanks only that item when a plural is followed by one name, and still reads the other note", () => {
    const { reading } = consent("noting abstentions on item 4.2 from Councilmember Frost and a no on item 4.4 from Councilmembers Dunn and Ellis.", castroExcused, "Motion passes with a vote of 5 ayes, 1 excused.");
    expect(reading.unlinked).toEqual([]);
    expect(reading.rollCalls[0].unreadNotes).toBeUndefined();
    expect(reading.rollCalls[0].partialNotes).toMatchObject([{ answer: "abstain", refs: ["4.2"], why: "one-name-for-several" }]);
    expect(files(reading)).toEqual([["41-0202"], ["41-0204"], ["41-0201", "41-0203", "41-0205"]]);
    const [launch, benches, rest] = reading.decisions;

    // The boat launch: it passed with the motion, and nobody's vote on it is stated. Not Frost's, whom
    // the note names; not an aye from anyone's answer; not Castro's "excused" either.
    expect(launch).toMatchObject({ kind: "decision", motion: "passage", result: "passed", resultWords: "Motion passes", announcedAyes: null });
    expect(votersOf(launch, null)).toEqual(everyone);
    expect(launch.tally).toEqual({ ayes: 0, noes: 0, abstain: 0, excused: 0, absent: 0, blank: 6 });
    expect(launch.checks.everyoneAccountedFor).toBe(true);
    for (const vote of launch.votes) {
      expect(vote.blankReason).toMatch(/^More than one vote of “abstain” was noted on this item and one name could be read, so it is not known whose they are: “abstentions on item 4\.2 from Councilmember Frost”\. Listen at 0:00:\d\d\.$/);
      expect(vote.settledBy).toBeNull();
      expect(vote.exceptionEvidence).toBeNull();
    }

    // The benches: the note that could be read is applied as before.
    expect(benches.result).toBe("passed");
    expect(votersOf(benches, "no")).toEqual(["dunn", "ellis"]);
    expect(votersOf(benches, "aye")).toEqual(["abel", "boone", "frost"]);
    expect(votersOf(benches, "excused")).toEqual(["castro"]);

    // Everything else: as answered, checked against the count.
    expect(rest).toMatchObject({ kind: "together", result: "passed", announcedAyes: 5 });
    expect(votersOf(rest, "aye")).toEqual(["abel", "boone", "dunn", "ellis", "frost"]);
    expect(votersOf(rest, "excused")).toEqual(["castro"]);
    expect(rest.checks.matchesAnnouncement).toBe(true);
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("in words that do not settle whose it is: “abstentions on item 4.2 from Councilmember Frost”"))).toBe(true);
  });

  it("blanks only its items when no member is named", () => {
    const { reading } = consent("noting a no vote on items 4.2 and 4.5.");
    expect(reading.unlinked).toEqual([]);
    expect(reading.rollCalls[0].partialNotes).toMatchObject([{ answer: "no", refs: ["4.2", "4.5"], why: "no-name" }]);
    expect(files(reading)).toEqual([["41-0202"], ["41-0205"], ["41-0201", "41-0203", "41-0204"]]);
    const [launch, towing, rest] = reading.decisions;
    for (const blanked of [launch, towing]) {
      expect(blanked.result).toBe("passed");
      expect(votersOf(blanked, null)).toEqual(everyone);
      expect(blanked.votes[0].blankReason).toMatch(/^A vote of “no” was noted on this item with no name that could be read: “no vote on items 4\.2 and 4\.5”\. Listen at 0:00:\d\d\.$/);
    }
    expect(votersOf(rest, "aye")).toEqual(everyone);
    expect(rest.announcedAyes).toBe(6);
  });

  it("still reads a note that names every member it speaks of", () => {
    const { reading } = consent("noting abstentions on item 4.1 from Councilmembers Boone and Frost.");
    expect(reading.rollCalls[0].partialNotes).toBeUndefined();
    expect(files(reading)).toEqual([["41-0201"], ["41-0202", "41-0203", "41-0204", "41-0205"]]);
    expect(votersOf(reading.decisions[0], "abstain")).toEqual(["boone", "frost"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["abel", "castro", "dunn", "ellis"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("is blank for everyone on a single item put to the roll by itself", () => {
    const words = say(`Madam Clerk, roll call on item 7.1, noting recusals on item 7.1 from Councilmember Dunn. ${allAye.replace(/Councilmember /g, "")} 6 ayes. Item 7.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    expect(files(reading)).toEqual([["41-0260"]]);
    expect(reading.decisions[0]).toMatchObject({ result: "passed", resultWords: "has been adopted" });
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(reading.decisions[0].votes[3].blankReason).toContain("“recusals on item 7.1 from Councilmember Dunn”");
  });
});

describe("what stands on an item a partial note names", () => {
  it("keeps a member's own statement of their vote on that item, and nothing else", () => {
    const calls = allAye.replace("Councilmember Boone? Aye.", "Councilmember Boone? No on 4.2, aye on the rest.");
    const { reading } = consent("noting abstentions on item 4.2 from Councilmember Frost.", calls);
    expect(files(reading)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    const [launch, rest] = reading.decisions;
    expect(launch.votes.find((vote) => vote.memberId === "boone")).toMatchObject({ vote: "no", settledBy: "exception", blankReason: null });
    expect(votersOf(launch, null)).toEqual(["abel", "castro", "dunn", "ellis", "frost"]);
    expect(votersOf(rest, "aye")).toEqual(everyone);
  });

  it("does not keep a vote the clerk noted for a named member on that same item", () => {
    // Dunn's no is stated plainly. The abstentions are not, and one of them may be Dunn's.
    const { reading } = consent("noting Councilmember Dunn's no on item 4.2 and abstentions on item 4.2 from Councilmember Frost.");
    expect(reading.rollCalls[0].exceptions.map((exception) => [exception.memberId, exception.answer, exception.refs])).toEqual([["dunn", "no", ["4.2"]]]);
    expect(files(reading)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(reading.decisions[0].votes.find((vote) => vote.memberId === "dunn")?.blankReason).toContain("“abstentions on item 4.2 from Councilmember Frost”");
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("does not lend the one name it read to the note after it", () => {
    // "…from Councilmember Frost and a no on item 4.4" does not say Frost voted no on 4.4.
    const { reading } = consent("noting abstentions on item 4.2 from Councilmember Frost and a no on item 4.4.");
    expect(reading.rollCalls[0].exceptions).toEqual([]);
    expect(reading.rollCalls[0].partialNotes).toMatchObject([
      { answer: "abstain", refs: ["4.2"], why: "one-name-for-several" },
      { answer: "no", refs: ["4.4"], why: "no-name" },
    ]);
    expect(files(reading)).toEqual([["41-0202"], ["41-0204"], ["41-0201", "41-0203", "41-0205"]]);
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(votersOf(reading.decisions[1], null)).toEqual(everyone);
    expect(reading.decisions.flatMap((decision) => votersOf(decision, "no"))).toEqual([]);
  });

  it("leaves the item out when no result was announced, and decides the rest", () => {
    // With no votes and no result there is nothing to say about the boat launch.
    const { reading } = consent("noting abstentions on item 4.2 from Councilmember Frost.", allAye, "6 ayes.");
    expect(reading.unlinked).toEqual([]);
    expect(files(reading)).toEqual([["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(reading.decisions[0].result).toBeNull();
    expect(votersOf(reading.decisions[0], "aye")).toEqual(everyone);
    expect(reading.rollCalls[0].problems.some((problem) => problem.startsWith("Nothing is stated about 41-0202:") && problem.endsWith("No result was announced for the roll call either."))).toBe(true);
  });
});

describe("a result announced as \"passing with a vote of\"", () => {
  it("is the result the doubted item keeps", () => {
    const { reading } = consent("noting abstentions on item 4.2 from Councilmember Frost.", allAye, "Noting the consent calendar passing with a vote of 6 ayes.");
    expect(files(reading)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(reading.decisions.map((decision) => [decision.result, decision.resultWords])).toEqual([
      ["passed", "passing"],
      ["passed", "passing"],
    ]);
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
    expect(reading.decisions[1].announcedAyes).toBe(6);
  });

  it("is a failure when it is not passing, and nothing when the word is said of something else", () => {
    const roll = "Madam Clerk, roll call on item 7.1. Abel? Nay. Boone? Nay. Castro? Aye. Dunn? Nay. Ellis? Aye. Frost? Nay.";
    const failed = readMeeting(say(`${roll} The motion not passing with a vote of 2 ayes, 4 noes.`), roster, agenda);
    expect(failed.decisions[0]).toMatchObject({ result: "failed", announcedAyes: 2, announcedNoes: 4 });
    expect(votersOf(failed.decisions[0], "no")).toEqual(["abel", "boone", "dunn", "frost"]);
    const unsaid = readMeeting(say(`${roll} 2 ayes, 4 noes. We are passing out the next agenda now.`), roster, agenda);
    expect(unsaid.decisions[0]).toMatchObject({ result: null, announcedAyes: 2, announcedNoes: 4 });
  });
});

describe("a note read less far than that", () => {
  const refused = (reading: Reading) => {
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].problems).toContain("No decisions are made from this roll call, because its motion notes a vote that could not be read.");
  };

  it("still stops the whole roll call when no item can be read", () => {
    for (const note of ["noting two abstentions.", "noting abstentions from Councilmember Frost on the boat launch."]) {
      const { reading } = consent(note);
      refused(reading);
      expect(reading.rollCalls[0].unreadNotes, note).toHaveLength(1);
      expect(reading.rollCalls[0].partialNotes, note).toBeUndefined();
    }
  });

  it("still stops the whole roll call when it names an item that is not part of the motion", () => {
    // Item 7.1 is on the agenda, and not on the consent calendar.
    const outside = consent("noting abstentions on item 7.1 from Councilmember Frost.").reading;
    refused(outside);
    expect(outside.rollCalls[0].partialNotes).toMatchObject([{ refs: ["7.1"] }]);
    expect(outside.rollCalls[0].problems.some((problem) => problem.startsWith("The motion notes a vote on 7.1, which is not among the items of this roll call"))).toBe(true);

    // Item 4.2 is on the calendar and the motion leaves it out.
    const leftOut = consent("except item 4.2, noting abstentions on item 4.2 from Councilmember Frost.").reading;
    refused(leftOut);

    // Item 9.9 is nothing on the agenda.
    const nowhere = consent("noting a no vote on item 9.9.").reading;
    refused(nowhere);
    expect(nowhere.rollCalls[0].problems.some((problem) => problem.startsWith("The motion notes a vote on “9.9”, which matches nothing on the agenda"))).toBe(true);
  });

  it("still stops the whole roll call when its list of items goes on in words that were not read", () => {
    // The doubt may reach further than the one item that was read, so it cannot be kept to that item.
    for (const note of ["noting a no vote on item 4.2 and the two after it.", "noting abstentions on items 4.2 through 4.4 from Councilmember Frost.", "noting a no vote on item 4.2 as well as the towing contract."]) {
      const { reading } = consent(note);
      refused(reading);
      expect(reading.rollCalls[0].partialNotes, note).toBeUndefined();
      expect(reading.rollCalls[0].unreadNotes, note).toHaveLength(1);
    }
  });

  it("still stops the whole roll call when one of two notes is read and the other names no item", () => {
    const { reading } = consent("noting abstentions on item 4.2 from Councilmember Frost and one recusal.");
    refused(reading);
    expect(reading.rollCalls[0].partialNotes).toHaveLength(1);
    expect(reading.rollCalls[0].unreadNotes).toHaveLength(1);
  });

  it("is not opened to a model's suggestion", () => {
    const { words, reading } = consent("noting abstentions on item 4.2 from Councilmember Frost.");
    expect(reading.decisions).toHaveLength(2);
    const out = checkLinkProposal(words, roster, agenda, reading, { rollCall: 0, motion: "passage", lineIds: ["guards", "launch", "alley", "benches", "towing"], exceptions: [{ memberId: "frost", answer: "abstain", refs: ["4.2"] }] });
    expect(out.ok).toBe(false);
    expect(out.decisions).toEqual([]);
  });
});

describe("over many made-up motions", () => {
  // Motions put together from parts, the same every run: notes of every shape code reads, half reads
  // and does not read, with names on and off the roster, lists that run on, and members who state an
  // exception of their own in the roll call.
  let seed = 20261228;
  const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = <T>(list: T[]): T => list[Math.floor(next() * list.length)];
  const names = roster.map((member) => member.lastName);
  const title = () => pick(["Councilmember", "Council Member", "Councilmembers", "Council Members", "Vice Mayor", ""]);
  const who = () => pick([...names, ...names, "Zorbit", "5", "Quill"]);
  const several = () => {
    const list = [who(), who(), who()].filter((name, at, all) => all.indexOf(name) === at).slice(0, pick([1, 1, 2, 2, 3]));
    return list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  };
  const number = () => pick(["4.1", "4.2", "4.3", "4.4", "4.5", "4.2", "4.4", "7.1", "9.9"]);
  const list = () => pick([() => `item ${number()}`, () => `item ${number()}`, () => `items ${number()} and ${number()}`, () => `items ${number()}, ${number()} and ${number()}`, () => `items ${number()} through ${number()}`, () => `item ${number()} and the one after it`, () => number(), () => "the towing contract", () => `item ${number()} as well`])();
  const one = () => pick(["no", "no", "abstention", "recusal", "aye", "nay"]);
  const many = () => pick(["nos", "noes", "abstentions", "recusals", "nays", "ayes"]);
  const answer = () => pick([one(), many(), `a ${one()}`, `a ${one()} vote`, `two ${many()}`]);
  const note = () =>
    pick([
      () => `${title()} ${who()}'s ${pick([one(), many()])} on ${list()}`,
      () => `${answer()} on ${list()} from ${title()} ${several()}`,
      () => `${answer()} on ${list()}`,
      () => `${title()} ${several()} ${pick(["voting no", "abstaining", "recusing herself", "voting aye", "recording a no", "registering a no vote"])} ${pick(["on", "from"])} ${list()}`,
      () => `${pick(["two", "three", "some"])} ${many()}`,
      () => `${title()} ${who()} opposed to ${list()}`,
      () => `except ${list()}`,
    ])();
  const notes = () => {
    const parts = Array.from({ length: pick([0, 1, 1, 1, 2, 2, 3]) }, note);
    return parts.length === 0 ? "." : `, ${pick(["noting", "with", "noting", ""])} ${parts.join(pick([" and ", ", and ", ", ", " and also ", ", noting "]))}.`;
  };
  const call = (name: string) => pick([`Councilmember ${name}? Aye.`, `Councilmember ${name}? Aye.`, `Councilmember ${name}? Aye.`, `Councilmember ${name}? No on ${number()}, aye on the rest.`, `Councilmember ${name} is excused.`, `Councilmember ${name}? Aye. Except no on the towing.`]);
  const announced = () => pick(["Motion passes with a vote of 6 ayes.", "Motion passes.", "6 ayes.", "Motion passes with a vote of 5 ayes, 1 excused.", "The motion carries.", "Noting the consent calendar passing with a vote of 6 ayes."]);
  const numberOf = (lineId: string) => agenda.find((line) => line.id === lineId)?.agendaNumber ?? "";
  /** Every stated or blank vote, by agenda line and member. */
  const votesOf = (reading: Reading) => new Map(reading.decisions.flatMap((decision) => decision.items.flatMap((item) => decision.votes.map((vote) => [`${item.lineId}/${vote.memberId}`, String(vote.vote)] as const))));

  it("states nothing on a doubted item but a member's own words, and reads every other item as if the note were not there", () => {
    let carried = 0;
    for (let round = 0; round < 3000; round++) {
      const text = `${consentRead} ${motion.replace(/,$/, "")}${notes()} ${names.map(call).join(" ")} ${announced()}`.replace(/\s+/g, " ").replace(/ ,/g, ",");
      const words = say(text);
      const reading = readMeeting(words, roster, agenda);
      const rollCall = reading.rollCalls.find((candidate) => candidate.kind === "vote");
      const partial = rollCall?.partialNotes ?? [];
      if (!rollCall || partial.length === 0 || reading.decisions.length === 0) continue;
      carried++;
      const doubted = new Set(partial.flatMap((half) => half.refs));
      for (const decision of reading.decisions) {
        const numbers = decision.items.map((item) => numberOf(item.lineId));
        if (!numbers.some((agendaNumber) => doubted.has(agendaNumber))) continue;
        expect(decision.result, text).not.toBeNull();
        for (const vote of decision.votes) {
          if (vote.vote === null) continue;
          const own = rollCall.calls.some((heard) => heard.memberId === vote.memberId && heard.exceptions.some((exception) => exception.refs.some((ref) => numbers.includes(ref))));
          expect([vote.settledBy, own], `${vote.memberId} on ${numbers.join(", ")} in: ${text}`).toEqual(["exception", true]);
        }
      }
      // The same meeting with each partial note's words swapped for one word that says nothing.
      const swapped = words.flatMap((word, at) => {
        const half = partial.find((candidate) => at >= candidate.evidence.from && at < candidate.evidence.to);
        if (!half) return [word.w];
        return at === half.evidence.from ? [`accordingly${/[.,;:?!]+$/.exec(words[half.evidence.to - 1].w)?.[0] ?? ""}`] : [];
      });
      const without = readMeeting(say(swapped.join(" ")), roster, agenda);
      expect(without.rollCalls.find((candidate) => candidate.kind === "vote")?.partialNotes, text).toBeUndefined();
      const theirs = votesOf(without);
      for (const [key, vote] of votesOf(reading)) {
        if (doubted.has(numberOf(key.split("/")[0]))) continue;
        expect(theirs.get(key), `${key} in: ${text}`).toBe(vote);
      }
    }
    // Enough of the motions carry a partial note for the checks above to mean something (about 130 do).
    expect(carried).toBeGreaterThan(40);
  });
});
