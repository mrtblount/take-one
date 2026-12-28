// What the rehearsal of 2026-12-27 taught the reader about roll calls themselves, tested on made-up
// words: who is taken as away, who is given no vote at all, and a few ways a call or an answer is said
// that the reader did not read. The council and its agenda here are invented. Each rule has a case it
// must still refuse.

import { describe, expect, it } from "vitest";
import { findRollCalls, readMeeting } from "../../convex/reader/index";
import { NAMED_IN_NO_ROLL_CALL } from "../../convex/reader/rollcalls";
import type { AgendaLine, Decision, Member, Word } from "../../convex/reader/index";
import { answers, votersOf } from "./helpers";

const roster: Member[] = ["Adams", "Baker", "Clark", "Davis", "Evans"].map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));

const agenda: AgendaLine[] = [
  { id: "h1", order: 1, agendaNumber: "1", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  { id: "a", order: 2, agendaNumber: "1.1", fileNumber: "30-0101", title: "A resolution approving the purchase of two street sweepers", matterType: "Resolution" },
  { id: "b", order: 3, agendaNumber: "1.2", fileNumber: "30-0102", title: "A resolution accepting a grant for library roof repairs", matterType: "Resolution" },
  { id: "h2", order: 4, agendaNumber: "2", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "d", order: 5, agendaNumber: "2.1", fileNumber: "30-0104", title: "An ordinance adopting the annual budget for the harbor district", matterType: "Ordinance" },
];

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

const voteOf = (decision: Decision, memberId: string) => decision.votes.find((vote) => vote.memberId === memberId);

describe("a member whose name the transcript does not have in a roll call", () => {
  const allHere = "Good morning. Would the clerk please take the roll? Adams? Here. Baker? Here. Clark? Here. Davis? Here. Evans? Here. 5 members present.";
  const on = (item: string, called: string) => `Madam Clerk, roll call on item ${item}. ${called} 4 ayes. 4 ayes. Item ${item} has been adopted.`;

  it("is not printed absent in the next roll call: a blank says nothing about them", () => {
    // Baker answered the opening roll call. The first vote has every name but his, and four ayes for
    // four announced. The second has three names and three ayes for four announced: one aye is not
    // accounted for, and two members were not heard, Baker and Clark.
    const first = on("2.1", "Adams? Aye. Clark? Aye. Davis? Aye. Evans? Aye.");
    const second = on("1.2", "Adams? Aye. Davis? Aye. Evans? Aye.");
    const reading = readMeeting(say(`${allHere} ${first} ${second}`), roster, agenda);
    expect(reading.decisions).toHaveLength(2);
    expect(voteOf(reading.decisions[0], "baker")).toMatchObject({ vote: null });
    expect(voteOf(reading.decisions[0], "baker")?.blankReason).toContain("complete without this member");
    // Neither is given the missing aye, and neither is called absent.
    expect(votersOf(reading.decisions[1], null)).toEqual(["baker", "clark"]);
    expect(votersOf(reading.decisions[1], "absent")).toEqual([]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(["adams", "davis", "evans"]);
    for (const memberId of ["baker", "clark"]) expect(voteOf(reading.decisions[1], memberId)?.blankReason).toContain("more than one member could be the missing aye");
  });

  it("is still absent when they did not answer the opening roll call and are not called again", () => {
    const opening = "Good morning. Would the clerk please take the roll? Adams? Here. Baker? Clark? Here. Davis? Here. Evans? Here. 4 members present.";
    const reading = readMeeting(say(`${opening} ${on("2.1", "Adams? Aye. Clark? Aye. Davis? Aye. Evans? Aye.")}`), roster, agenda);
    expect(voteOf(reading.decisions[0], "baker")).toMatchObject({ vote: "absent", settledBy: "not-called" });
  });

  it("is left blank, neither absent nor aye, when the count is complete without them", () => {
    const reading = readMeeting(say(`${allHere} ${on("2.1", "Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye.")}`), roster, agenda);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: null, settledBy: null });
    expect(votersOf(reading.decisions[0], "aye")).toEqual(["adams", "baker", "clark", "davis"]);
  });
});

describe("a member seated on the day of the meeting whom the clerk names in no roll call", () => {
  // The reader is handed the members seated on the meeting's own day (convex/reader/roster.ts), so
  // Foster is a member of the council that day. The clerk never says the name.
  const withFoster: Member[] = [...roster, { id: "foster", name: "Pat Foster", lastName: "Foster" }];
  const opening = "Good morning. Would the clerk please take the roll? Adams? Here. Baker? Here. Clark? Here. Davis? Here. Evans? Here. 5 members present.";

  it("is absent where every vote the clerk announced was heard from another member, and the tab says why", () => {
    const vote = "Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Aye. Clark? Aye. Davis? Nay. Evans? Aye. Motion passes with a vote of 4 ayes, 1 no.";
    const reading = readMeeting(say(`${opening} ${vote}`), withFoster, agenda);
    expect(voteOf(reading.decisions[0], "foster")).toMatchObject({ vote: "absent", settledBy: "not-called", settledWhy: NAMED_IN_NO_ROLL_CALL });
    expect(reading.decisions[0].tally).toMatchObject({ ayes: 4, noes: 1, absent: 1, blank: 0 });
  });

  it("is absent when the count settles its last vote on a member who was called: every vote is then another member's", () => {
    // Five ayes, four heard, and Baker was called and not heard: the fifth is Baker's, not Foster's.
    const vote = "Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Clark? Aye. Davis? Aye. Evans? Aye. 5 ayes. 5 ayes. Item 2.1 has been adopted.";
    const reading = readMeeting(say(`${opening} ${vote}`), withFoster, agenda);
    expect(voteOf(reading.decisions[0], "baker")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(voteOf(reading.decisions[0], "foster")).toMatchObject({ vote: "absent", settledBy: "not-called", settledWhy: NAMED_IN_NO_ROLL_CALL });
  });

  it("refuses: a count with a vote that is nobody's yet, which may be this member's", () => {
    // Four ayes announced, three heard, two members called and not heard: one aye is still nobody's.
    const vote = "Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Clark? Davis? Aye. Evans? Aye. 4 ayes. 4 ayes. Item 2.1 has been adopted.";
    const reading = readMeeting(say(`${opening} ${vote}`), withFoster, agenda);
    const foster = voteOf(reading.decisions[0], "foster");
    expect(foster).toMatchObject({ vote: null, settledBy: null });
    expect(foster?.blankReason).toContain("was not heard in any roll call of this meeting");
    // Six ayes announced and five heard: more than the members named can have cast.
    const more = "Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye. 6 ayes. 6 ayes. Item 2.1 has been adopted.";
    expect(voteOf(readMeeting(say(`${opening} ${more}`), withFoster, agenda).decisions[0], "foster")).toMatchObject({ vote: null, settledBy: null });
  });

  it("refuses: a roll call with no count announced", () => {
    const vote = "Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye. Item 2.1 has been adopted.";
    const reading = readMeeting(say(`${opening} ${vote}`), withFoster, agenda);
    expect(voteOf(reading.decisions[0], "foster")).toMatchObject({ vote: null, settledBy: null });
  });

  it("refuses: a meeting with one roll call, where the name may simply have been lost", () => {
    const vote = "Good morning. Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Aye. Clark? Aye. Davis? Nay. Evans? Aye. Motion passes with a vote of 4 ayes, 1 no.";
    const reading = readMeeting(say(vote), withFoster, agenda);
    const foster = voteOf(reading.decisions[0], "foster");
    expect(foster).toMatchObject({ vote: null, settledBy: null });
    expect(foster?.blankReason).toContain("was not heard in any roll call of this meeting");
  });

  it("does not apply to a member who is called once, anywhere in the meeting", () => {
    // Evans answers the opening roll call and is not called in the vote: the count decides, as before.
    const vote = "Madam Clerk, roll call on item 2.1. Adams? Aye. Baker? Aye. Clark? Aye. Davis? Nay. Motion passes with a vote of 3 ayes, 1 no.";
    const reading = readMeeting(say(`${opening} ${vote}`), roster, agenda);
    expect(voteOf(reading.decisions[0], "evans")).toMatchObject({ vote: "absent", settledBy: "not-called" });
    expect(voteOf(reading.decisions[0], "evans")?.settledWhy).toBeUndefined();
  });
});

const heading = "We are now moving to item 2.1, an ordinance adopting the annual budget for the harbor district. Are there any speakers on this item? Seeing none.";
const rest = "Councilmember Clark? Aye. Councilmember Davis? Aye. And Councilmember Evans? Aye.";

describe("the first call, said at the end of the sentence that states the motion", () => {
  it("is read after a colon, with its answer", () => {
    const words = say(`${heading} And so with that motion by Councilmember Davis, seconded by Councilmember Evans, on roll for this: Councilmember Adams, aye. Baker, aye. Councilmember Clark, aye. Councilmember Davis, aye. And Councilmember Evans, aye. Item 2.1 is approved with 5 ayes.`);
    const [call] = findRollCalls(words, roster);
    expect(answers(call)).toEqual(["adams=aye", "baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
    expect(call.leadText.endsWith("on roll for this:")).toBe(true);
    expect(votersOf(readMeeting(words, roster, agenda).decisions[0], "aye")).toEqual(["adams", "baker", "clark", "davis", "evans"]);
  });

  it("is read after a comma, with its answer in the next sentence", () => {
    const words = say(`${heading} Motion by Councilmember Davis, second by Councilmember Evans. To approve this item, Councilmember Adams? Aye. Councilmember Baker? Nay. ${rest} Motion passes with a vote of 4 ayes, 1 no.`);
    const [call] = findRollCalls(words, roster);
    expect(answers(call)).toEqual(["adams=aye", "baker=no", "clark=aye", "davis=aye", "evans=aye"]);
  });

  it("is not read from a member being thanked, or from the names of the mover and the seconder", () => {
    const thanked = say(`${heading} Thank you, Councilmember Adams. Aye. Councilmember Baker? Aye. ${rest} Motion passes with a vote of 5 ayes.`);
    expect(answers(findRollCalls(thanked, roster)[0])).toEqual(["baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
    const moved = say(`${heading} There is a motion by Councilmember Davis, Councilmember Adams. Councilmember Baker? Aye. ${rest} Motion passes with a vote of 4 ayes.`);
    expect(answers(findRollCalls(moved, roster)[0])).toEqual(["baker=aye", "clark=aye", "davis=aye", "evans=aye"]);
  });
});

describe("an answer given in a sentence", () => {
  const lead = `${heading} Motion by Councilmember Davis, second by Councilmember Evans.`;

  it("is read from “Is excused.” after the member's name", () => {
    const words = say(`${lead} Councilmember Adams? Aye. Councilmember Baker? Is excused. ${rest} Motion passes with a vote of 4 ayes, 1 excused.`);
    const [call] = findRollCalls(words, roster);
    expect(answers(call)).toEqual(["adams=aye", "baker=excused", "clark=aye", "davis=aye", "evans=aye"]);
    expect(call.calls[1]).toMatchObject({ settledBy: "heard", heard: "excused." });
  });

  it("is not read from a question that starts the same way", () => {
    const words = say(`${lead} Councilmember Adams? Aye. Councilmember Baker? Is she on the line? ${rest} Motion passes with a vote of 4 ayes.`);
    expect(findRollCalls(words, roster)[0].calls[1]).toMatchObject({ memberId: "baker", settledBy: null });
  });

  it("is read from “my answer is no” when the clerk has just spoken to that member by name", () => {
    const words = say(`${lead} Councilmember Adams? Aye. Councilmember Baker? Councilmember Baker? Councilmember Baker, you need to unmute yourself. No, my answer is no. Did you hear me? Yes. I'm sorry. Yes. ${rest} Motion passes with a vote of 4 ayes, 1 no.`);
    const reading = readMeeting(words, roster, agenda);
    expect(voteOf(reading.decisions[0], "baker")).toMatchObject({ vote: "no", settledBy: "heard" });
    expect(reading.decisions[0].tally).toMatchObject({ ayes: 4, noes: 1, blank: 0 });
    const direct = say(`${lead} Councilmember Adams? Aye. Councilmember Baker? My vote is no. ${rest} Motion passes with a vote of 4 ayes, 1 no.`);
    expect(answers(findRollCalls(direct, roster)[0])).toEqual(["adams=aye", "baker=no", "clark=aye", "davis=aye", "evans=aye"]);
  });

  it("is not read when the sentence says two different things, or when nobody was spoken to", () => {
    const two = say(`${lead} Councilmember Adams? Aye. Councilmember Baker? Councilmember Baker, you need to unmute yourself. Yes, my answer is no. ${rest} Motion passes.`);
    expect(findRollCalls(two, roster)[0].calls.find((call) => call.memberId === "baker" && call.answer !== null)).toBeUndefined();
    // Other words came between the call and the sentence, and the clerk did not speak to Baker again.
    const later = say(`${lead} Councilmember Adams? Aye. Councilmember Baker? Hold on one second, we have some feedback on the line. My answer is no. ${rest} Motion passes.`);
    expect(findRollCalls(later, roster)[0].calls.find((call) => call.memberId === "baker" && call.answer !== null)).toBeUndefined();
  });
});

describe("two names called back to back, then two answers", () => {
  const lead = "Madam Clerk, roll call on item 2.1.";

  it("gives both members the answer when the two answers are the same", () => {
    const words = say(`${lead} Adams? Aye. Baker? Clark? Nay. Nay. Davis? Aye. Evans? Aye. 3 ayes, 2 nays. Item 2.1 has been adopted.`);
    const [call] = findRollCalls(words, roster);
    expect(answers(call)).toEqual(["adams=aye", "baker=no", "clark=no", "davis=aye", "evans=aye"]);
    expect(call.problems.some((problem) => problem.includes("with no name before it"))).toBe(false);
    const reading = readMeeting(words, roster, agenda);
    expect(reading.decisions[0].tally).toMatchObject({ ayes: 3, noes: 2, blank: 0 });
    expect(reading.decisions[0].checks.matchesAnnouncement).toBe(true);
  });

  it("does not share out two answers that differ", () => {
    const words = say(`${lead} Adams? Aye. Baker? Clark? Nay. Aye. Davis? Aye. Evans? Aye. Item 2.1 has been adopted.`);
    const [call] = findRollCalls(words, roster);
    expect(call.calls.find((entry) => entry.memberId === "baker")).toMatchObject({ answer: null, settledBy: null });
    expect(call.calls.find((entry) => entry.memberId === "clark")).toMatchObject({ answer: "no" });
    expect(call.problems.some((problem) => problem.includes("with no name before it"))).toBe(true);
  });

  it("leaves the first member unanswered when there is only one answer", () => {
    const words = say(`${lead} Adams? Aye. Baker? Clark? Nay. Davis? Aye. Evans? Aye. Item 2.1 has been adopted.`);
    const [call] = findRollCalls(words, roster);
    expect(answers(call)).toEqual(["adams=aye", "baker=-", "clark=no", "davis=aye", "evans=aye"]);
  });
});
