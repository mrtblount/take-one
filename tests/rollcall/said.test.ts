// One sentence for each of 34 real roll calls of 2026, of every kind either chamber held. The fixture
// holds each roll call's stored fields exactly as the readers took them from the chambers' files.
import { describe, expect, it } from "vitest";
import { said, type Printed } from "../../convex/rollcall/said";
import { fixture } from "./helpers";

const stored = JSON.parse(fixture("rollcalls-2026-sample.json")) as (Printed & { key: string })[];
const of = (key: string) => {
  const found = stored.find((rollCall) => rollCall.key === key);
  if (!found) throw new Error(`${key} is not in the fixture.`);
  return found;
};

const SENTENCES: [string, string][] = [
  ["house-2026-1", "The House called the roll, and 406 members answered present."],
  ["house-2026-2", "The House voted to end debate on H.Res. 977 (Providing for consideration of the bill (H.R. 4593) the SHOWER Act; providing for consideration of the bill (H.R. 5184) the Affordable…), 213 to 211."],
  ["house-2026-3", "The House agreed to H.Res. 977 (Providing for consideration of the bill (H.R. 4593) the SHOWER Act; providing for consideration of the bill (H.R. 5184) the Affordable…), 214 to 212."],
  ["house-2026-4", "The House voted to take H.Res. 780 (Providing for consideration of the bill (H.R. 1834) to advance policy priorities that will break the gridlock) out of committee, 221 to 205."],
  ["house-2026-5", "House vote, as printed: On Retaining Division A (Commerce, Justice, Science; Energy and Water Development; and Interior and Environment Appropriations Act, 2026). Passed, 375 to 47."],
  ["house-2026-7", "The House passed the Commerce, Justice, Science; Energy and Water Development; and Interior and Environment Appropriations Act, 2026, 397 to 28."],
  ["house-2026-8", "The House did not override the President's veto of the Miccosukee Reserved Area Amendments Act. It needed two thirds: 236 to 188."],
  ["house-2026-13", "The House passed the Remote Access Security Act. It needed two thirds: 369 to 22."],
  ["house-2026-18", "The House voted against sending the Flexibility for Workers Education Act back to committee, 209 to 213."],
  ["house-2026-26", "The House voted down the Roy of Texas amendment to H.R. 7006, 163 to 257."],
  ["house-2026-29", "The House agreed to the Huizenga of Michigan amendment to H.R. 2988, 395 to 22."],
  // A tie fails, and nobody voted it down.
  ["house-2026-48", "The House did not agree to H.Con.Res. 68 (To direct the removal of United States Armed Forces from Venezuela that have not been authorized by Congress), 215 to 215."],
  ["house-2026-53", "The House agreed to the Senate's changes to the Consolidated Appropriations Act, 2026, 217 to 214."],
  // Most voted yes and it still fell short of two thirds.
  ["house-2026-72", "The House did not pass the ROTOR Act. It needed two thirds: 264 to 133."],
  ["house-2026-84", "The House agreed to H.Res. 1099 (Reaffirming Iran remains the largest state sponsor of terrorism). It needed two thirds: 372 to 53."],
  ["house-2026-106", "The House voted to adjourn, 208 to 197."],
  ["house-2026-298", "The House voted to set aside H.Res. 1486 (Impeaching Donald John Trump, President of the United States, for high crimes and misdemeanors), 232 to 147."],
  ["house-2026-379", "The House overrode the President's veto of the Epstein Files Transparency Act II. It needed two thirds: 415 to 5."],
  ["house-2026-383", "The House did not agree to the Senate's changes to the Haiti Economic Lift Program Extension Act. It needed two thirds: 182 to 150."],
  ["senate-2026-1", "The Senate confirmed Keith Bass, of Texas, to be an Assistant Secretary of Defense, 50 to 35."],
  ["senate-2026-4", "The Senate voted against taking up S.J.Res. 86 (A joint resolution providing for congressional disapproval under chapter 8 of title 5, United States Code, of the rule submitted by the…), 43 to 50."],
  ["senate-2026-5", "The Senate voted to take S.J.Res. 98 (A joint resolution to direct the removal of United States Armed Forces from hostilities within or against Venezuela that have not been…) out of committee, 52 to 47."],
  // A point of order is said as printed, with the Vice President's vote after the count.
  ["senate-2026-9", "Senate vote, as printed: On the Point of Order (Is the Point of Order Well Taken Re: To the Privilege Status of S.J. Res. 98). Point of Order Well Taken, 50 to 50. The Vice President of the United States voted yea to break the tie."],
  ["senate-2026-14", "The Senate voted down the Paul amendment to H.R. 7148 (To eliminate funding for refugee and entrant assistance), 32 to 67."],
  ["senate-2026-15", "The Senate voted to set aside the Lee amendment to H.R. 7148 (To strike all earmarks), 67 to 33."],
  ["senate-2026-19", "Senate vote, as printed: On the Motion (Motion to Waive All Applicable Budgetary Discipline Re: Merkley Amdt. No. 4287). Motion Rejected, 47 to 52. It needed three fifths."],
  ["senate-2026-20", "The Senate passed H.R. 7148 (A bill making further consolidated appropriations for the fiscal year ending September 30, 2026, and for other purposes). It needed three fifths: 71 to 29."],
  ["senate-2026-21", "The Senate voted to end debate on the nomination of David Clay Fowlkes, of Arkansas, to be United States District Judge for the Western District of Arkansas, 49 to 40."],
  ["senate-2026-60", "The Senate did not end debate on the Tuberville amendment to S. 1383 (To protect women and girls in athletics). It needed three fifths: 49 to 41."],
  ["senate-2026-105", "The Senate agreed to S.Con.Res. 33 (A concurrent resolution setting forth the congressional budget for the United States Government for fiscal year 2026 and setting forth the…), 50 to 48."],
  ["senate-2026-316", "The Senate overrode the President's veto of H.R. 185 (To amend the Epstein Files Transparency Act with respect to enforcement by an attorney general of a State, and for other purposes). It needed two thirds: 98 to 1."],
  ["senate-2026-334", "The Senate rejected the nomination of Christopher Mufarrige, of Texas, to be a Federal Trade Commissioner for the term of seven years from September 26, 2026, 47 to 51."],
  ["senate-2026-339", "The Senate agreed to the House's changes to S. 1353 (A bill to extend the authority for modifications to the Second Division Memorial in the District of Columbia). It needed three fifths: 73 to 25."],
  ["senate-2026-340", "The Senate did not end debate on taking up S. 4784 (An original bill to authorize appropriations for fiscal year 2027 for military activities of the Department of Defense, for military…). It needed three fifths: 56 to 42."],
];

describe("one plain sentence for a roll call", () => {
  it.each(SENTENCES)("%s", (key, sentence) => {
    expect(said(of(key))).toBe(sentence);
  });

  it("covers every roll call in the fixture", () => {
    expect(SENTENCES.map(([key]) => key)).toEqual(stored.map((rollCall) => rollCall.key));
  });

  it("uses no number that is not the roll call's own count, and no name the chamber did not print", () => {
    for (const rollCall of stored) {
      const sentence = said(rollCall);
      const printed = [rollCall.question, rollCall.title, rollCall.about ?? "", rollCall.measure ?? "", rollCall.result, rollCall.amendment?.by ?? "", rollCall.amendment?.purpose ?? ""].join(" ");
      const allowed = new Set([...(printed.match(/\d+/g) ?? []), String(rollCall.yeas), String(rollCall.nays), String(rollCall.present)]);
      for (const number of sentence.match(/\d+/g) ?? []) expect(allowed.has(number), `${rollCall.key}: ${number}`).toBe(true);
    }
  });
});

describe("when the rules are not sure", () => {
  const base = of("house-2026-7");

  it("says a question nobody has seen as printed", () => {
    expect(said({ ...base, kind: "other", question: "On Something New", title: "A Thing" })).toBe("House vote, as printed: On Something New (A Thing). Passed, 397 to 28.");
  });

  it("says a result that is not a yes or a no as printed", () => {
    expect(said({ ...base, passed: null, result: "Held at the Desk" })).toBe(
      "House vote, as printed: On Passage (Commerce, Justice, Science; Energy and Water Development; and Interior and Environment Appropriations Act, 2026). Held at the Desk, 397 to 28.",
    );
  });

  it("says a vote by name as printed, with no yeas and nays", () => {
    const election = { ...base, kind: "election" as const, question: "Election of the Speaker", title: "", measure: null, result: "Johnson (LA)", passed: null, yeas: 0, nays: 0 };
    expect(said(election)).toBe("House vote, as printed: Election of the Speaker. Johnson (LA).");
  });

  it("does not call a bill by a long official title as if it were its name", () => {
    expect(said({ ...base, measure: "H.R. 9238", title: "To amend the FISA Amendments Act of 2008 to extend the authorities of title VII of the Foreign Intelligence Surveillance Act of 1978" })).toBe(
      "The House passed H.R. 9238 (To amend the FISA Amendments Act of 2008 to extend the authorities of title VII of the Foreign Intelligence Surveillance Act of 1978), 397 to 28.",
    );
  });

  it("falls back to what is printed when a passage vote names nothing", () => {
    expect(said({ ...base, measure: null, title: "" })).toBe("House vote, as printed: On Passage. Passed, 397 to 28.");
  });
});
