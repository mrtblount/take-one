// Roll calls read from real excerpts. Each test names the awkward thing in the excerpt and asserts
// exactly what the reader makes of it.

import { describe, expect, it } from "vitest";
import { answerOf, findRollCalls } from "../../convex/reader/index";
import { answers, excerpt } from "./helpers";

describe("answerOf", () => {
  it("maps answer words and nothing else", () => {
    expect(answerOf("Aye.")).toBe("aye");
    expect(answerOf("Yes")).toBe("aye");
    expect(answerOf("Nay.")).toBe("no");
    expect(answerOf("No.")).toBe("no");
    expect(answerOf("Here.")).toBe("present");
    expect(answerOf("Present.")).toBe("present");
    expect(answerOf("Abstain.")).toBe("abstain");
    expect(answerOf("excused")).toBe("excused");
    expect(answerOf("Right.")).toBeNull();
    expect(answerOf("May.")).toBeNull();
    expect(answerOf("Flynn?")).toBeNull();
  });
});

describe("attendance", () => {
  it("settles a name with no answer by the count of members present, and reads a misheard name from the order", () => {
    const { words, roster } = excerpt("denver-13100-attendance");
    const [call] = findRollCalls(words, roster);
    expect(call.kind).toBe("attendance");
    expect(call.announcement?.present).toBe(13);
    expect(call.calls).toHaveLength(13);
    const gilmore = call.calls.find((entry) => entry.memberId === "gilmore");
    expect(gilmore).toMatchObject({ answer: "present", heard: null, settledBy: "count" });
    const watson = call.calls.find((entry) => entry.memberId === "watson");
    expect(watson).toMatchObject({ calledAs: "Hudson", answer: "present", settledBy: "heard" });
    expect(call.notCalled).toEqual([]);
  });

  it("leaves two uncertain members unsettled when the count leaves room for only one of them", () => {
    const { words, roster } = excerpt("denver-13112-attendance");
    const [call] = findRollCalls(words, roster);
    expect(call.kind).toBe("attendance");
    expect(call.announcement?.present).toBe(12);
    const lewis = call.calls.find((entry) => entry.memberId === "lewis");
    const hinds = call.calls.find((entry) => entry.memberId === "hinds");
    expect(lewis).toMatchObject({ answer: null, heard: "Zip", settledBy: null });
    expect(hinds).toMatchObject({ calledAs: "Hines", answer: null, heard: null, settledBy: null });
    expect(call.calls.filter((entry) => entry.answer === "present")).toHaveLength(11);
  });

  it("marks members who gave no answer absent when the count is complete without them, and ignores an answer with no name", () => {
    const { words, roster } = excerpt("pittsburgh-12187-meeting");
    const [attendance] = findRollCalls(words, roster);
    expect(attendance.kind).toBe("attendance");
    expect(attendance.announcement?.present).toBe(5);
    expect(answers(attendance)).toEqual(["charland=present", "coghill=absent", "gross=absent", "mosley=present", "salinetro=present", "strassburger=present", "warwick=absent", "wilson=absent", "lavelle=present"]);
    expect(attendance.calls.find((entry) => entry.memberId === "coghill")?.settledBy).toBe("count");
    expect(attendance.problems.some((problem) => problem.includes("with no name before it"))).toBe(true);
  });

  it("reads an attendance the clerk states rather than calls", () => {
    const { words, roster } = excerpt("oakland-9622-attendance");
    const [call] = findRollCalls(words, roster);
    expect(call.kind).toBe("attendance");
    expect(answers(call)).toEqual(["fife=excused", "gallo=present", "houston=present", "ramachandran=present", "unger=present", "wang=present", "jenkins=present"]);
    expect(call.notCalled).toEqual(["brown"]);
    expect(call.announcement?.present).toBe(6);
  });
});

describe("votes", () => {
  it("is not fooled by a voice vote", () => {
    const { words, roster } = excerpt("pittsburgh-12187-voice-vote");
    expect(findRollCalls(words, roster)).toEqual([]);
  });

  it("follows the clerk's correction: Watson— sorry, Sawyer?", () => {
    const { words, roster } = excerpt("denver-13100-correction");
    const [call] = findRollCalls(words, roster);
    expect(call.kind).toBe("vote");
    expect(answers(call)).toEqual(["flynn=aye", "hinds=aye", "kashmann=aye", "torres=aye", "alvidrez=aye", "gilmore=aye", "gonzales-gutierrez=aye", "lewis=aye", "mejia=aye", "sandoval=aye", "sawyer=aye", "watson=aye", "romero-campbell=aye"]);
    expect(call.announcement).toMatchObject({ ayes: 13, result: "passed", resultWords: "has passed" });
  });

  it("takes an unclear answer as an aye only because 13 ayes were announced", () => {
    const { words, roster } = excerpt("denver-13100-right");
    const [call] = findRollCalls(words, roster);
    const flynn = call.calls[0];
    expect(flynn).toMatchObject({ memberId: "flynn", answer: "aye", heard: "Right", settledBy: "count" });
    expect(call.calls.filter((entry) => entry.settledBy === "heard")).toHaveLength(12);
    expect(call.announcement?.ayes).toBe(13);
  });

  it("reads through an interruption in the middle of the roll call", () => {
    const { words, roster } = excerpt("denver-13100-pay-raise");
    const [call] = findRollCalls(words, roster);
    expect(answers(call)).toEqual(["flynn=aye", "hinds=aye", "kashmann=aye", "torres=aye", "alvidrez=no", "gilmore=no", "gonzales-gutierrez=no", "lewis=no", "mejia=no", "sandoval=aye", "sawyer=aye", "watson=aye", "romero-campbell=aye"]);
    expect(call.calls.find((entry) => entry.memberId === "alvidrez")?.calledAs).toBe("Avitrez");
    expect(call.announcement).toMatchObject({ ayes: 8, noes: null, result: "passed", resultWords: "has been ordered published" });
    expect(call.leadText).toContain("roll call on the publication of Council Bill 26-1762");
  });

  it("handles a repeated name, an answer with no name, and a count that contradicts what was heard", () => {
    const { words, roster } = excerpt("denver-13100-amendments");
    const calls = findRollCalls(words, roster);
    expect(calls).toHaveLength(3);
    const second = calls[1];
    // "Flynn? May." is not an answer word. The 7 nays announced are two more than were heard clearly, so an
    // answer heard as an aye was misheard too, and with the count against the hearing "May." is not stated.
    expect(second.calls[0]).toMatchObject({ memberId: "flynn", answer: null, heard: "May", settledBy: null });
    // Cashman is asked to repeat: one call, one answer.
    expect(second.calls.filter((entry) => entry.memberId === "kashmann")).toHaveLength(1);
    // The "No." after it has no name; in the calling order of the roll call before, only Sawyer falls there.
    const sawyer = second.calls.find((entry) => entry.memberId === "sawyer");
    expect(sawyer).toMatchObject({ calledAs: "", matchedBy: "position", answer: "no", settledBy: "heard" });
    expect(second.announcement).toMatchObject({ noes: 7, ayes: null, result: "failed", resultWords: "has not been amended" });
    expect(second.problems.some((problem) => problem.includes("7 noes"))).toBe(true);
  });

  it("reads Torres from the calling order when the name is heard as Juarez", () => {
    const { words, roster } = excerpt("denver-13100-late");
    const calls = findRollCalls(words, roster);
    expect(calls).toHaveLength(3);
    const torres = calls[2].calls.find((entry) => entry.memberId === "torres");
    expect(torres).toMatchObject({ calledAs: "Juarez", matchedBy: "position", answer: "aye" });
    // Hinds is called without an answer in the first, and not called at all after that.
    expect(calls[0].calls.find((entry) => entry.memberId === "hinds")).toMatchObject({ calledAs: "Hynes", answer: null });
    expect(calls[1].notCalled).toEqual(["hinds"]);
    // "Watson. Aye. I'm so sorry. Lewis. Aye. ... Watson. Aye.": one call for Watson.
    expect(calls[1].calls.filter((entry) => entry.memberId === "watson")).toHaveLength(1);
  });

  it("gives an answer with no name to the one member the calling order leaves", () => {
    const { words, roster } = excerpt("denver-13112-early");
    const calls = findRollCalls(words, roster);
    expect(calls).toHaveLength(2);
    const gilmore = calls[1].calls.find((entry) => entry.memberId === "gilmore");
    expect(gilmore).toMatchObject({ calledAs: "", matchedBy: "position", answer: "aye" });
    expect(calls[1].announcement).toMatchObject({ ayes: 12, result: "passed", resultWords: "may be introduced" });
  });

  it("reads a member excused inside the roll call and the count that says so", () => {
    const { words, roster } = excerpt("oakland-9622-excused");
    const [call] = findRollCalls(words, roster);
    expect(answers(call)).toEqual(["brown=aye", "fife=excused", "gallo=aye", "houston=aye", "ramachandran=aye", "unger=aye", "wang=aye", "jenkins=aye"]);
    expect(call.announcement).toMatchObject({ ayes: 7, excused: 1, result: "passed" });
  });

  it("settles the chair's lost answer from the count and notes who the clerk names as the no", () => {
    const { words, roster } = excerpt("oakland-9622-urgency");
    const [urgency, item] = findRollCalls(words, roster);
    const jenkins = urgency.calls.find((entry) => entry.memberId === "jenkins");
    expect(jenkins).toMatchObject({ answer: "aye", heard: null, settledBy: "count" });
    expect(urgency.announcement).toMatchObject({ ayes: 7, noes: 1, result: "passed" });
    expect(urgency.announcement?.named).toEqual([{ answer: "no", memberIds: ["gallo"], complete: true }]);
    expect(answers(item)).toEqual(["brown=aye", "fife=aye", "gallo=no", "houston=aye", "ramachandran=aye", "unger=aye", "wang=aye", "jenkins=aye"]);
  });

  it("keeps one call when the clerk repeats a name after Sorry", () => {
    const { words, roster } = excerpt("oakland-9622-hearings");
    const calls = findRollCalls(words, roster);
    expect(calls).toHaveLength(6);
    for (const call of calls) expect(call.calls).toHaveLength(8);
    // "Council Member Gallo. Aye. Sorry, Council Member Gallo." and "Councilmember Gallo. Councilmember Houston. Aye."
    expect(calls[1].calls.find((entry) => entry.memberId === "gallo")).toMatchObject({ answer: "aye", settledBy: "heard" });
    expect(calls[2].calls.find((entry) => entry.memberId === "gallo")).toMatchObject({ answer: "aye", heard: null, settledBy: "count" });
    expect(calls[1].calls.find((entry) => entry.memberId === "fife")?.calledAs).toBe("Five");
  });

  it("reads members' own exceptions and the counts announced item by item", () => {
    const { words, roster } = excerpt("pittsburgh-12187-meeting");
    const [, vote] = findRollCalls(words, roster);
    expect(vote.kind).toBe("vote");
    expect(answers(vote)).toEqual(["charland=aye", "coghill=aye", "gross=aye", "mosley=aye", "salinetro=aye", "strassburger=aye", "warwick=aye", "wilson=aye", "lavelle=aye"]);
    expect(vote.calls.find((entry) => entry.memberId === "salinetro")).toMatchObject({ calledAs: "Don Mitchell", matchedBy: "position" });
    expect(vote.calls.find((entry) => entry.memberId === "coghill")?.calledAs).toBe("Conkell");
    const gross = vote.calls.find((entry) => entry.memberId === "gross");
    expect(gross?.heard).toBe("Aye on all other bills.");
    expect(gross?.exceptions.map((exception) => [exception.answer, exception.refs, exception.saidBy])).toEqual([
      ["no", ["2026-1123"], "member"],
      ["no", ["2026-1124"], "member"],
    ]);
    expect(vote.calls.find((entry) => entry.memberId === "mosley")?.exceptions.map((exception) => exception.refs)).toEqual([["1123", "1124"]]);
    expect(vote.announcement).toMatchObject({ ayes: 9, result: "passed", resultWords: "is passed" });
    expect(vote.announcement?.byRef).toEqual([
      { ref: "2026-1123", ayes: 6, noes: 3 },
      { ref: "1124", ayes: 6, noes: 3 },
    ]);
  });

  it("reads the exceptions a clerk notes inside the motion", () => {
    const { words, roster } = excerpt("oakland-9622-consent");
    const [call] = findRollCalls(words, roster);
    expect(call.leadText).toContain("to approve the consent calendar");
    expect(call.exceptions.map((exception) => [exception.memberId, exception.answer, exception.refs, exception.saidBy])).toEqual([
      ["houston", "no", ["6.5"], "clerk"],
      ["jenkins", "abstain", ["6.6", "6.14"], "clerk"],
      ["ramachandran", "abstain", ["6.6", "6.14"], "clerk"],
    ]);
    expect(call.calls.every((entry) => entry.answer === "aye")).toBe(true);
  });
});
