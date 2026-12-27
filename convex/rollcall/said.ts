// One plain sentence for a roll call, built by rule from what the chamber printed. No model writes it.
// The verbs are a short fixed list; every name, number and description is the chamber's own. When the
// rules are not sure what a vote was, the sentence is the question, the title and the result as printed.
import { cut, type RollCall } from "./types";

export type Printed = Pick<
  RollCall,
  "chamber" | "kind" | "question" | "title" | "about" | "measure" | "result" | "passed" | "needs" | "amendment" | "yeas" | "nays" | "present" | "tieBreaker"
>;

// What to say when it carried, when more voted no than yes, and when it fell short without that.
type Verbs = [carried: string, votedDown: string, fellShort: string];

const DESCRIPTION_MOST = 140;

/** One sentence, or two when it took more than a majority, saying what the chamber did. */
export function said(rollCall: Printed): string {
  const who = rollCall.chamber === "house" ? "The House" : "The Senate";
  if (rollCall.kind === "quorum") return `${who} called the roll, and ${rollCall.present} members answered present.`;
  const verbs = rollCall.passed === null ? null : verbsFor(rollCall);
  if (!verbs) return asPrinted(rollCall);
  // A tie fails too, and nobody voted it down.
  const verb = rollCall.passed ? verbs[0] : rollCall.yeas >= rollCall.nays ? verbs[2] : verbs[1];
  return `${who} ${verb}${counted(rollCall)}`;
}

/** The verbs for a roll call with what they act on already in place. null when the rules have no sure reading. */
function verbsFor(rollCall: Printed): Verbs | null {
  const { chamber, kind, question, title, about, amendment, measure } = rollCall;
  const other = chamber === "house" ? "Senate" : "House";
  const it = subject(rollCall);
  const on = (verbs: Verbs, what: string | null): Verbs | null => (what ? (verbs.map((verb) => verb.replace("%", what)) as Verbs) : null);

  if (kind === "amendment") return on(["agreed to %", "voted down %", "did not agree to %"], amended(rollCall));
  if (kind === "nomination") {
    const nominee = cut(clean(about ?? title.replace(/^confirmation:?\s*/i, "")), 220);
    return on(["confirmed %", "rejected the nomination of %", "did not confirm %"], nominee);
  }
  if (kind === "passage" || /^on agreeing to the resolution/i.test(question)) {
    if (/objections of the president|overriding the veto/i.test(question)) {
      return on(["overrode the President's veto of %", "did not override the President's veto of %", "did not override the President's veto of %"], it);
    }
    if (/concur/i.test(chamber === "house" ? question : title)) {
      return on([`agreed to the ${other}'s changes to %`, `voted down the ${other}'s changes to %`, `did not agree to the ${other}'s changes to %`], it);
    }
    if (/resolution|agree/i.test(question) && !/joint resolution/i.test(question)) return on(["agreed to %", "voted down %", "did not agree to %"], it);
    return on(["passed %", "voted down %", "did not pass %"], it);
  }
  if (kind !== "procedure") return null;

  if (chamber === "house") {
    if (/^on ordering the previous question/i.test(question)) return on(["voted to end debate on %", "voted against ending debate on %", "did not end debate on %"], it);
    if (/^on motion to (re)?commit/i.test(question)) return on(["voted to send % back to committee", "voted against sending % back to committee", "did not send % back to committee"], it);
    if (/^on motion to refer/i.test(question)) return on(["voted to send % to a committee", "voted against sending % to a committee", "did not send % to a committee"], it);
    if (/^on motion to table/i.test(question)) return on(["voted to set aside %", "voted against setting aside %", "did not set aside %"], it);
    if (/^on motion to discharge/i.test(question)) return on(["voted to take % out of committee", "voted against taking % out of committee", "did not take % out of committee"], it);
    if (/^on motion to adjourn/i.test(question)) return ["voted to adjourn", "voted against adjourning", "did not adjourn"];
    return null;
  }
  // In the Senate a vote to end debate is about a nominee, an amendment, or a bill.
  const debated = measure?.startsWith("PN") && about ? `the nomination of ${cut(clean(about), 220)}` : amendment ? amended(rollCall) : it;
  if (/^on the cloture motion/i.test(question)) return on(["voted to end debate on %", "voted against ending debate on %", "did not end debate on %"], debated);
  if (/^on cloture on the motion to proceed/i.test(question)) {
    return on(["voted to end debate on taking up %", "voted against ending debate on taking up %", "did not end debate on taking up %"], it);
  }
  if (/^on the motion to proceed/i.test(question)) return on(["voted to take up %", "voted against taking up %", "did not take up %"], it);
  if (/^on the motion to discharge/i.test(question)) return on(["voted to take % out of committee", "voted against taking % out of committee", "did not take % out of committee"], it);
  if (/^on the motion to table/i.test(question) && amendment) return on(["voted to set aside %", "voted against setting aside %", "did not set aside %"], amended(rollCall));
  return null;
}

/** What a vote was about: a bill by its name, or its number with the chamber's description of it. */
function subject({ chamber, title, about, measure }: Printed): string | null {
  // The House prints one line that describes the measure. The Senate prints it on the second line.
  const described = clean(chamber === "house" ? title : (about ?? ""));
  if (isName(described)) return `the ${described}`;
  if (measure) return described ? `${measure} (${cut(described, DESCRIPTION_MOST)})` : measure;
  return described ? `“${cut(described, DESCRIPTION_MOST)}”` : null;
}

/** "the Paul amendment to H.R. 7148", with what it would do when the chamber printed that. */
function amended({ amendment, measure }: Printed): string | null {
  if (!amendment) return null;
  const whose = amendment.by ? `the ${amendment.by} amendment` : "an amendment";
  const purpose = amendment.purpose ? ` (${cut(clean(amendment.purpose), DESCRIPTION_MOST)})` : "";
  return `${whose}${measure ? ` to ${measure}` : ""}${purpose}`;
}

/** A short title reads as a name: "Remote Access Security Act". A long official title does not: "To amend title 38, …". */
const isName = (line: string) => /\bAct\b/.test(line) && line.length <= DESCRIPTION_MOST && !/^(to|a bill|an act|an original bill|a joint resolution|providing|making)\b/i.test(line);

/** A printed line without the full stop some of them end with, so it can sit inside a sentence. */
const clean = (line: string) => line.trim().replace(/\.$/, "");

/** How the sentence ends: the count, what it needed when that was more than a majority, and a tie-breaking vote. */
function counted({ yeas, nays, needs, tieBreaker }: Printed): string {
  const count = `${yeas} to ${nays}`;
  const tie = tieBreaker ? ` The ${tieBreaker.by} voted ${tieBreaker.vote.toLowerCase()} to break the tie.` : "";
  return (needs === "two thirds" || needs === "three fifths" ? `. It needed ${needs}: ${count}.` : `, ${count}.`) + tie;
}

/** What is said when the rules are not sure: the chamber's own words, with nothing reworded. */
function asPrinted(rollCall: Printed): string {
  const { chamber, question, title, result, yeas, nays, needs, tieBreaker } = rollCall;
  const what = title ? `${question} (${cut(clean(title), 200)})` : question;
  const needed = needs === "two thirds" || needs === "three fifths" ? ` It needed ${needs}.` : "";
  const tie = tieBreaker ? ` The ${tieBreaker.by} voted ${tieBreaker.vote.toLowerCase()} to break the tie.` : "";
  // A vote by name has no yeas and nays to count.
  const count = yeas + nays > 0 ? `, ${yeas} to ${nays}` : "";
  return `${chamber === "house" ? "House" : "Senate"} vote, as printed: ${what}. ${result}${count}.${needed}${tie}`;
}
