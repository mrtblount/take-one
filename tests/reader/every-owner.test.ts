// A count that is short of the answers heard, when more members could own the missing votes than
// there are votes missing. Tested on made-up words; the council and its agenda are invented. The rule
// is in count.ts (settleVotes, settleAttendance) and rollcalls.ts (`gone`); Denver 12714 of 18 May
// 2026 is the meeting it came from, where two members were exchanged on a block of 28 bills.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Decision, Member, Word } from "../../convex/reader/index";
import { analyse } from "../../convex/reader/rollcalls";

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

const roll = (called: string, present: number) => `Good morning. Would the clerk please take the roll? ${called} ${present} members present.`;
const everyoneHere = roll("Adams? Here. Baker? Here. Clark? Here. Davis? Here. Evans? Here.", 5);
const on = (item: string, called: string, announced: string) => `Madam Clerk, roll call on item ${item}. ${called} ${announced} Item ${item} has been adopted.`;
// The last vote of each made-up meeting: every member is named and answers. A member named in no roll
// call of a meeting is another matter (rollcalls.ts, namedInNoRollCall), and is not what is tested here.
const everyoneVotes = on("1.1", "Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye.", "5 ayes. 5 ayes.");
const read = (text: string) => readMeeting(say(`${text} ${everyoneVotes}`), roster, agenda);
const of = (decision: Decision, member: string) => decision.votes.find((vote) => vote.memberId === member);
/** How the roll call of attendance was settled, member by member. */
const attendance = (text: string) => {
  const settled = analyse(say(`${text} ${everyoneVotes}`), roster).settled[0];
  return Object.fromEntries(roster.map((member, m) => [member.id, settled[m]]));
};

describe("the count of members present, short of the answers heard", () => {
  it("is nobody's when a member called without an answer and a member whose name was not heard could each be the one missing", () => {
    // Denver 12714, 0:03:08: "12 members present", ten heard, two called with nothing written after
    // them, and a thirteenth whose name the transcript lost. Here: four present, three heard, Baker
    // called with no answer and Evans not named. Until 2026-12-28 Baker was "present by count" and
    // Evans absent.
    const settled = attendance(roll("Adams? Here. Baker? Clark? Here. Davis? Here.", 4));
    expect(settled.baker).toMatchObject({ vote: null, settledBy: null });
    expect(settled.baker.blank).toBe("No answer could be heard. 4 members were announced present and 3 answered; more than one member could be the missing one.");
    expect(settled.evans).toMatchObject({ vote: null, settledBy: null });
    expect(settled.evans.blank).toBe("The name was not heard in this roll call. 4 members were announced present and 3 answered; more than one member could be the missing one.");
  });

  it("is theirs when every member who could be missing is needed", () => {
    // Five present, three heard: the two not heard are both needed.
    const settled = attendance(roll("Adams? Here. Baker? Clark? Here. Davis? Here.", 5));
    expect(settled.baker).toMatchObject({ vote: "present", settledBy: "count" });
    expect(settled.evans).toMatchObject({ vote: "present", settledBy: "count" });
  });

  it("leaves a member absent when it is complete without them", () => {
    const settled = attendance(roll("Adams? Here. Baker? Clark? Here. Davis? Here. Evans? Here.", 4));
    expect(settled.baker).toMatchObject({ vote: "absent", settledBy: "count" });
    const unnamed = attendance(roll("Adams? Here. Clark? Here. Davis? Here. Evans? Here.", 4));
    expect(unnamed.baker).toMatchObject({ vote: "absent", settledBy: "not-called" });
  });
});

describe("a count of votes, short by fewer votes than there are members who could own them", () => {
  it("gives the missing aye to neither of two members whose names were not heard (Denver 12714)", () => {
    // At the start Baker is called and nothing comes back, and Evans is not named: one of them is
    // away and the words do not say which. Then "4 ayes" with three heard and neither name. Until
    // 2026-12-28 Baker, taken as present by the count at the start, was given the aye and Evans was
    // printed absent: the two exchanged, if Evans was the one in the room.
    const reading = read(`${roll("Adams? Here. Baker? Clark? Here. Davis? Here.", 4)} ${on("2.1", "Adams? Aye. Clark? Aye. Davis? Aye.", "4 ayes. 4 ayes.")}`);
    expect(reading.decisions).toHaveLength(2);
    for (const member of ["baker", "evans"]) {
      expect(of(reading.decisions[0], member)).toMatchObject({ vote: null, settledBy: null });
      expect(of(reading.decisions[0], member)?.blankReason).toContain("The name was not heard in this roll call. The clerk announced 4 ayes and 3 were heard; more than one member could be the missing aye.");
    }
  });

  it("does not take a member as away for a call that got no answer while that count was itself short", () => {
    // Denver 12714, 0:54:28 and 0:56:56. First vote: Baker is called and nothing comes back, Evans is
    // not named, four ayes announced and three heard: one of the two voted. Second vote: neither is
    // named, four ayes and three heard again. Until 2026-12-28 the call without an answer made Baker
    // "not expected", so Evans was given the aye and Baker was printed absent.
    const first = on("2.1", "Adams? Aye. Baker? Clark? Aye. Davis? Aye.", "4 ayes. 4 ayes.");
    const second = on("1.2", "Adams? Aye. Clark? Aye. Davis? Aye.", "4 ayes. 4 ayes.");
    const reading = read(`${everyoneHere} ${first} ${second}`);
    expect(reading.decisions).toHaveLength(3);
    for (const decision of reading.decisions.slice(0, 2)) {
      expect(of(decision, "baker")).toMatchObject({ vote: null, settledBy: null });
      expect(of(decision, "evans")).toMatchObject({ vote: null, settledBy: null });
    }
    expect(of(reading.decisions[1], "baker")?.blankReason).toContain("more than one member could be the missing aye");
  });

  it("gives it to all of them when all are needed", () => {
    // Five seats and "5 ayes": whoever was not heard voted aye, a name lost before or not.
    const first = on("2.1", "Adams? Aye. Baker? Clark? Aye. Davis? Aye.", "4 ayes. 4 ayes.");
    const second = on("1.2", "Adams? Aye. Clark? Aye. Davis? Aye.", "5 ayes. 5 ayes.");
    const reading = read(`${everyoneHere} ${first} ${second}`);
    expect(of(reading.decisions[1], "baker")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(of(reading.decisions[1], "evans")).toMatchObject({ vote: "aye", settledBy: "count" });
  });
});

describe("a member the words have established as away is not one who could own a missing vote", () => {
  it("absent at the start by a count that was complete without them", () => {
    // Baker is called at the start and nothing comes back; four present and four heard. Later Davis is
    // called and nothing comes back, four ayes and three heard: the fourth is Davis's.
    const reading = read(`${roll("Adams? Here. Baker? Clark? Here. Davis? Here. Evans? Here.", 4)} ${on("2.1", "Adams? Aye. Clark? Aye. Davis? Evans? Aye.", "4 ayes. 4 ayes.")}`);
    expect(of(reading.decisions[0], "davis")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(of(reading.decisions[0], "baker")).toMatchObject({ vote: "absent", settledBy: "not-called" });
  });

  it("called in a vote with nothing coming back, while that count was complete without them", () => {
    const first = on("2.1", "Adams? Aye. Baker? Clark? Aye. Davis? Aye. Evans? Aye.", "4 ayes. 4 ayes.");
    const second = on("1.2", "Adams? Aye. Clark? Aye. Davis? Evans? Aye.", "4 ayes. 4 ayes.");
    const reading = read(`${everyoneHere} ${first} ${second}`);
    expect(of(reading.decisions[1], "davis")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(of(reading.decisions[1], "baker")).toMatchObject({ vote: "absent", settledBy: "not-called" });
  });

  it("not named in a roll call whose count was complete without them", () => {
    // First vote: Baker is called with no answer and Evans is not named, one aye missing: open. Second
    // vote: complete without Baker, who is not named. Third: Davis gets no answer, one aye missing,
    // and Baker, away since the second, is not asked.
    const first = on("2.1", "Adams? Aye. Baker? Clark? Aye. Davis? Aye.", "4 ayes. 4 ayes.");
    const second = on("1.2", "Adams? Aye. Clark? Aye. Davis? Aye. Evans? Aye.", "4 ayes. 4 ayes.");
    const third = on("1.3", "Adams? Aye. Clark? Aye. Davis? Evans? Aye.", "4 ayes. 4 ayes.");
    const reading = read(`${everyoneHere} ${first} ${second} ${third}`);
    expect(reading.decisions).toHaveLength(4);
    // Where nothing is missing, a member the words left open is away, as before.
    expect(of(reading.decisions[1], "baker")).toMatchObject({ vote: "absent", settledBy: "not-called" });
    expect(of(reading.decisions[2], "davis")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(of(reading.decisions[2], "baker")).toMatchObject({ vote: "absent", settledBy: "not-called" });
  });
});

describe("a member named in no roll call, when calls that match nobody are answered in two roll calls or more", () => {
  // Denver 12691: the president is called "Madam President" or "President", which matches nobody on
  // the roster, so she is named in no roll call. Here Evans presides.
  const withThePresident = (called: string) => called.replace("Evans?", "Madam President?");
  const start = roll(withThePresident("Adams? Here. Baker? Here. Clark? Here. Davis? Here. Evans? Here."), 5);
  const first = on("2.1", withThePresident("Adams? Aye. Baker? Aye. Clark? Aye. Davis? Aye. Evans? Aye."), "5 ayes. 5 ayes.");
  // Baker's name is not heard and the president's call is lost: four ayes announced, three heard.
  const short = on("1.2", "Adams? Aye. Clark? Aye. Davis? Aye.", "4 ayes. 4 ayes.");
  const plain = (text: string) => readMeeting(say(text), roster, agenda);

  it("may be the one who owns a missing vote, so it goes to neither", () => {
    // Until 2026-12-28 Baker was given the fourth aye and the president was printed absent.
    const reading = plain(`${start} ${first} ${short}`);
    expect(reading.decisions).toHaveLength(2);
    expect(of(reading.decisions[1], "baker")).toMatchObject({ vote: null, settledBy: null });
    expect(of(reading.decisions[1], "baker")?.blankReason).toContain("more than one member could be the missing aye");
    expect(of(reading.decisions[1], "evans")).toMatchObject({ vote: null, settledBy: null });
  });

  it("is never stated a vote herself, even when every possible owner is needed", () => {
    // Five ayes of five seats, three heard: Baker has one of the two missing. The member named in no
    // roll call is still not stated.
    const reading = plain(`${start} ${first} ${on("1.2", "Adams? Aye. Clark? Aye. Davis? Aye.", "5 ayes. 5 ayes.")}`);
    expect(of(reading.decisions[1], "baker")).toMatchObject({ vote: "aye", settledBy: "count" });
    expect(of(reading.decisions[1], "evans")).toMatchObject({ vote: null, settledBy: null });
  });

  it("refuses: a call that matches nobody is answered in one roll call only", () => {
    // One such call may be another member's name badly written. The member named nowhere is then
    // not a possible owner, as before, and the one member not heard has the vote.
    const named = roll("Adams? Here. Baker? Here. Clark? Here. Davis? Here.", 4);
    const reading = plain(`${named} ${first} ${short}`);
    expect(of(reading.decisions[1], "baker")).toMatchObject({ vote: "aye", settledBy: "count" });
  });
});
