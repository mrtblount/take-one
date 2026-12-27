// What kind of vote a roll call was, what it took to carry, and whether it carried. All three are
// worked out by rule from the words the chamber printed. Every question and result either chamber
// printed in 2026 is covered on purpose (tests/rollcall/kinds.test.ts lists them all); a question
// nobody has seen yet is "other", and a result nobody has seen yet is neither yes nor no.
import type { Chamber } from "./clock";

export type Kind = "passage" | "amendment" | "nomination" | "procedure" | "quorum" | "election" | "other";
export type Needs = "a majority" | "two thirds" | "three fifths";

// A House resolution that only sets the terms for debating other bills. The House votes on it
// with the same question as any resolution, so the chamber's own description tells them apart.
const SETS_TERMS = /^(providing for (further )?(consideration|disposition) of|waiving a requirement of clause 6\(a\) of rule xiii|relating to (the )?consideration of)/i;

// The first rule that fits a question gives its kind.
const HOUSE: [RegExp, Kind][] = [
  [/^call (of the house|by states)$/i, "quorum"],
  [/^election of the speaker/i, "election"],
  [/^on agreeing to the amendment/i, "amendment"],
  [/^on passage$/i, "passage"],
  [/^passage, objections of the president/i, "passage"],
  [/^on motion to suspend the rules and (pass|agree|concur)/i, "passage"],
  [/^on motion to concur in the senate (amendment|adt)/i, "passage"],
  [/^on agreeing to the (resolution|conference report)/i, "passage"],
  [/^on ordering the previous question/i, "procedure"],
  [/^on motion to (recommit|commit|refer|table|discharge|adjourn|reconsider|postpone|instruct)/i, "procedure"],
  [/^on approving the journal/i, "procedure"],
  // Whether to keep one part of a bill in it. Not passage, not an amendment: said as printed.
  [/^on retaining division/i, "other"],
];

const SENATE: [RegExp, Kind][] = [
  [/^on the nomination/i, "nomination"],
  [/^on the amendment/i, "amendment"],
  [/^on passage of the bill/i, "passage"],
  [/^on the (joint |concurrent )?resolution/i, "passage"],
  [/^on overriding the veto/i, "passage"],
  [/^on the conference report/i, "passage"],
  [/^on (the )?cloture/i, "procedure"],
  [/^on the motion to (proceed|table|discharge|recommit|commit|refer|reconsider|adjourn)/i, "procedure"],
  [/^on the point of order/i, "procedure"],
  [/^on the decision of the chair/i, "procedure"],
  [/^on the motion$/i, "procedure"],
];

/** The kind of a roll call, from its question. `title` is the chamber's own description, used for the two cases a question alone cannot settle. */
export function kindOf(chamber: Chamber, question: string, title: string): Kind {
  const asked = question.trim();
  const rule = (chamber === "house" ? HOUSE : SENATE).find(([pattern]) => pattern.test(asked));
  if (!rule) return "other";
  const kind = rule[1];
  // Adopting the terms of debate is a step on the way, not the decision itself.
  if (chamber === "house" && /^on agreeing to the resolution/i.test(asked) && SETS_TERMS.test(title.trim())) return "procedure";
  // The Senate prints "On the Motion" for many things. Accepting the House's version of a bill as it stands is the final vote on it.
  if (chamber === "senate" && /^on the motion$/i.test(asked) && /^motion to concur in the house amendments? to /i.test(title.trim()) && !/with (an? )?amendment/i.test(title)) {
    return "passage";
  }
  return kind;
}

/** What a House vote took: its vote type starts with "2/3" when two thirds were needed. A call of the roll needs nothing. */
export function houseNeeds(voteType: string, kind: Kind): Needs | null {
  if (kind === "quorum") return null;
  return /^2\/3\b/.test(voteType.trim()) ? "two thirds" : "a majority";
}

/** What a Senate vote took, from the fraction the Senate prints. null when it prints something else. */
export function senateNeeds(requirement: string): Needs | null {
  const printed = requirement.trim();
  return printed === "1/2" ? "a majority" : printed === "3/5" ? "three fifths" : printed === "2/3" ? "two thirds" : null;
}

// Results are matched by how they end, so "Cloture Motion Agreed to" and "Agreed to" read the same.
// The "no" endings are tried first, because "Not Well Taken" also ends in "Well Taken".
const NO = /(rejected|failed|defeated|not agreed to|not well taken|not sustained|veto sustained|not guilty)$/i;
const YES = /(agreed to|passed|confirmed|veto overridden|well taken|^guilty)$/i;

/** Whether the question carried. null when the printed result is not a yes or a no this file knows. */
export function passedOf(result: string, kind: Kind): boolean | null {
  // Calling the roll and choosing between names have no yes or no, whatever word is printed.
  if (kind === "quorum" || kind === "election") return null;
  const printed = result.trim();
  if (NO.test(printed)) return false;
  if (YES.test(printed)) return true;
  return null;
}
