// Three decisions that were not found in the Denver meetings of April to August 2026, each one roll
// call, tested on made-up words: a number of a block list said with its kind out of the agenda's
// order (12691), a remark that somebody will abstain before a roll call that carries the abstention
// (12639), and a nomination with no number said (12761). The council and its agenda are invented.
// Each rule has the cases it must refuse.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Decision, Member, Reading, Word } from "../../convex/reader/index";
import { ABSTENTION_HEARD } from "../../convex/reader/read";
import { filesOf } from "./helpers";

const names = ["Adams", "Baker", "Clark", "Davis", "Evans"];
const roster: Member[] = names.map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

const agenda: AgendaLine[] = [
  { id: "n1", order: 0.5, agendaNumber: null, fileNumber: "31-0400", title: "Nomination of Acting President Pro-Tem", matterType: "Nomination" },
  { id: "h0", order: 0.7, agendaNumber: null, fileNumber: null, title: "PROCLAMATIONS", matterType: null },
  { id: "p1", order: 0.8, agendaNumber: null, fileNumber: "31-0405", title: "A proclamation honoring the volunteers of the Harbor Library", matterType: "Proclamation" },
  { id: "h1", order: 1, agendaNumber: null, fileNumber: null, title: "RESOLUTIONS", matterType: null },
  { id: "r1", order: 2, agendaNumber: null, fileNumber: "31-0412", title: "A resolution approving a proposed agreement with Harbor Paving for street repairs", matterType: "Resolution" },
  { id: "r2", order: 3, agendaNumber: null, fileNumber: "31-0413", title: "A resolution approving the appointment of Dana Whitlock to the Library Board", matterType: "Resolution" },
  { id: "r3", order: 4, agendaNumber: null, fileNumber: "31-0414", title: "A resolution approving the appointment of Lee Okafor to the Library Board", matterType: "Resolution" },
  { id: "r4", order: 5, agendaNumber: null, fileNumber: "31-0415", title: "A resolution approving the appointment of Ines Varga to the Library Board", matterType: "Resolution" },
  { id: "h2", order: 8, agendaNumber: null, fileNumber: null, title: "BILLS FOR FINAL CONSIDERATION", matterType: null },
  { id: "b1", order: 9, agendaNumber: null, fileNumber: "31-0335", title: "A bill for an ordinance vacating the alley behind Mill Street", matterType: "Bill" },
];

const welcome = "Good evening and welcome to this meeting of the council. We have a full agenda tonight and I thank everyone for their patience.";
const opening = `${welcome} Madam Secretary, roll call. ${names.map((name, index) => `${index === 0 ? "Council members " : ""}${name}? Here.`).join(" ")} 5 members present. There are 5 members present. Thank you.`;
const calls = (said: Record<string, string> = {}) => names.map((name, index) => `${index === 0 ? "Council members " : ""}${name}? ${said[name] ?? "Aye."}`).join(" ");
const reminder =
  "Thank you. Council members, remember that this is a block vote and you will need to vote aye. Otherwise this is your last chance to call something out for a separate vote, and I see nobody in the queue, so we will go ahead. Thank you, Council Member Evans, for reading all of that into the record for us tonight.";
const motion = "I move that the proclamation and the resolutions be adopted and the bills on final consideration do pass in a block for the following items:";
const read = (text: string, lines: AgendaLine[] = agenda): Reading => readMeeting(say(text), roster, lines);
const block = (list: string) => read(`${opening} ${motion} Series 31, ${list} ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls()} 5 ayes. 5 ayes. The proclamation and the resolutions have been adopted and the bills do pass.`);
const notes = (reading: Reading) => reading.rollCalls.flatMap((rollCall) => rollCall.problems);
const tied = (reading: Reading) => reading.decisions.flatMap((decision) => filesOf(decision));
const of = (decision: Decision, member: string) => decision.votes.find((vote) => vote.memberId === member);

describe("a number of an announced list said with what it is, out of the agenda's order", () => {
  const listed = ["31-0412", "31-0413", "31-0414", "31-0415", "31-0335"];

  it("is listed when the agenda agrees about what it is", () => {
    // Denver 12691, 1:14:36: "0601, 0563, 0564. And the proclamation, 0643. 0643." The proclamation
    // stands before the resolutions on the agenda. Until 2026-12-28 it was taken as misheard.
    const reading = block("0412, 0413, 0414, 0415 and 0335. And the proclamation, 0405.");
    expect(tied(reading).sort()).toEqual([...listed, "31-0405"].sort());
    expect(notes(reading).some((note) => note.includes("out of the agenda's order"))).toBe(false);
  });

  it("refuses: no word says what it is", () => {
    const reading = block("0412, 0413, 0414, 0415 and 0335. And 0405.");
    expect(tied(reading)).toEqual(listed);
    expect(notes(reading)).toContain("31-0405 was read in the list of items out of the agenda's order, which the rest of the list follows; it is not listed.");
  });

  it("refuses: the agenda says it is something else", () => {
    // "the bill, 0405": 31-0405 is a proclamation. The number was misheard, or the word was.
    const reading = block("0412, 0413, 0414, 0415 and 0335. And the bill, 0405.");
    expect(tied(reading)).toEqual(listed);
  });
});

describe("a remark before a roll call that somebody will abstain, naming nobody", () => {
  const remark = "And I am sorry that I am going to have to abstain because my firm does business with them. Thanks. Seeing no other comments by members of council,";
  const on = (called: string, announced: string) => `${opening} Council Member Adams, will you please put Council Resolution 31-0412 on the floor? I move that Council Resolution 31-0412 be adopted. Second. ${remark} Madam Secretary, roll call. ${called} ${announced} Council Resolution 31-0412 has been adopted.`;

  it("does not stop the roll call when an abstention is heard in it and the count is met by the answers heard", () => {
    // Denver 12639, 0:20:10: "sorry that I'm going to have to abstain because I'm incredibly supportive
    // of this", then "Sawyer, abstain." and "11 ayes" with eleven heard. Until 2026-12-28 no decision
    // was made from that roll call.
    const reading = read(on(calls({ Baker: "Abstain." }), "4 ayes. 4 ayes."));
    expect(tied(reading)).toEqual(["31-0412"]);
    expect(of(reading.decisions[0], "baker")).toMatchObject({ vote: "abstain", settledBy: "heard" });
    expect(of(reading.decisions[0], "adams")).toMatchObject({ vote: "aye", settledBy: "heard" });
    expect(notes(reading)).toContain(ABSTENTION_HEARD);
  });

  it("refuses: no abstention is heard in the roll call", () => {
    // Whoever said it answered something else as the transcript has it: one answer is not what it seems.
    const reading = read(on(calls(), "5 ayes. 5 ayes."));
    expect(reading.decisions).toEqual([]);
    expect(notes(reading)).toContain("No decisions are made from this roll call, because its motion notes a vote that could not be read.");
  });

  it("refuses: the count is not met by the answers heard", () => {
    // Four ayes heard and three announced: a vote is one too many, and the remark may be about it.
    const reading = read(on(calls({ Baker: "Abstain." }), "3 ayes. 3 ayes."));
    expect(reading.decisions).toEqual([]);
  });
});

describe("a nomination or an election with no number said", () => {
  const nominated = (words: string) => `${opening} The floor is now open for nominations. Council Member Adams. ${words} Thank you. It has been moved and seconded. Roll call. ${calls()} 5 ayes. Council Member Baker will now preside.`;

  it("is on the agenda's line for that office, named on the floor by whoever nominates", () => {
    // Denver 12761, 0:04:19: "I nominate Councilmember Gonzalez Gutierrez to serve as acting president
    // pro tem." for the line "Nomination of Acting President Pro-Tem". Until 2026-12-28 the roll call
    // was tied to nothing.
    const reading = read(nominated("I nominate Council Member Baker to serve as acting president pro tem."));
    expect(tied(reading)).toEqual(["31-0400"]);
    expect(reading.decisions[0].items[0].how).toBe("title");
    expect(of(reading.decisions[0], "clark")).toMatchObject({ vote: "aye", settledBy: "heard" });
  });

  it("takes the longer office when one office's words begin another's", () => {
    const two: AgendaLine[] = [
      { id: "e1", order: 0.3, agendaNumber: null, fileNumber: "31-0398", title: "Election of Council President", matterType: "Election" },
      { id: "e2", order: 0.4, agendaNumber: null, fileNumber: "31-0399", title: "Election of Council President Pro-Tem", matterType: "Election" },
      ...agenda.slice(1),
    ];
    const reading = read(nominated("I move that Council Member Baker be elected to serve as council president pro tem for the coming term."), two);
    expect(tied(reading)).toEqual(["31-0399"]);
  });

  it("refuses: the office is not said", () => {
    const reading = read(nominated("I nominate Council Member Baker."));
    expect(reading.decisions).toEqual([]);
  });

  it("refuses: something else is moved after the sentence that nominates", () => {
    // The roll call may be on that motion, which names no item.
    const reading = read(nominated("I nominate Council Member Baker to serve as acting president pro tem. Before that, I move that we excuse Council Member Evans from the rest of the meeting. Second."));
    expect(reading.decisions).toEqual([]);
  });

  it("refuses: an item has been named by number since the roll call before", () => {
    const reading = read(nominated("Council Resolution 31-0412 will come later. I nominate Council Member Baker to serve as acting president pro tem."));
    expect(tied(reading)).not.toContain("31-0400");
  });
});
