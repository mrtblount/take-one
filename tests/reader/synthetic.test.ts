// Rules that the development meetings do not happen to exercise, tested on made-up words. The council,
// its members and its agenda here are invented; the wording follows how clerks in the real excerpts speak.

import { describe, expect, it } from "vitest";
import { checkLinkProposal, findRollCalls, findTurns, readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Word } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";

const roster: Member[] = ["Adams", "Baker", "Clark", "Davis", "Evans"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));

const agenda: AgendaLine[] = [
  { id: "h1", order: 1, agendaNumber: "1", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  { id: "a", order: 2, agendaNumber: "1.1", fileNumber: "30-0101", title: "A resolution approving the purchase of two street sweepers", matterType: "Resolution" },
  { id: "b", order: 3, agendaNumber: "1.2", fileNumber: "30-0102", title: "A resolution accepting a grant for library roof repairs", matterType: "Resolution" },
  { id: "c", order: 4, agendaNumber: "1.3", fileNumber: "30-0103", title: "An ordinance renaming Maple Court as Linden Court", matterType: "Ordinance" },
  { id: "h2", order: 5, agendaNumber: "2", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "d", order: 6, agendaNumber: "2.1", fileNumber: "30-0104", title: "An ordinance adopting the annual budget for the harbor district", matterType: "Ordinance" },
];

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

const consentReading = "We are now moving to item 1, the consent calendar. Item 1.1, a resolution approving the purchase of two street sweepers. Item 1.2, a resolution accepting a grant for library roof repairs. Item 1.3, an ordinance renaming Maple Court as Linden Court. Are there any speakers? Seeing none.";
const allAye = "Councilmember Adams? Aye. Councilmember Baker? Aye. Councilmember Clark? Aye. Councilmember Davis? Aye. Councilmember Evans? Aye.";

describe("a motion that notes a vote code cannot read", () => {
  it("is not turned into decisions, and a proposal cannot override that", () => {
    const words = say(`${consentReading} There was a motion by Councilmember Adams, seconded by Councilmember Baker, to approve the consent calendar, noting two abstentions. ${allAye} Motion passes with a vote of 5 ayes.`);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.rollCalls).toHaveLength(1);
    expect(reading.rollCalls[0].unreadNotes).toHaveLength(1);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("could not be read"))).toBe(true);
    const out = checkLinkProposal(words, roster, agenda, reading, { rollCall: 0, motion: "passage", lineIds: ["a", "b", "c"], exceptions: [] });
    expect(out.ok).toBe(false);
  });

  it("reads the note when it names the member, the answer and the item, in several wordings", () => {
    const motions = [
      "noting Councilmember Davis's no on item 1.2.",
      "with Councilmember Davis voting no on item 1.2.",
      "noting a no vote on item 1.2 from Councilmember Davis.",
    ];
    for (const motion of motions) {
      const words = say(`${consentReading} There was a motion by Councilmember Adams, seconded by Councilmember Baker, to approve the consent calendar, ${motion} ${allAye} Motion passes with a vote of 5 ayes.`);
      const reading = readMeeting(words, roster, agenda);
      expect(reading.unlinked, motion).toEqual([]);
      expect(reading.decisions.map((decision) => filesOf(decision)), motion).toEqual([["30-0102"], ["30-0101", "30-0103"]]);
      expect(votersOf(reading.decisions[0], "no"), motion).toEqual(["davis"]);
      expect(votersOf(reading.decisions[1], "aye"), motion).toEqual(["adams", "baker", "clark", "davis", "evans"]);
    }
  });

  it("reads a recusal and leaves out an item the motion excepts", () => {
    const words = say(`${consentReading} There was a motion by Councilmember Adams, seconded by Councilmember Baker, to approve the consent calendar except item 1.3, with Councilmember Evans recusing herself from item 1.1. ${allAye} Motion passes with a vote of 5 ayes.`);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.decisions.map((decision) => filesOf(decision))).toEqual([["30-0101"], ["30-0102"]]);
    expect(votersOf(reading.decisions[0], "recused")).toEqual(["evans"]);
  });
});

describe("a member's own exception that code cannot read", () => {
  it("blanks that member on everything in the roll call and nobody else", () => {
    const words = say(
      `Item 2.1, an ordinance adopting the annual budget for the harbor district. Is there any discussion? Seeing none, will the clerk please take the roll? Mr. Adams? Aye. Mr. Baker? No on the harbor part. Aye on the rest. Mr. Clark? Aye. Mr. Davis? Aye. Mr. Evans? Aye. 5 ayes. The ordinance is passed.`,
    );
    const reading = readMeeting(words, roster, agenda);
    expect(reading.decisions).toHaveLength(1);
    const [decision] = reading.decisions;
    expect(filesOf(decision)).toEqual(["30-0104"]);
    expect(votersOf(decision, null)).toEqual(["baker"]);
    expect(decision.votes.find((vote) => vote.memberId === "baker")?.blankReason).toContain("items that could not be identified");
    expect(votersOf(decision, "aye")).toEqual(["adams", "clark", "davis", "evans"]);
  });
});

describe("members' exceptions in a roll call on several items", () => {
  const reading = "Item 1.1, a resolution approving the purchase of two street sweepers. Item 1.2, a resolution accepting a grant for library roof repairs. Item 1.3, an ordinance renaming Maple Court as Linden Court. You have heard the reading. Is there any discussion? Seeing none, will the clerk please take the roll?";

  it("reads an exception and the rest in one sentence", () => {
    const words = say(`${reading} Mr. Adams? Aye. Mr. Baker? No on 1.2, aye on the rest. Mr. Clark? Aye. Mr. Davis? Aye. Mr. Evans? Aye. On item 1.2, 4 ayes, 1 no. All other items, 5 ayes. The items are passed.`);
    const result = readMeeting(words, roster, agenda);
    expect(result.decisions.map((decision) => filesOf(decision))).toEqual([["30-0102"], ["30-0101", "30-0103"]]);
    const [grant, rest] = result.decisions;
    expect(votersOf(grant, "no")).toEqual(["baker"]);
    expect(grant).toMatchObject({ announcedAyes: 4, announcedNoes: 1 });
    expect(grant.checks.matchesAnnouncement).toBe(true);
    expect(votersOf(rest, "aye")).toEqual(["adams", "baker", "clark", "davis", "evans"]);
    expect(rest.announcedAyes).toBe(5);
  });

  it("blanks a member whose exception is stated in words it cannot read", () => {
    const words = say(`${reading} Mr. Adams? Aye. Mr. Baker? Aye. Except no on the grant. Mr. Clark? Aye. Mr. Davis? Aye. Mr. Evans? Aye. The items are passed.`);
    const result = readMeeting(words, roster, agenda);
    expect(result.decisions).toHaveLength(1);
    expect(votersOf(result.decisions[0], null)).toEqual(["baker"]);
    expect(votersOf(result.decisions[0], "aye")).toEqual(["adams", "clark", "davis", "evans"]);
  });

  it("blanks a member whose exception names an item that is not part of the vote", () => {
    const words = say(`${reading} Mr. Adams? Aye. Mr. Baker? No on 2.1. Aye on all other items. Mr. Clark? Aye. Mr. Davis? Aye. Mr. Evans? Aye. The items are passed.`);
    const result = readMeeting(words, roster, agenda);
    expect(result.decisions).toHaveLength(1);
    expect(votersOf(result.decisions[0], null)).toEqual(["baker"]);
  });
});

describe("the announced count", () => {
  const lead = "Madam Clerk, roll call on item 2.1.";
  const calls = (answers: string[]) => ["Adams", "Baker", "Clark", "Davis", "Evans"].map((name, index) => `${name}? ${answers[index]}`).join(" ");

  it("is not used when two different numbers are heard for it", () => {
    const words = say(`${lead} ${calls(["Aye.", "Aye.", "Right.", "Aye.", "Aye."])} 5 ayes. 4 ayes. Item 2.1 has been adopted.`);
    const [call] = findRollCalls(words, roster);
    expect(call.announcement?.ayes).toBeNull();
    expect(call.problems.some((problem) => problem.includes("Two different counts"))).toBe(true);
    // With no count to go by, the unclear answer stays unclear.
    expect(call.calls[2]).toMatchObject({ memberId: "clark", answer: null, heard: "Right", settledBy: null });
  });

  it("blanks every aye when more ayes are heard than announced", () => {
    const words = say(`${lead} ${calls(["Aye.", "Aye.", "Aye.", "Nay.", "Aye."])} 3 ayes. 3 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    const [decision] = reading.decisions;
    expect(votersOf(decision, null)).toEqual(["adams", "baker", "clark", "evans"]);
    expect(votersOf(decision, "no")).toEqual(["davis"]);
    expect(decision.checks.matchesAnnouncement).toBe(false);
  });

  it("settles one silent member as an aye when exactly one aye is missing and nobody was heard to vote no", () => {
    const words = say(`${lead} Adams? Aye. Baker? Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    const baker = reading.decisions[0].votes.find((vote) => vote.memberId === "baker");
    expect(baker).toMatchObject({ vote: "aye", settledBy: "count", heard: null });
    expect(reading.decisions[0].checks.matchesAnnouncement).toBe(true);
  });

  it("does not, when a no was heard and only the ayes were announced", () => {
    // Either Baker's aye was lost, or Baker is away and Davis's "Nay" is a misheard "Aye". One lost or
    // misheard word explains each reading, so neither is taken.
    const words = say(`${lead} Adams? Aye. Baker? Clark? Aye. Davis? Nay. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    const baker = reading.decisions[0].votes.find((vote) => vote.memberId === "baker");
    expect(baker?.vote).toBeNull();
    expect(baker?.blankReason).toContain("may have been misheard");
    // Only the ayes were counted aloud, and that count is not met, so it does not confirm the "Nay" either.
    expect(votersOf(reading.decisions[0], null)).toEqual(["baker", "davis"]);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "clark", "evans"]);
  });

  it("states a split vote that has no count only when nothing was heard both ways", () => {
    const split = say(`${lead} Adams? Aye. Baker? Aye. Clark? Aye. Davis? Nay. Evans? Aye. Item 2.1 has been adopted.`);
    const one = readMeeting(split, roster, agenda);
    expect(votersOf(one.decisions[0], null)).toEqual(["adams", "baker", "clark", "davis", "evans"]);
    expect(one.decisions[0].checks.matchesAnnouncement).toBeNull();
    const unanimous = say(`${lead} Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye. Item 2.1 has been adopted.`);
    const two = readMeeting(unanimous, roster, agenda);
    expect(votersOf(two.decisions[0], "aye")).toEqual(["adams", "baker", "clark", "davis", "evans"]);
  });

  it("does, when both sides were announced and the noes heard are all accounted for", () => {
    const words = say(`${lead} Adams? Aye. Baker? Clark? Aye. Davis? Nay. Evans? Aye. Motion passes with a vote of 4 ayes, 1 no.`);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.decisions[0].votes.find((vote) => vote.memberId === "baker")).toMatchObject({ vote: "aye", settledBy: "count" });
  });

  it("takes an unclear answer as the missing aye even when a no was heard", () => {
    const words = say(`${lead} Adams? Aye. Baker? Right. Clark? Aye. Davis? Nay. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.decisions[0].votes.find((vote) => vote.memberId === "baker")).toMatchObject({ vote: "aye", settledBy: "count", heard: "Right" });
  });

  it("keeps what two different counts agree on", () => {
    // "5 ayes" and "4 ayes" were both heard. Under either, Baker's unclear answer is not settled the
    // same way, so it stays blank; the four clear ayes stand under both.
    const words = say(`${lead} Adams? Aye. Baker? Right. Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 4 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "clark", "davis", "evans"]);
    expect(votersOf(reading.decisions[0], null)).toEqual(["baker"]);
    expect(reading.decisions[0].announcedAyes).toBeNull();
  });

  it("leaves a silent member blank when the count is complete without them and only ayes were announced", () => {
    const words = say(`${lead} Adams? Aye. Baker? Clark? Aye. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    const baker = reading.decisions[0].votes.find((vote) => vote.memberId === "baker");
    expect(baker?.vote).toBeNull();
    expect(baker?.blankReason).toMatch(/^No answer could be heard\..*Listen at 0:00:0\d\.$/);
  });

  it("does not take a member as absent when an answer in the roll call belongs to nobody", () => {
    // Baker's name is lost and only the answer is left. With no other roll call to give the calling
    // order, the answer cannot be placed; Baker may be its owner, so Baker is not marked absent.
    const words = say(`${lead} Adams? Aye. Nay. Clark? Aye. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    const baker = reading.decisions[0].votes.find((vote) => vote.memberId === "baker");
    expect(baker?.vote).toBeNull();
    // This is the only roll call here, so Baker is called in none: nothing is stated for him.
    expect(baker?.blankReason).toContain("was not heard in any roll call of this meeting");
  });

  it("places an answer with no name from the calling order of another roll call", () => {
    const first = `${lead} Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 2.1 has been adopted.`;
    const second = `Madam Clerk, roll call on item 1.2. Adams? Aye. Nay. Clark? Aye. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 1.2 has been adopted.`;
    const reading = readMeeting(say(`${first} ${second}`), roster, agenda);
    expect(reading.decisions).toHaveLength(2);
    const baker = reading.decisions[1].votes.find((vote) => vote.memberId === "baker");
    expect(baker).toMatchObject({ vote: "no", settledBy: "heard", calledAs: "" });
    expect(reading.decisions[1].tally).toMatchObject({ ayes: 4, noes: 1, blank: 0 });
  });

  it("takes a member who is not called as absent when they were already away and the count is complete without them", () => {
    const attendance = "Madam Clerk, roll call. Adams? Here. Baker? Clark? Here. Davis? Here. Evans? Here. 4 members present.";
    const words = say(`${attendance} ${lead} Adams? Aye. Clark? Aye. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.rollCalls[0].calls.find((call) => call.memberId === "baker")).toMatchObject({ answer: "absent", settledBy: "count" });
    expect(reading.decisions[0].votes.find((vote) => vote.memberId === "baker")).toMatchObject({ vote: "absent", settledBy: "not-called", call: null });
  });

  it("leaves a member who voted a moment ago and is not heard now blank when only the ayes were announced", () => {
    const first = `${lead} Adams? Aye. Baker? Nay. Clark? Aye. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`;
    const second = `Madam Clerk, roll call on item 1.2. Adams? Aye. Clark? Aye. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 1.2 has been adopted.`;
    const reading = readMeeting(say(`${first} ${second}`), roster, agenda);
    // Baker may have left, or Baker's name and "Nay" may both have been lost. Only the ayes were counted aloud.
    const baker = reading.decisions[1].votes.find((vote) => vote.memberId === "baker");
    expect(baker?.vote).toBeNull();
    expect(baker?.blankReason).toContain("The name was not heard in this roll call");
  });

  it("takes that member as absent when both sides were announced and the count is complete", () => {
    const first = `${lead} Adams? Aye. Baker? Nay. Clark? Aye. Davis? Aye. Evans? Aye. Motion passes with a vote of 4 ayes, 1 no.`;
    const second = `Madam Clerk, roll call on item 1.2. Adams? Aye. Clark? Aye. Davis? Nay. Evans? Aye. Motion passes with a vote of 3 ayes, 1 no.`;
    const reading = readMeeting(say(`${first} ${second}`), roster, agenda);
    expect(reading.decisions[1].votes.find((vote) => vote.memberId === "baker")).toMatchObject({ vote: "absent", settledBy: "not-called" });
  });
});

describe("a word between two names", () => {
  const first = "Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 2.1 has been adopted.";

  it("is the next member's garbled name when the calling order has a member due there", () => {
    // "Baker? Zorbit. Davis?": Clark is due between Baker and Davis and is not otherwise called. So this
    // is two names with no answer, not Baker answering unclearly, and the one aye missing is not settled.
    const second = "Madam Clerk, roll call on item 1.2. Adams? Aye. Baker? Zorbit. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 1.2 has been adopted.";
    const reading = readMeeting(say(`${first} ${second}`), roster, agenda);
    const calls = reading.rollCalls[1].calls.map((call) => [call.memberId, call.calledAs, call.answer, call.matchedBy]);
    expect(calls).toEqual([
      ["adams", "Adams", "aye", "name"],
      ["baker", "Baker", null, "name"],
      ["clark", "Zorbit", null, "position"],
      ["davis", "Davis", "aye", "name"],
      ["evans", "Evans", "aye", "name"],
    ]);
    expect(votersOf(reading.decisions[1], null)).toEqual(["baker", "clark"]);
  });

  it("is the member's own unclear answer when nobody is due there", () => {
    const second = "Madam Clerk, roll call on item 1.2. Adams? Aye. Baker? Zorbit. Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 1.2 has been adopted.";
    const reading = readMeeting(say(`${first} ${second}`), roster, agenda);
    expect(reading.rollCalls[1].calls[1]).toMatchObject({ memberId: "baker", answer: "aye", heard: "Zorbit", settledBy: "count" });
    expect(votersOf(reading.decisions[1], "aye")).toEqual(["adams", "baker", "clark", "davis", "evans"]);
  });
});

describe("an answer flagged as unsure", () => {
  const lead = "Madam Clerk, roll call on item 2.1.";
  const flag = (words: Word[], nth: number, answer: RegExp): Word[] => {
    let seen = 0;
    return words.map((word) => {
      if (!answer.test(word.w)) return word;
      seen++;
      return seen === nth ? { ...word, unsure: true } : word;
    });
  };

  it("is an aye by the count when the count needs it", () => {
    const words = flag(say(`${lead} Adams? Aye. Baker? Aye. Clark? Aye. Davis? Nay. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`), 2, /^Aye\.$/);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.rollCalls[0].calls[1]).toMatchObject({ memberId: "baker", answer: "aye", heard: "Aye", settledBy: "count" });
    expect(reading.decisions[0].tally).toMatchObject({ ayes: 4, noes: 1, blank: 0 });
  });

  it("is not taken as the missing aye while another member's answer went unheard and only the ayes were announced", () => {
    // Denver 12987, 0:35:01, in small: Baker is called and nothing is heard; two speech models disagree about
    // Clark's nay; three ayes are heard and the clerk announces four. The fourth aye may be Clark's answer, or
    // Baker's, which nobody caught. It was Baker's.
    const words = flag(say(`${lead} Adams? Aye. Baker? Clark? Nay. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`), 1, /^Nay\.$/);
    const reading = readMeeting(words, roster, agenda);
    const of = (id: string) => reading.decisions[0].votes.find((vote) => vote.memberId === id);
    expect(of("clark")?.vote).toBeNull();
    expect(of("baker")?.vote).toBeNull();
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "davis", "evans"]);
    expect(votersOf(reading.decisions[0], "no")).toEqual([]);
  });

  it("is not taken as the missing aye either when it is a word that is no answer and another member went unheard", () => {
    const words = say(`${lead} Adams? Aye. Baker? Clark? Right. Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    const of = (id: string) => reading.decisions[0].votes.find((vote) => vote.memberId === id);
    expect(of("clark")).toMatchObject({ vote: null, heard: "Right" });
    expect(of("clark")?.blankReason).toMatch(/the missing aye may be this answer, or that of a member whose answer was not heard/);
    expect(of("baker")?.vote).toBeNull();
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "davis", "evans"]);
  });

  it("is the missing aye, and so is the member not heard, when the count needs them both", () => {
    const words = say(`${lead} Adams? Aye. Baker? Clark? Right. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    const of = (id: string) => reading.decisions[0].votes.find((vote) => vote.memberId === id);
    expect(of("clark")).toMatchObject({ vote: "aye", settledBy: "count", heard: "Right" });
    expect(of("baker")).toMatchObject({ vote: "aye", settledBy: "count" });
  });

  it("is blank with a plain reason when no count was announced", () => {
    const words = flag(say(`${lead} Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye. Item 2.1 has been adopted.`), 2, /^Aye\.$/);
    const reading = readMeeting(words, roster, agenda);
    const baker = reading.decisions[0].votes.find((vote) => vote.memberId === "baker");
    expect(baker?.vote).toBeNull();
    expect(baker?.blankReason).toMatch(/^Speech models disagreed about this answer, and no count was announced to settle it\. Listen at /);
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "clark", "davis", "evans"]);
  });

  it("is settled with both sides announced, and does not disturb the clear answers", () => {
    const words = flag(say(`${lead} Adams? Aye. Baker? Aye. Clark? Aye. Davis? Nay. Evans? Aye. Motion passes with a vote of 4 ayes, 1 no.`), 1, /^Nay\.$/);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.decisions[0].votes.find((vote) => vote.memberId === "davis")).toMatchObject({ vote: "no", settledBy: "count" });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "baker", "clark", "evans"]);
    expect(reading.decisions[0].checks.matchesAnnouncement).toBe(true);
  });

  it("reads a bracketed note in the answer's place as an unclear answer", () => {
    const words = say(`${lead} Adams? Aye. Baker? (unclear) Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 2.1 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.rollCalls[0].calls).toHaveLength(5);
    expect(reading.rollCalls[0].calls[1]).toMatchObject({ memberId: "baker", answer: "aye", heard: "unclear", settledBy: "count" });
  });
});

describe("naming the item", () => {
  it("leaves the roll call unlinked when the words before it and the announcement name different items", () => {
    const words = say(`Madam Clerk, roll call on item 2.1. ${allAye.replace(/Councilmember /g, "")} 5 ayes. 5 ayes. Item 1.2 has been adopted.`);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
  });

  it("does not link a roll call to an item the chair only says is coming later", () => {
    const words = say(`After this we will take item 2.1, and I would like to pull item 1.2. I need a motion to extend the meeting. So moved. Second. There was a motion by Councilmember Adams, seconded by Councilmember Baker, to extend the meeting. ${allAye} Motion passes with a vote of 5 ayes.`);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
  });
});

describe("whose turn it is", () => {
  const span = (words: Word[]) => ({ from: 0, to: words.length, startMs: 0, endMs: words[words.length - 1].e });

  it("needs a member's title in the cue: a bare honorific may be anyone", () => {
    const words = say("Any discussion? Mr. Baker. Thank you. I have lived on Maple Court for thirty years. Thank you. Councilmember Clark. Thank you, Mr. President. I support the renaming. Thank you, Councilmember Clark.");
    const turns = findTurns(words, roster, span(words));
    expect(turns.map((turn) => [turn.memberId, turn.acknowledged, turn.closedByChair])).toEqual([["clark", true, true]]);
  });

  it("uses a spelling this meeting's roll calls tied to a member", () => {
    // In the second roll call the clerk's "Baker" is heard as "Zorbit"; the calling order shows whose
    // place that is. When the chair later calls "Councilmember Zorbit", it is Baker.
    const first = "Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 2.1 has been adopted.";
    const second = "Madam Clerk, roll call on item 1.2. Adams? Aye. Zorbit? Aye. Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 1.2 has been adopted.";
    const debate = "Is there any discussion on item 1.3? Councilmember Zorbit. Thank you, Mr. President. I will be voting no on this one. Thank you. Councilmember Zebra. Thank you. I disagree.";
    const words = say(`${first} ${second} ${debate}`);
    const from = words.findIndex((word) => word.w === "Is");
    const turns = findTurns(words, roster, { from, to: words.length, startMs: words[from].s, endMs: words[words.length - 1].e });
    expect(turns.map((turn) => [turn.memberId, turn.cueText, turn.acknowledged])).toEqual([["baker", "Councilmember Zorbit.", true]]);
    // "Councilmember Zebra." is nobody: Baker's turn ends before it, and no turn starts.
    expect(words.slice(turns[0].span.to - 3, turns[0].span.to).map((word) => word.w).join(" ")).toBe("on this one.");
  });

  it("ends a turn where someone introduces themselves or thanks the member for a question", () => {
    const words = say("Councilmember Davis. Thank you, Madam Chair. I have a question for staff. What will the harbor budget cost next year? Good evening. Jo Park, Director of the harbor district. It will cost two million dollars.");
    const turns = findTurns(words, roster, span(words));
    expect(turns).toHaveLength(1);
    expect(words.slice(turns[0].span.to - 4, turns[0].span.to).map((word) => word.w).join(" ")).toBe("budget cost next year?");
  });
});
