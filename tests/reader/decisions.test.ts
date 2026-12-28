// Decisions read from real excerpts: which agenda lines a roll call was on, the kind of motion, each
// member's vote, and where the reader declines to say.

import { describe, expect, it } from "vitest";
import { readMeeting, toExport } from "../../convex/reader/index";
import { NAMED_IN_NO_ROLL_CALL } from "../../convex/reader/rollcalls";
import { decisionsOf, excerpt, filesOf, votersOf } from "./helpers";

function read(name: string) {
  const { words, roster, agenda, meetingKey } = excerpt(name);
  return { reading: readMeeting(words, roster, agenda), roster, meetingKey };
}

describe("linking a roll call to the agenda", () => {
  it("takes the file number from the words that introduce the roll call", () => {
    const { reading, roster } = read("denver-13100-pay-raise");
    expect(reading.unlinked).toEqual([]);
    const [decision] = reading.decisions;
    expect(decision).toMatchObject({ kind: "decision", motion: "passage", result: "passed", resultWords: "has been ordered published", announcedAyes: 8, announcedNoes: null });
    expect(filesOf(decision)).toEqual(["26-1762"]);
    expect(decision.items[0].how).toBe("file-number");
    expect(decision.votes).toHaveLength(roster.length);
    expect(decision.tally).toEqual({ ayes: 8, noes: 5, abstain: 0, excused: 0, absent: 0, blank: 0 });
    expect(votersOf(decision, "no")).toEqual(["alvidrez", "gilmore", "gonzales-gutierrez", "lewis", "mejia"]);
    expect(decision.checks).toEqual({ everyoneAccountedFor: true, matchesAnnouncement: true });
    // The floor runs from where the bill is put on the screens to where the roll call is called.
    expect(decision.floor.to).toBe(reading.rollCalls[0].lead.from);
    expect(decision.floor.to - decision.floor.from).toBeGreaterThan(1500);
  });

  it("calls a motion to take a bill out of order procedural, on the bill the announcement names", () => {
    const { reading } = read("denver-13100-correction");
    const [decision] = reading.decisions;
    expect(decision.motion).toBe("procedural");
    expect(filesOf(decision)).toEqual(["26-1843"]);
    expect(decision.result).toBe("passed");
  });

  it("tells an amendment from the bill as amended", () => {
    const { reading } = read("denver-13100-right");
    expect(reading.decisions[0]).toMatchObject({ motion: "amendment", result: "passed" });
    expect(filesOf(reading.decisions[0])).toEqual(["26-1723"]);
    const block = read("denver-13100-block").reading;
    expect(block.decisions[0]).toMatchObject({ kind: "decision", motion: "passage", result: "passed", announcedAyes: 12 });
    expect(filesOf(block.decisions[0])).toEqual(["26-1540"]);
    expect(votersOf(block.decisions[0], "no")).toEqual(["gilmore"]);
  });

  it("reads a block vote from the list of numbers in the motion", () => {
    const { reading } = read("denver-13100-block");
    const block = reading.decisions[1];
    expect(block).toMatchObject({ kind: "together", motion: "passage", result: "passed", announcedAyes: 13 });
    expect(new Set(block.items.map((item) => item.how))).toEqual(new Set(["block-list"]));
    expect(filesOf(block)).toEqual(["26-1830", "26-1785", "26-1806", "26-1807", "26-1809", "26-1810", "26-1811", "26-1812", "26-1813", "26-1796", "26-1817", "26-1804", "26-1805", "26-1857", "26-1782", "26-1801", "26-1802", "26-1803", "26-1639", "26-1735", "26-1775"]);
    expect(block.tally.ayes).toBe(13);
    expect(block.motionText).toContain("in a block for the following items");
  });

  it("links a procedural vote with no item in its lead from the announcement", () => {
    const { reading } = read("denver-13112-early");
    const [proclamation, suspend] = reading.decisions;
    expect(filesOf(proclamation)).toEqual(["26-1941"]);
    expect(suspend).toMatchObject({ kind: "together", motion: "procedural", result: "passed" });
    expect(filesOf(suspend)).toEqual(["26-1942", "26-1943"]);
    // Hinds is named in neither roll call of this excerpt. He is on the roster of the meeting's day,
    // so he is a member the clerk passed over twice, and each count she announced is complete without
    // him: absent in both, by the rule for a member named in no roll call. (Before rosters went by
    // the day, a member on the list might not have been seated yet, and nothing was stated. In the
    // whole meeting Hinds is called at the opening roll call and does not answer.)
    expect(votersOf(suspend, "absent")).toEqual(["hinds"]);
    for (const decision of [proclamation, suspend]) {
      expect(decision.votes.find((vote) => vote.memberId === "hinds")).toMatchObject({ vote: "absent", settledBy: "not-called", settledWhy: NAMED_IN_NO_ROLL_CALL });
    }
  });

  it("follows Oakland's hearings: opened by one roll call, decided by the next, and leaves one unlinked", () => {
    const { reading } = read("oakland-9622-hearings");
    expect(reading.rollCalls).toHaveLength(6);
    // The third hearing is opened without its number or title being said: nothing ties that roll call to a line.
    expect(reading.unlinked).toEqual([4]);
    expect(reading.decisions.map((decision) => [decision.rollCall, decision.motion, filesOf(decision).join(","), decision.items[0].how])).toEqual([
      [0, "procedural", "27-0229", "agenda-number"],
      [1, "passage", "27-0229", "read-aloud"],
      [2, "procedural", "27-0230", "agenda-number"],
      [3, "passage", "27-0230", "read-aloud"],
      [5, "passage", "27-0227", "read-aloud"],
    ]);
    for (const decision of reading.decisions) expect(decision.tally.ayes).toBe(8);
  });

  it("links the urgency vote and the item's vote to the same supplemental item", () => {
    const { reading } = read("oakland-9622-urgency");
    expect(reading.decisions.map((decision) => [decision.motion, filesOf(decision).join(","), decision.tally.ayes, decision.tally.noes])).toEqual([
      ["procedural", "27-0288", 7, 1],
      ["passage", "27-0288", 7, 1],
    ]);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["gallo"]);
    expect(reading.decisions[0].votes.find((vote) => vote.memberId === "jenkins")).toMatchObject({ vote: "aye", settledBy: "count", heard: null });
  });
});

describe("one roll call, several decisions", () => {
  it("splits Pittsburgh's single roll call by the members' own exceptions", () => {
    const { reading } = read("pittsburgh-12187-meeting");
    const decisions = decisionsOf(reading, 1);
    expect(decisions).toHaveLength(3);
    const [capital, operating, rest] = decisions;
    expect(filesOf(capital)).toEqual(["2026-1123"]);
    expect(filesOf(operating)).toEqual(["2026-1124"]);
    for (const decision of [capital, operating]) {
      expect(decision).toMatchObject({ kind: "decision", motion: "passage", result: "passed", announcedAyes: 6, announcedNoes: 3 });
      expect(votersOf(decision, "no")).toEqual(["gross", "mosley", "warwick"]);
      expect(decision.tally).toMatchObject({ ayes: 6, noes: 3, blank: 0 });
      expect(decision.checks.matchesAnnouncement).toBe(true);
    }
    const gross = capital.votes.find((vote) => vote.memberId === "gross");
    expect(gross).toMatchObject({ vote: "no", settledBy: "exception", heard: "No on item 2026-1123, the capital budget." });
    expect(gross?.exceptionEvidence).not.toBeNull();
    expect(rest).toMatchObject({ kind: "together", result: "passed", announcedAyes: 9 });
    // "Councilperson Strasburger presents Bill Number 1316, reported to Committee..." is the committee's
    // report that presents the bills; the agenda calls it a report of the committee. It is not one of them.
    expect(filesOf(rest)).toEqual(["2026-1121", "2026-1122", "2026-1125", "2026-1126", "2026-1127", "2026-1128", "2026-1129", "2026-1130", "2026-1131", "2026-1132", "2026-1133", "2026-1134"]);
    expect(reading.rollCalls[1].problems.some((problem) => problem.includes("2026-1316") && problem.includes("committee report"))).toBe(true);
    expect(rest.tally).toMatchObject({ ayes: 9, noes: 0 });
    expect(rest.votes.find((vote) => vote.memberId === "salinetro")).toMatchObject({ vote: "aye", calledAs: "Don Mitchell" });
  });

  it("splits the consent calendar by the exceptions noted in the motion, and leaves out items already dispensed with", () => {
    const { reading } = read("oakland-9622-consent");
    const decisions = decisionsOf(reading, 0);
    expect(decisions).toHaveLength(3);
    const [garfield, collision, rest] = decisions;
    expect(filesOf(garfield)).toEqual(["27-0137"]);
    expect(votersOf(garfield, "no")).toEqual(["houston"]);
    expect(garfield.tally).toMatchObject({ ayes: 7, noes: 1 });
    expect(garfield.votes.find((vote) => vote.memberId === "houston")).toMatchObject({ settledBy: "exception", answerAtMs: null });
    // The clerk's words are "abstentions on item 6.6. 14": 6.6 was dispensed with earlier, 6.14 is on this calendar.
    expect(filesOf(collision)).toEqual(["27-0216"]);
    expect(votersOf(collision, "abstain")).toEqual(["jenkins", "ramachandran"]);
    expect(collision.tally).toMatchObject({ ayes: 6, abstain: 2 });
    expect(rest.kind).toBe("together");
    expect(rest.items).toHaveLength(28);
    expect(filesOf(rest)).not.toContain("27-0228");
    expect(filesOf(rest)).not.toContain("27-0246");
    expect(filesOf(rest)).toContain("27-0190");
    expect(filesOf(rest)).toContain("27-0240");
    expect(rest.tally).toMatchObject({ ayes: 8, blank: 0 });
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("6.6"))).toBe(true);
  });
});

describe("declining to say", () => {
  it("blanks every answer on the side that was over-heard when the count says one of them is wrong", () => {
    const { reading } = read("denver-13100-amendments");
    const [first, second, third] = reading.decisions;
    expect(first).toMatchObject({ motion: "amendment", result: "passed", announcedAyes: 7 });
    expect(first.tally).toMatchObject({ ayes: 7, noes: 6, blank: 0 });
    for (const decision of [second, third]) {
      expect(decision).toMatchObject({ motion: "amendment", result: "failed", resultWords: "has not been amended", announcedNoes: 7 });
      // 7 nays were announced and 5 were heard clearly. Flynn's answer is written "May." and seven members were
      // heard as "Aye": at least one of those was a nay, and the words do not say which. "May." may be one of the
      // two missing nays, or not: with the count already against what was heard, it is not stated either.
      // (In the third roll call Flynn's "Nay." is written as such, and stands.)
      const flynn = decision === second ? ["flynn"] : [];
      expect(votersOf(decision, null)).toEqual(["alvidrez", ...flynn, "gonzales-gutierrez", "hinds", "lewis", "mejia", "torres", "watson"]);
      expect(votersOf(decision, "no")).toEqual([...(decision === second ? [] : ["flynn"]), "gilmore", "kashmann", "romero-campbell", "sandoval", "sawyer"]);
      expect(votersOf(decision, "aye")).toEqual([]);
      expect(decision.checks).toEqual({ everyoneAccountedFor: true, matchesAnnouncement: false });
    }
    const torres = second.votes.find((vote) => vote.memberId === "torres");
    expect(torres?.blankReason).toMatch(/^The transcript has “Aye”, but the clerk announced 7 noes and only 6 can be accounted for, so at least one answer was misheard\. Listen at \d:\d\d:\d\d\.$/);
    expect(second.votes.find((vote) => vote.memberId === "flynn")).toMatchObject({ vote: null, settledBy: null, heard: "May" });
  });

  it("blanks two members when one aye is missing and either could be it", () => {
    const { reading } = read("denver-13100-late");
    const [proclamation, hearing, bill] = reading.decisions;
    // Hinds is called, nothing is heard, and 12 ayes are complete without him. That alone left him
    // blank: not an aye, but nay or absent was unknown. The clerk then calls him in neither of the two
    // roll calls that follow, so she took him as gone at that unanswered call: he is absent, and the
    // tab is given the reason. (A long wait after his name is still no reason at all.)
    expect(votersOf(proclamation, null)).toEqual([]);
    const hinds = proclamation.votes.find((vote) => vote.memberId === "hinds");
    expect(hinds).toMatchObject({ vote: "absent", settledBy: "not-called-again", blankReason: null });
    expect(hinds?.settledWhy).toContain("no answer came");
    expect(hinds?.settledWhy).toContain("did not call them again");
    expect(hearing.kind).toBe("together");
    expect(filesOf(hearing)).toEqual(["26-1844", "26-1845"]);
    expect(hearing.announcedAyes).toBe(11);
    expect(votersOf(hearing, null)).toEqual(["alvidrez", "gilmore"]);
    expect(votersOf(hearing, "absent")).toEqual(["hinds"]);
    expect(hearing.tally).toEqual({ ayes: 10, noes: 0, abstain: 0, excused: 0, absent: 1, blank: 2 });
    expect(hearing.checks.matchesAnnouncement).toBe(false);
    expect(bill.tally).toMatchObject({ ayes: 12, absent: 1, blank: 0 });
    expect(bill.votes.find((vote) => vote.memberId === "torres")).toMatchObject({ vote: "aye", calledAs: "Juarez" });
  });

  it("does not take a member who was simply not called as absent when the count is one short", () => {
    const { reading } = read("denver-13112-middle");
    // The excerpt opens with the attendance call, where no answer is heard from Hinds. After that the
    // clerk never calls him, and he is taken as absent.
    expect(reading.rollCalls.map((rollCall) => rollCall.kind)).toEqual(["attendance", "vote", "vote", "vote", "vote"]);
    const [resolution, amendment, bill, defeated] = reading.decisions;
    expect(resolution).toMatchObject({ result: "failed", announcedNoes: 12 });
    expect(resolution.tally).toMatchObject({ noes: 12, absent: 1, blank: 0 });
    // Lewis gave no answer; Alvidrez, who voted a moment before, is not heard at all; 11 ayes announced, 10 heard.
    expect(amendment).toMatchObject({ motion: "amendment", result: "passed", announcedAyes: 11 });
    expect(votersOf(amendment, null)).toEqual(["alvidrez", "lewis"]);
    expect(votersOf(amendment, "absent")).toEqual(["hinds"]);
    expect(bill.tally).toMatchObject({ ayes: 12, absent: 1, blank: 0 });
    // "Flynn? Aye." against "12 nays": the count says nay, the word says aye, so the reader says neither.
    expect(defeated).toMatchObject({ result: "failed", announcedNoes: 12 });
    expect(votersOf(defeated, null)).toEqual(["flynn"]);
    expect(defeated.votes.find((vote) => vote.memberId === "watson")).toMatchObject({ vote: "no", settledBy: "count", heard: null });
    expect(defeated.tally).toMatchObject({ ayes: 0, noes: 11, absent: 1, blank: 1 });
  });
});

describe("an answer another speech model heard differently", () => {
  // The two failed amendments. The transcript has "Torres? Aye." in both, which makes seven ayes heard
  // against "7 nays" announced. Flag that one word as unsure, as the app does when its other speech
  // models disagree, and the count has exactly one reading.
  const { words, roster, agenda } = excerpt("denver-13100-amendments");
  const plain = readMeeting(words, roster, agenda);
  const flagged = words.map((word) => ({ ...word }));
  for (const rollCall of [plain.rollCalls[1], plain.rollCalls[2]]) {
    const torres = rollCall.calls.find((call) => call.memberId === "torres");
    if (!torres || !torres.answerSpan) throw new Error("fixture changed");
    expect(words[torres.answerSpan.from].w).toBe("Aye.");
    flagged[torres.answerSpan.from].unsure = true;
  }
  const reading = readMeeting(flagged, roster, agenda);

  it("is heard but not taken: the call keeps the word and has no answer of its own", () => {
    const call = reading.rollCalls[1].calls.find((entry) => entry.memberId === "torres");
    expect(call).toMatchObject({ answer: "no", heard: "Aye", settledBy: "count" });
    expect(reading.rollCalls[1].problems.some((problem) => problem.includes("Speech models disagreed about Torres's answer"))).toBe(true);
  });

  it("is settled by the count together with the other unclear answer, and nobody is blank", () => {
    const second = reading.decisions[1];
    // Five clear noes, two unclear answers (Flynn's "May." and Torres's flagged word), 7 nays announced.
    expect(votersOf(second, "no")).toEqual(["flynn", "gilmore", "kashmann", "romero-campbell", "sandoval", "sawyer", "torres"]);
    expect(votersOf(second, "aye")).toEqual(["alvidrez", "gonzales-gutierrez", "hinds", "lewis", "mejia", "watson"]);
    expect(votersOf(second, null)).toEqual([]);
    expect(second.votes.find((vote) => vote.memberId === "torres")).toMatchObject({ vote: "no", settledBy: "count", heard: "Aye" });
    expect(second.votes.find((vote) => vote.memberId === "flynn")).toMatchObject({ vote: "no", settledBy: "count", heard: "May" });
    expect(second).toMatchObject({ result: "failed", announcedNoes: 7 });
    expect(second.tally).toEqual({ ayes: 6, noes: 7, abstain: 0, excused: 0, absent: 0, blank: 0 });
    expect(second.checks).toEqual({ everyoneAccountedFor: true, matchesAnnouncement: true });
  });

  it("is settled by the count when it is the only unclear answer", () => {
    const third = reading.decisions[2];
    expect(votersOf(third, "no")).toEqual(["flynn", "gilmore", "kashmann", "romero-campbell", "sandoval", "sawyer", "torres"]);
    expect(votersOf(third, "aye")).toEqual(["alvidrez", "gonzales-gutierrez", "hinds", "lewis", "mejia", "watson"]);
    expect(third.votes.find((vote) => vote.memberId === "torres")).toMatchObject({ vote: "no", settledBy: "count" });
    expect(third.votes.find((vote) => vote.memberId === "flynn")).toMatchObject({ vote: "no", settledBy: "heard" });
    expect(third.tally).toMatchObject({ ayes: 6, noes: 7, blank: 0 });
    expect(third.checks.matchesAnnouncement).toBe(true);
  });

  it("leaves the first amendment, where nothing is flagged, as it was", () => {
    expect(reading.decisions[0].tally).toEqual(plain.decisions[0].tally);
  });

  it("is blank, and says so, when the count does not settle it", () => {
    // Flag one of the ayes in the first amendment instead: 7 ayes are announced and only 6 are now clear,
    // so that one is an aye by the count. Flag two, and add nothing else: both are needed, both are ayes.
    // Flag an aye in the roll call on the pay raise, where 8 ayes are announced: still settled.
    // But flag a no there: the ayes are complete without it and the word reads as a no, so it is a no.
    const raise = excerpt("denver-13100-pay-raise");
    const base = readMeeting(raise.words, raise.roster, raise.agenda);
    const lewis = base.rollCalls[0].calls.find((call) => call.memberId === "lewis");
    const flynn = base.rollCalls[0].calls.find((call) => call.memberId === "flynn");
    if (!lewis?.answerSpan || !flynn?.answerSpan) throw new Error("fixture changed");
    const noFlagged = raise.words.map((word, index) => (index === lewis.answerSpan?.from ? { ...word, unsure: true } : word));
    const one = readMeeting(noFlagged, raise.roster, raise.agenda);
    expect(one.decisions[0].votes.find((vote) => vote.memberId === "lewis")).toMatchObject({ vote: "no", settledBy: "count", heard: "Nay" });
    expect(one.decisions[0].tally).toMatchObject({ ayes: 8, noes: 5, blank: 0 });
    const ayeFlagged = raise.words.map((word, index) => (index === flynn.answerSpan?.from ? { ...word, unsure: true } : word));
    const two = readMeeting(ayeFlagged, raise.roster, raise.agenda);
    expect(two.decisions[0].votes.find((vote) => vote.memberId === "flynn")).toMatchObject({ vote: "aye", settledBy: "count", heard: "Aye" });
    // Flag both: 7 clear ayes, 8 announced, two unclear answers. One of them is the eighth aye and the
    // words do not say which, so both are blank; the four clear noes and seven clear ayes stand.
    const bothFlagged = raise.words.map((word, index) => (index === flynn.answerSpan?.from || index === lewis.answerSpan?.from ? { ...word, unsure: true } : word));
    const three = readMeeting(bothFlagged, raise.roster, raise.agenda);
    expect(votersOf(three.decisions[0], null)).toEqual(["flynn", "lewis"]);
    expect(three.decisions[0].votes.find((vote) => vote.memberId === "lewis")?.blankReason).toMatch(/^Speech models disagreed about this answer, and the clerk's count does not settle it\. Listen at \d:\d\d:\d\d\.$/);
    expect(three.decisions[0].tally).toMatchObject({ ayes: 7, noes: 4, blank: 2 });
  });
});

describe("the export", () => {
  it("carries each decision's time, file numbers, result and one vote per member", () => {
    const { reading, roster, meetingKey } = read("pittsburgh-12187-meeting");
    const exported = toExport(meetingKey, reading);
    expect(exported.meetingKey).toBe("pittsburgh-12187");
    expect(exported.decisions).toHaveLength(3);
    expect(exported.decisions[0]).toMatchObject({ kind: "decision", motion: "passage", fileNumbers: ["2026-1123"], result: "passed" });
    expect(exported.decisions[0].atMs).toBe(reading.rollCalls[1].span.startMs);
    expect(exported.decisions[2].fileNumbers).toHaveLength(12);
    for (const decision of exported.decisions) expect(decision.votes).toHaveLength(roster.length);
  });
});
