// What a member's answer word means.

import type { Answer } from "./types";
import { plain } from "./text";

/** The words clerks and members actually use, in plain form. */
const ANSWERS: Record<string, Answer> = {
  aye: "aye",
  ayes: "aye",
  yes: "aye",
  yea: "aye",
  yay: "aye",
  no: "no",
  nay: "no",
  nays: "no",
  here: "present",
  present: "present",
  abstain: "abstain",
  abstains: "abstain",
  abstained: "abstain",
  abstaining: "abstain",
  abstention: "abstain",
  recuse: "recused",
  recused: "recused",
  recusal: "recused",
  excused: "excused",
  absent: "absent",
};

/** Looser spellings that count only straight after a called name. "I" and "eye" are how "aye" is often written down. */
const SPOKEN: Record<string, Answer> = {
  yeah: "aye",
  yep: "aye",
  yup: "aye",
  i: "aye",
  eye: "aye",
  ay: "aye",
  nope: "no",
  nah: "no",
};

/** Words that are not answers but sound like one. They never settle a vote alone; the announced count has to agree. */
const SOUNDS_LIKE: Record<string, Answer> = {
  may: "no",
  neigh: "no",
  nae: "no",
  ney: "no",
  hi: "aye",
  hey: "aye",
  high: "aye",
  ai: "aye",
};

/**
 * The answer a transcript word gives, or null when the word is not an answer.
 * "Aye." -> aye, "Nay." -> no, "Here." and "Present." -> present, "Abstain." -> abstain, "Excused." -> excused.
 */
export function answerOf(word: string): Answer | null {
  const key = plain(word);
  return ANSWERS[key] ?? null;
}

/** Like `answerOf`, and also takes the looser spellings heard straight after a name ("Yep.", "I."). */
export function spokenAnswerOf(word: string): Answer | null {
  const key = plain(word);
  return ANSWERS[key] ?? SPOKEN[key] ?? null;
}

/** The answer an unclear word leans towards by sound ("May." towards no), or null. */
export function soundsLike(word: string): Answer | null {
  return SOUNDS_LIKE[plain(word)] ?? null;
}

/** True for the two answers that carry a vote for or against. */
export function isAyeOrNo(answer: Answer | null): boolean {
  return answer === "aye" || answer === "no";
}

/** A word for an answer as a clerk counts it: "abstentions on item 6.14", "Houston's no", "3 nos". */
const COUNT_LABELS: Record<string, "ayes" | "noes" | "abstain" | "excused" | "absent" | "present"> = {
  aye: "ayes",
  ayes: "ayes",
  yes: "ayes",
  yeses: "ayes",
  // "Seven eyes.": how a speech model writes "ayes" after a number.
  eyes: "ayes",
  yeas: "ayes",
  yea: "ayes",
  no: "noes",
  nos: "noes",
  noes: "noes",
  nay: "noes",
  nays: "noes",
  opposed: "noes",
  abstain: "abstain",
  abstains: "abstain",
  abstained: "abstain",
  abstaining: "abstain",
  abstention: "abstain",
  abstentions: "abstain",
  recused: "abstain",
  recusal: "abstain",
  recusals: "abstain",
  excused: "excused",
  absent: "absent",
  absence: "absent",
  absences: "absent",
  present: "present",
};

/** Which count a word labels in an announcement ("ayes", "nos", "excused"), or null. */
export function countLabel(plainWord: string): "ayes" | "noes" | "abstain" | "excused" | "absent" | "present" | null {
  return COUNT_LABELS[plainWord] ?? null;
}

/** The answer a word names when a clerk notes someone's vote: "no", "abstention", "recusal". */
export function notedAnswer(plainWord: string): Answer | null {
  switch (plainWord) {
    case "no":
    case "nos":
    case "noes":
    case "nay":
    case "nays":
      return "no";
    case "aye":
    case "ayes":
    case "yes":
      return "aye";
    case "abstain":
    case "abstains":
    case "abstained":
    case "abstaining":
    case "abstention":
    case "abstentions":
      return "abstain";
    case "recuse":
    case "recuses":
    case "recused":
    case "recusing":
    case "recusal":
    case "recusals":
      return "recused";
    case "excused":
      return "excused";
    case "absent":
      return "absent";
    default:
      return null;
  }
}
