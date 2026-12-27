// Every question and every result that the House and the Senate printed in 2026, each given its kind
// on purpose. The lists of what was printed are fixtures made from all 723 roll calls of the year:
// printed-2026.json has each question with each result and how often, and titles-2026.json has the
// descriptions for the two questions a description is needed to settle.
import { describe, expect, it } from "vitest";
import { houseNeeds, kindOf, passedOf, senateNeeds, type Kind } from "../../convex/rollcall/kinds";
import { fixture } from "./helpers";

type Chamber = "house" | "senate";
const printed = JSON.parse(fixture("printed-2026.json")) as { chamber: Chamber; question: string; result: string; count: number }[];
const titles = JSON.parse(fixture("titles-2026.json")) as { chamber: Chamber; question: string; title: string; count: number }[];

// What each question is, before a description is looked at.
const HOUSE: Record<string, Kind> = {
  "Call of the House": "quorum",
  "On Agreeing to the Amendment": "amendment",
  "On Agreeing to the Amendment, as Modified": "amendment",
  "On Agreeing to the Resolution": "passage",
  "On Agreeing to the Resolution, as Amended": "passage",
  "On Motion to Adjourn": "procedure",
  "On Motion to Commit": "procedure",
  "On Motion to Concur in the Senate Amendment": "passage",
  "On Motion to Concur in the Senate Amendments": "passage",
  "On Motion to Discharge": "procedure",
  "On Motion to Recommit": "procedure",
  "On Motion to Refer": "procedure",
  "On Motion to Suspend the Rules and Agree": "passage",
  "On Motion to Suspend the Rules and Agree, as Amended": "passage",
  "On Motion to Suspend the Rules and Concur in Senate Adt to House Adt to Senate Adt": "passage",
  "On Motion to Suspend the Rules and Concur in the Senate Amendment": "passage",
  "On Motion to Suspend the Rules and Concur in the Senate Amendments": "passage",
  "On Motion to Suspend the Rules and Pass": "passage",
  "On Motion to Suspend the Rules and Pass, as Amended": "passage",
  "On Motion to Table": "procedure",
  "On Ordering the Previous Question": "procedure",
  "On Passage": "passage",
  // Whether to keep one part of a bill. Left as "other" on purpose: it is said as printed.
  "On Retaining Division A": "other",
  "On Retaining Divisions B and C": "other",
  "Passage, Objections of the President To The Contrary Notwithstanding": "passage",
};
const SENATE: Record<string, Kind> = {
  "On Cloture on the Motion to Proceed": "procedure",
  "On Overriding the Veto": "passage",
  "On Passage of the Bill": "passage",
  "On the Amendment": "amendment",
  "On the Cloture Motion": "procedure",
  "On the Concurrent Resolution": "passage",
  "On the Joint Resolution": "passage",
  "On the Motion": "procedure",
  "On the Motion to Discharge": "procedure",
  "On the Motion to Proceed": "procedure",
  "On the Motion to Table": "procedure",
  "On the Nomination": "nomination",
  "On the Point of Order": "procedure",
  "On the Resolution": "passage",
};
// Whether each printed result means the question carried.
const CARRIED: Record<string, boolean> = {
  "Agreed to": true,
  Failed: false,
  Passed: true,
  "Amendment Agreed to": true,
  "Amendment Rejected": false,
  "Bill Passed": true,
  "Cloture Motion Agreed to": true,
  "Cloture Motion Rejected": false,
  "Cloture on the Motion to Proceed Agreed to": true,
  "Cloture on the Motion to Proceed Rejected": false,
  "Concurrent Resolution Agreed to": true,
  "Concurrent Resolution Rejected": false,
  "Joint Resolution Passed": true,
  "Motion Agreed to": true,
  "Motion Rejected": false,
  "Motion to Discharge Agreed to": true,
  "Motion to Discharge Rejected": false,
  "Motion to Proceed Agreed to": true,
  "Motion to Proceed Rejected": false,
  "Motion to Table Agreed to": true,
  "Nomination Confirmed": true,
  "Nomination Rejected": false,
  "Point of Order Well Taken": true,
  "Resolution Agreed to": true,
  "Veto Overridden": true,
};

describe("the kind of every question printed in 2026", () => {
  it("has a kind chosen for each one, and the rules give that kind", () => {
    expect(printed.reduce((sum, row) => sum + row.count, 0)).toBe(723);
    for (const { chamber, question } of printed) {
      const expected = (chamber === "house" ? HOUSE : SENATE)[question];
      expect(expected, `${chamber}: ${question}`).toBeDefined();
      expect(kindOf(chamber, question, ""), `${chamber}: ${question}`).toBe(expected);
    }
    // And nothing is listed above that was not printed.
    expect(new Set(printed.filter((row) => row.chamber === "house").map((row) => row.question))).toEqual(new Set(Object.keys(HOUSE)));
    expect(new Set(printed.filter((row) => row.chamber === "senate").map((row) => row.question))).toEqual(new Set(Object.keys(SENATE)));
  });

  it("tells a House resolution that only sets the terms of debate from one that decides something", () => {
    const resolutions = titles.filter((row) => row.chamber === "house");
    const kinds = new Map<string, number>();
    for (const { question, title, count } of resolutions) {
      const kind = kindOf("house", question, title);
      kinds.set(kind, (kinds.get(kind) ?? 0) + count);
      const setsTerms = /^(Providing for consideration of|Providing for disposition of|Waiving a requirement of clause 6\(a\) of rule XIII)/.test(title);
      expect(kind, title).toBe(setsTerms ? "procedure" : "passage");
    }
    expect(Object.fromEntries(kinds)).toEqual({ procedure: 40, passage: 21 });
    // These begin like the others and are decisions in their own right.
    expect(kindOf("house", "On Agreeing to the Resolution", "Providing for the condemnation and denouncement of socialism in all its forms, and for other purposes")).toBe("passage");
    expect(kindOf("house", "On Agreeing to the Resolution", "Providing that section 11 of House Resolution 1224 shall have no force or effect")).toBe("passage");
    // The same description under another question changes nothing.
    expect(kindOf("house", "On Ordering the Previous Question", "Providing for consideration of the bill (H.R. 4593) the SHOWER Act")).toBe("procedure");
    expect(kindOf("house", "On Passage", "Providing for consideration of nothing")).toBe("passage");
  });

  it("counts the Senate accepting the House's version of a bill as the final vote on it", () => {
    const motions = titles.filter((row) => row.chamber === "senate");
    const passage = motions.filter((row) => kindOf("senate", row.question, row.title) === "passage").map((row) => row.title);
    expect(passage).toEqual([
      "Motion to Concur in the House Amendment to S. 1353",
      "Motion to Concur in the House Amendment to the Senate Amendment to H.R. 1520",
      "Motion to Concur in the House Amendments to S. 4668",
    ]);
    // Agreeing with a further change sends the bill back, so it is a step and not the end.
    expect(kindOf("senate", "On the Motion", "Motion to Concur in the House Amendment to the Senate Amendment to H.R. 6644 with an Amendment (SA 5823)")).toBe("procedure");
    expect(kindOf("senate", "On the Motion", "Motion to Waive All Applicable Budgetary Discipline Re: Merkley Amdt. No. 4287")).toBe("procedure");
    expect(kindOf("senate", "On the Motion", "Schumer motion to commit S.2 to the Committee on the Judiciary with instructions")).toBe("procedure");
  });

  it("comes to these totals for the whole year", () => {
    const totals = { house: new Map<Kind, number>(), senate: new Map<Kind, number>() };
    const add = (chamber: Chamber, kind: Kind, count: number) => totals[chamber].set(kind, (totals[chamber].get(kind) ?? 0) + count);
    const needsTitle = (chamber: Chamber, question: string) => titles.some((row) => row.chamber === chamber && row.question === question);
    for (const { chamber, question, count } of printed) if (!needsTitle(chamber, question)) add(chamber, kindOf(chamber, question, ""), count);
    for (const { chamber, question, title, count } of titles) add(chamber, kindOf(chamber, question, title), count);
    expect(Object.fromEntries(totals.house)).toEqual({ quorum: 1, amendment: 41, passage: 212, procedure: 127, other: 2 });
    expect(Object.fromEntries(totals.senate)).toEqual({ procedure: 214, passage: 24, amendment: 21, nomination: 81 });
  });

  it("calls a question nobody has seen 'other', and knows the forms of other years", () => {
    expect(kindOf("house", "On Something New", "")).toBe("other");
    expect(kindOf("senate", "On Something New", "")).toBe("other");
    // From the House's files of January 2025.
    expect(kindOf("house", "Call by States", "")).toBe("quorum");
    expect(kindOf("house", "Election of the Speaker", "")).toBe("election");
  });
});

describe("whether it carried", () => {
  it("reads every result printed in 2026 as a yes or a no", () => {
    for (const { chamber, question, result } of printed) {
      const kind = kindOf(chamber, question, "");
      expect(CARRIED[result], result).toBeDefined();
      // A call of the roll decides nothing, whatever word is printed beside it.
      expect(passedOf(result, kind), `${question}: ${result}`).toBe(kind === "quorum" ? null : CARRIED[result]);
    }
    expect(new Set(printed.map((row) => row.result))).toEqual(new Set(Object.keys(CARRIED)));
  });

  it("does not guess at a result it has not seen", () => {
    expect(passedOf("Johnson (LA)", "election")).toBeNull();
    expect(passedOf("Passed", "election")).toBeNull();
    expect(passedOf("Held at the Desk", "procedure")).toBeNull();
    expect(passedOf("Decision of Chair Sustained", "procedure")).toBeNull();
    // "Not Well Taken" ends in "Well Taken" and is still a no.
    expect(passedOf("Point of Order Not Well Taken", "procedure")).toBe(false);
    expect(passedOf("Veto Sustained", "passage")).toBe(false);
    expect(passedOf("Motion to Table Failed", "procedure")).toBe(false);
  });
});

describe("what it took", () => {
  it("reads two thirds from the House's vote type", () => {
    expect(houseNeeds("2/3 YEA-AND-NAY", "passage")).toBe("two thirds");
    expect(houseNeeds("2/3 RECORDED VOTE", "passage")).toBe("two thirds");
    expect(houseNeeds("YEA-AND-NAY", "passage")).toBe("a majority");
    expect(houseNeeds("RECORDED VOTE", "amendment")).toBe("a majority");
    expect(houseNeeds("QUORUM", "quorum")).toBeNull();
  });

  it("reads the Senate's fraction", () => {
    expect(senateNeeds("1/2")).toBe("a majority");
    expect(senateNeeds("3/5")).toBe("three fifths");
    expect(senateNeeds("2/3")).toBe("two thirds");
    expect(senateNeeds("")).toBeNull();
  });
});
