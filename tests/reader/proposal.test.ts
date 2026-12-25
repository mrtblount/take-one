// A model may propose what a roll call was on. Code accepts the proposal only when the words show
// every part of it.

import { describe, expect, it } from "vitest";
import { checkLinkProposal, readMeeting } from "../../convex/reader/index";
import type { LinkProposal } from "../../convex/reader/index";
import { excerpt, filesOf, votersOf } from "./helpers";

describe("checkLinkProposal on the Oakland hearings", () => {
  const { words, roster, agenda } = excerpt("oakland-9622-hearings");
  const reading = readMeeting(words, roster, agenda);
  const lineFor = (agendaNumber: string) => agenda.find((line) => line.agendaNumber === agendaNumber)?.id ?? "";
  const check = (proposal: LinkProposal) => checkLinkProposal(words, roster, agenda, reading, proposal);

  it("starts from a roll call code could not link", () => {
    expect(reading.unlinked).toEqual([4]);
  });

  it("accepts a procedural vote on the item whose title is read straight after it", () => {
    const out = check({ rollCall: 4, motion: "procedural", lineIds: [lineFor("4.3")], exceptions: [] });
    expect(out.ok).toBe(true);
    expect(out.reasons).toEqual([]);
    expect(out.decisions).toHaveLength(1);
    expect(out.decisions[0]).toMatchObject({ rollCall: 4, kind: "decision", motion: "procedural", result: "passed" });
    expect(filesOf(out.decisions[0])).toEqual(["27-0227"]);
    expect(out.decisions[0].items[0].how).toBe("read-aloud");
    expect(out.decisions[0].tally.ayes).toBe(8);
  });

  it("rejects the same line as a vote on the item itself, because nothing names it before the result", () => {
    const out = check({ rollCall: 4, motion: "passage", lineIds: [lineFor("4.3")], exceptions: [] });
    expect(out.ok).toBe(false);
    expect(out.decisions).toEqual([]);
    expect(out.reasons).toHaveLength(1);
    expect(out.reasons[0]).toContain("27-0227");
  });

  it("rejects a line that is not heard near the roll call", () => {
    const out = check({ rollCall: 4, motion: "procedural", lineIds: [lineFor("5.1")], exceptions: [] });
    expect(out.ok).toBe(false);
    expect(out.reasons[0]).toContain("27-0135");
  });

  it("rejects a heading, a line that is not on the agenda, an attendance call and a roll call that does not exist", () => {
    expect(check({ rollCall: 4, motion: "procedural", lineIds: [lineFor("4")], exceptions: [] }).ok).toBe(false);
    expect(check({ rollCall: 4, motion: "procedural", lineIds: ["no-such-line"], exceptions: [] }).ok).toBe(false);
    expect(check({ rollCall: 4, motion: "procedural", lineIds: [], exceptions: [] }).ok).toBe(false);
    expect(check({ rollCall: 99, motion: "passage", lineIds: [lineFor("4.3")], exceptions: [] }).ok).toBe(false);
  });

  it("rejects the whole proposal when one line of several cannot be shown", () => {
    const out = check({ rollCall: 4, motion: "procedural", lineIds: [lineFor("4.3"), lineFor("5.1")], exceptions: [] });
    expect(out.ok).toBe(false);
    expect(out.decisions).toEqual([]);
  });
});

describe("checkLinkProposal on the Oakland consent calendar", () => {
  const { words, roster, agenda } = excerpt("oakland-9622-consent");
  const reading = readMeeting(words, roster, agenda);
  const consent = reading.decisions.flatMap((decision) => decision.items.map((item) => item.lineId));
  const check = (proposal: LinkProposal) => checkLinkProposal(words, roster, agenda, reading, proposal);

  it("accepts exceptions the clerk states with the member's name, the answer and the item", () => {
    const out = check({
      rollCall: 0,
      motion: "passage",
      lineIds: consent,
      exceptions: [
        { memberId: "houston", answer: "no", refs: ["6.5"] },
        { memberId: "jenkins", answer: "abstain", refs: ["6.14"] },
        { memberId: "ramachandran", answer: "abstain", refs: ["6.14"] },
      ],
    });
    expect(out.ok).toBe(true);
    expect(out.decisions).toHaveLength(3);
    const collision = out.decisions.find((decision) => filesOf(decision).includes("27-0216"));
    expect(collision && votersOf(collision, "abstain")).toEqual(["jenkins", "ramachandran"]);
    const garfield = out.decisions.find((decision) => filesOf(decision).includes("27-0137"));
    expect(garfield && votersOf(garfield, "no")).toEqual(["houston"]);
  });

  it("rejects an exception for a member the words name with a different vote on a different item", () => {
    // The clerk's published record has Houston abstaining on 6.14. In the recording the clerk says
    // "Councilmember Houston's no on item 6.5 and abstentions on item 6.14 from Council Members Jenkins
    // and Ramachandran". Houston's name, the word "abstentions" and "6.14" are all close together, and
    // that is still not a statement that Houston abstained.
    const out = check({ rollCall: 0, motion: "passage", lineIds: consent, exceptions: [{ memberId: "houston", answer: "abstain", refs: ["6.14"] }] });
    expect(out.ok).toBe(false);
    expect(out.decisions).toEqual([]);
    expect(out.reasons[0]).toContain("Houston");
  });

  it("rejects an exception nobody states, one on an item outside the proposal, and one for someone not on the roster", () => {
    expect(check({ rollCall: 0, motion: "passage", lineIds: consent, exceptions: [{ memberId: "fife", answer: "no", refs: ["6.5"] }] }).ok).toBe(false);
    expect(check({ rollCall: 0, motion: "passage", lineIds: consent, exceptions: [{ memberId: "houston", answer: "no", refs: ["5.1"] }] }).ok).toBe(false);
    expect(check({ rollCall: 0, motion: "passage", lineIds: consent, exceptions: [{ memberId: "nobody", answer: "no", refs: ["6.5"] }] }).ok).toBe(false);
  });

  it("keeps what code read in the roll call even when the proposal leaves it out", () => {
    const out = check({ rollCall: 0, motion: "passage", lineIds: consent, exceptions: [] });
    expect(out.ok).toBe(true);
    const garfield = out.decisions.find((decision) => filesOf(decision).includes("27-0137"));
    expect(garfield && votersOf(garfield, "no")).toEqual(["houston"]);
  });
});
