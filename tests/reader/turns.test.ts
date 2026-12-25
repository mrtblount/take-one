// Turns: whose words a stretch of debate is, as far as the chair's cues establish it.

import { describe, expect, it } from "vitest";
import { findTurns, readMeeting } from "../../convex/reader/index";
import type { Word } from "../../convex/reader/index";
import { excerpt } from "./helpers";

function textOf(words: Word[], from: number, to: number): string {
  return words
    .slice(from, to)
    .map((word) => word.w)
    .join(" ");
}

describe("findTurns", () => {
  const { words, roster, agenda } = excerpt("denver-13100-pay-raise");
  const reading = readMeeting(words, roster, agenda);
  const floor = reading.decisions[0].floor;
  const turns = findTurns(words, roster, floor);

  it("finds the hand-offs in the pay-raise debate and nothing else", () => {
    expect(turns.map((turn) => [turn.memberId, turn.cueText, turn.acknowledged])).toEqual([
      ["lewis", "Uh, Council Member Lewis.", true],
      ["sawyer", "Councilmember Sawyer.", true],
      ["gilmore", "Councilmember Gilmore.", true],
      ["lewis", "Councilmember Lewis.", false],
      ["hinds", "Uh, Councilmember Hines.", true],
    ]);
  });

  it("starts each turn after the cue and ends it before the chair speaks again", () => {
    const [lewis, sawyer, gilmore, lewisAgain, hinds] = turns;
    expect(textOf(words, lewis.span.from, lewis.span.from + 6)).toBe("Thank you. Um, so I, I");
    expect(textOf(words, lewis.span.to - 6, lewis.span.to)).toBe("I will be a no here.");
    expect(textOf(words, sawyer.span.from, sawyer.span.from + 4)).toBe("Thank you, Madam President.");
    expect(sawyer.ackText).toBe("Thank you, Madam President.");
    expect(textOf(words, sawyer.span.to - 6, sawyer.span.to)).toBe("I won't be on this council.");
    // The member's own closing thanks to the chair stays in the turn; the chair's "Thank you." does not.
    expect(textOf(words, gilmore.span.to - 4, gilmore.span.to)).toBe("Thank you, Council President.");
    expect(textOf(words, lewisAgain.span.from, lewisAgain.span.from + 5)).toBe("I just wanted to clarify");
    // The chair's aside ("we have members in the queue") is not Lewis's.
    expect(textOf(words, lewisAgain.span.to - 4, lewisAgain.span.to)).toBe("signed off on that.");
    expect(textOf(words, hinds.span.to - 4, hinds.span.to)).toBe("Thank you, Madam President.");
    for (let i = 1; i < turns.length; i++) expect(turns[i].span.from).toBeGreaterThanOrEqual(turns[i - 1].span.to);
    for (const turn of turns) {
      expect(turn.span.from).toBe(turn.cue.to);
      expect(turn.span.to).toBeLessThanOrEqual(floor.to);
    }
  });

  it("returns no turn for a cue whose name matches nobody, and ends the turn before it there", () => {
    // "Council Member Alfie Gris." and "Councilmember Boyer." are heard for two seated members, but the
    // spelling is too far from any name to attribute a voice to. The words after them belong to no turn.
    const cues = turns.map((turn) => turn.cueText);
    expect(cues).not.toContain("Council Member Alfie Gris.");
    expect(cues).not.toContain("Councilmember Boyer.");
    const hinds = turns[turns.length - 1];
    const after = textOf(words, hinds.span.to, hinds.span.to + 4);
    expect(after).toBe("Thank you. Councilmember Boyer.");
  });

  it("does not treat a colleague named in the middle of remarks as a hand-off", () => {
    // "I really appreciate my councilmembers having this conversation" and later mentions of members by
    // name inside remarks produce no extra turns: five cues, five turns.
    expect(turns).toHaveLength(5);
  });

  it("marks none of these turns as closed by the chair, who only says Thank you between speakers", () => {
    expect(turns.map((turn) => turn.closedByChair)).toEqual([false, false, false, false, false]);
  });

  it("uses spellings the roster has learned", () => {
    const withAliases = roster.map((member) => (member.id === "sawyer" ? { ...member, aliases: ["Boyer"] } : member));
    const learned = findTurns(words, withAliases, floor);
    expect(learned.map((turn) => turn.memberId)).toEqual(["lewis", "sawyer", "gilmore", "lewis", "hinds", "sawyer"]);
    expect(learned[5].cueText).toBe("Councilmember Boyer.");
    expect(learned[5].acknowledged).toBe(true);
  });
});

describe("findTurns outside Denver", () => {
  it("confirms a turn by the member's thanks at its start or by the chair's thanks by name at its end", () => {
    const { words, roster } = excerpt("oakland-9622-coliseum-debate");
    const turns = findTurns(words, roster, { from: 0, to: words.length, startMs: words[0].s, endMs: words[words.length - 1].e });
    expect(turns.map((turn) => [turn.memberId, turn.cueText, turn.acknowledged, turn.closedByChair])).toEqual([
      // "Councilmember Houston. Yes, the council already approved this..." No thanks at either end: the cue alone.
      ["houston", "Councilmember Houston.", false, false],
      // "Councilmember Ramachandra. Thank you. Firstly, ..." and then "Thank you, Councilmember Ramachandran."
      ["ramachandran", "Councilmember Ramachandra.", true, true],
    ]);
    const [houston, ramachandran] = turns;
    expect(textOf(words, houston.span.to - 6, houston.span.to)).toBe("so I want to move this.");
    expect(ramachandran.ackText).toBe("Thank you.");
    expect(textOf(words, ramachandran.span.to - 7, ramachandran.span.to)).toBe("for helping us get to this stage.");
    // The chair's closing words are not part of the turn.
    expect(textOf(words, ramachandran.span.to, ramachandran.span.to + 4)).toBe("Thank you, Councilmember Ramachandran.");
  });

  it("leaves out a turn whose cue names nobody recognisable, whatever follows it", () => {
    // "Councilwoman Warbert.", "Councilman Loza." and "Councilman Kalko." are three members of this
    // council as the transcript heard them. No roll call in the meeting uses those spellings, so nothing
    // ties them to a member, and no turn is returned for them.
    const { words, roster } = excerpt("pittsburgh-12187-debate");
    const turns = findTurns(words, roster, { from: 0, to: words.length, startMs: words[0].s, endMs: words[words.length - 1].e });
    expect(turns).toEqual([]);
  });
});
