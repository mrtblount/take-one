// Comparing a reading with a city clerk's published record.
//
// Two steps, both plain code: turn the clerk's raw rows (as the Legistar API gives them) into roster
// ids and answers, then pair each row with the decision it describes. The scorer in eval/ and the app
// use the same two functions, so "the clerk's record agrees" means the same thing in both places.
// The pairing rule is written out in eval/scoring.md.

import type { Answer, DecisionsExport, Member } from "./types";

/** One row of the clerk's record that has recorded votes, in roster ids and answers. */
export type ClerkRow = {
  rowId: string;
  fileNumber: string | null;
  /** Position in the clerk's minutes; rows for one file number are ordered by it. */
  sequence: number;
  /** The clerk's passed or failed flag; null when the clerk recorded neither. */
  passed: boolean | null;
  votes: { memberId: string; vote: Answer }[];
  title?: string;
  action?: string | null;
  /** People in the clerk's roll who could not be placed: not on the roster, or a vote value that is not understood. */
  strangers?: { name: string; value: string }[];
};

/** The fields of a Legistar event item this code reads. */
export type ClerkItem = {
  EventItemId: number | string;
  EventItemMatterFile?: string | null;
  EventItemMinutesSequence?: number | null;
  EventItemAgendaSequence?: number | null;
  EventItemPassedFlagName?: string | null;
  EventItemPassedFlag?: number | null;
  EventItemActionName?: string | null;
  EventItemTitle?: string | null;
};

/** The fields of a Legistar vote this code reads. */
export type ClerkVote = { VotePersonName?: string | null; VoteValueName?: string | null };

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The answer a clerk's vote value stands for: "Aye", "Nay", "Abstained", "Excused". Null when it is none of these.
 * "Out of Room" is how Pittsburgh's clerk records a member who was not there for one vote: it belongs
 * with absent and excused.
 */
export function clerkAnswer(value: string | null | undefined): Answer | null {
  switch (fold(value ?? "")) {
    case "aye":
    case "yes":
    case "yea":
    case "in favor":
    case "for":
      return "aye";
    case "no":
    case "nay":
    case "opposed":
    case "against":
      return "no";
    case "absent":
    case "out of room":
      return "absent";
    case "excused":
      return "excused";
    case "abstain":
    case "abstained":
    case "abstention":
      return "abstain";
    case "recuse":
    case "recused":
    case "recusal":
      return "recused";
    case "present":
      return "present";
    default:
      return null;
  }
}

/** Votes compare by kind: absent and excused are one kind, abstain and recused are one kind. */
export function voteKind(vote: Answer): "aye" | "no" | "away" | "abstain" | "present" {
  switch (vote) {
    case "aye":
      return "aye";
    case "no":
      return "no";
    case "absent":
    case "excused":
      return "away";
    case "abstain":
    case "recused":
      return "abstain";
    case "present":
      return "present";
  }
}

export function sameVote(a: Answer, b: Answer): boolean {
  return voteKind(a) === voteKind(b);
}

/** The roster member a clerk's spelling of a name means, or null. The clerk writes "Ken Houston " and "Kevin  Jenkins". */
export function memberForClerkName(name: string, roster: Member[]): Member | null {
  const wanted = fold(name);
  if (wanted.length === 0) return null;
  const exact = roster.filter((member) => fold(member.name) === wanted);
  if (exact.length === 1) return exact[0];
  // Otherwise by surname, when exactly one seated member has it.
  const bySurname = roster.filter((member) => {
    const surname = fold(member.lastName);
    return wanted === surname || wanted.endsWith(` ${surname}`);
  });
  if (bySurname.length === 1) return bySurname[0];
  const lastWord = wanted.split(" ").pop() ?? "";
  const byLastWord = roster.filter((member) => fold(member.lastName).split(" ").pop() === lastWord);
  return byLastWord.length === 1 ? byLastWord[0] : null;
}

/** File numbers compare without regard to spacing or capitals. */
function fileKey(fileNumber: string): string {
  return fileNumber.replace(/\s+/g, "").toUpperCase();
}

/**
 * Turn the clerk's raw record into rows: one per item that has recorded votes, with members as roster
 * ids and vote values as answers. Items without recorded votes are left out.
 */
export function normaliseClerkRecord(items: ClerkItem[], votesByEventItemId: Record<string, ClerkVote[] | undefined>, roster: Member[]): ClerkRow[] {
  const rows: ClerkRow[] = [];
  items.forEach((item, position) => {
    const recorded = votesByEventItemId[String(item.EventItemId)];
    if (!recorded || recorded.length === 0) return;
    const votes: { memberId: string; vote: Answer }[] = [];
    const strangers: { name: string; value: string }[] = [];
    for (const entry of recorded) {
      const name = (entry.VotePersonName ?? "").replace(/\s+/g, " ").trim();
      const value = (entry.VoteValueName ?? "").trim();
      const member = memberForClerkName(name, roster);
      const vote = clerkAnswer(value);
      if (member && vote && !votes.some((existing) => existing.memberId === member.id)) votes.push({ memberId: member.id, vote });
      else strangers.push({ name, value });
    }
    const file = (item.EventItemMatterFile ?? "").replace(/\s+/g, " ").trim();
    const flag = (item.EventItemPassedFlagName ?? "").trim().toLowerCase();
    const passed = flag === "pass" ? true : flag === "fail" ? false : item.EventItemPassedFlag === 1 ? true : item.EventItemPassedFlag === 0 ? false : null;
    const row: ClerkRow = {
      rowId: String(item.EventItemId),
      fileNumber: file.length > 0 ? file : null,
      sequence: item.EventItemMinutesSequence ?? item.EventItemAgendaSequence ?? position,
      passed,
      votes,
      title: (item.EventItemTitle ?? "").replace(/\s+/g, " ").trim(),
      action: item.EventItemActionName ?? null,
    };
    if (strangers.length > 0) row.strangers = strangers;
    rows.push(row);
  });
  return rows;
}

/**
 * Whether a clerk's action says that this vote put the item off to another day: "Continued",
 * "Scheduled", "Rescheduled", "postponed to a date certain", "Referred". These are the five words a
 * decision's `putOff` can be, and the action has to begin with one of them: "Approved On Introduction
 * and Scheduled for Final Passage" is a passage.
 */
export function putsOff(action: string | null | undefined): boolean {
  return /^\W*(continued|scheduled|rescheduled|postponed|referred)\b/i.test(action ?? "");
}

/**
 * Whether a clerk's action says that this vote turned the item down: "Not Adopted", "Denied",
 * "Rejected". The members' ayes in such a row are ayes for the motion that turned it down, and the
 * clerk's pass flag says that motion carried.
 */
export function turnsDown(action: string | null | undefined): boolean {
  return /^\W*(not adopted|not approved|denied|rejected|defeated)\b/i.test(action ?? "");
}

/**
 * Whether a clerk's action says the item was not adopted at this vote, whatever else was done with
 * it: put off, turned down, withdrawn, or left with no action taken. A decision that says the item
 * passed is false against such a row, though the motion carried and every vote may agree.
 */
export function notAdoptedThere(action: string | null | undefined): boolean {
  return putsOff(action) || turnsDown(action) || /^\W*(no action taken|withdrawn|tabled|held)\b/i.test(action ?? "");
}

export type ClerkMatch = {
  /** For each row, in the order given: the position of its decision in `decisions`, or null when none was found. */
  rows: (number | null)[];
  /** Positions of decisions that no row was paired with. */
  unmatchedDecisions: number[];
};

/**
 * Pair the clerk's rows with decisions.
 *
 * A row with a file number is paired with a decision that lists that file number. The rows for one
 * file number are put in minutes order and its decisions in time order.
 *
 * A decision on a motion that puts the item off to another day (`putOff`) is paired first, and only
 * with a row whose action is of that kind (`putsOff`): in order when there are as many of the one as
 * of the other, from the end when not. Such a decision is never paired with any other row, so a vote
 * to continue an item cannot stand for the item's passage. A decision on a motion that turns the item
 * down (`turnedDown`) is paired in the same way with a row whose action says so (`turnsDown`).
 *
 * The rows that are left, of either kind, are paired with the other decisions. When several rows
 * share a file number (a bill amended twice and then passed has a row for each vote), equal counts
 * pair in order. Otherwise decisions on procedural motions are dropped, and if the counts are then
 * equal they pair in order; if they still differ, the last row pairs with the last remaining decision,
 * the one before with the one before, and rows left over are not found. Rows without a file number
 * are never paired.
 */
export function matchClerkRows(rows: ClerkRow[], decisions: DecisionsExport["decisions"]): ClerkMatch {
  const matched: (number | null)[] = rows.map(() => null);
  const used = new Set<number>();
  const rowsByFile = new Map<string, number[]>();
  rows.forEach((row, index) => {
    if (!row.fileNumber) return;
    const key = fileKey(row.fileNumber);
    const list = rowsByFile.get(key);
    if (list) list.push(index);
    else rowsByFile.set(key, [index]);
  });
  const decisionsByFile = new Map<string, number[]>();
  decisions.forEach((decision, index) => {
    for (const fileNumber of new Set(decision.fileNumbers.map(fileKey))) {
      const list = decisionsByFile.get(fileNumber);
      if (list) list.push(index);
      else decisionsByFile.set(fileNumber, [index]);
    }
  });
  for (const [file, rowIndexes] of rowsByFile) {
    const inMinutesOrder = [...rowIndexes].sort((a, b) => rows[a].sequence - rows[b].sequence || a - b);
    const inTimeOrder = [...(decisionsByFile.get(file) ?? [])].sort((a, b) => decisions[a].atMs - decisions[b].atMs || a - b);
    /** First with first, or last with last; what is left over on either side stays unpaired. */
    const pair = (theRows: number[], theDecisions: number[], fromEnd: boolean) => {
      const pairs = Math.min(theRows.length, theDecisions.length);
      for (let k = 0; k < pairs; k++) {
        const row = fromEnd ? theRows[theRows.length - 1 - k] : theRows[k];
        const decision = fromEnd ? theDecisions[theDecisions.length - 1 - k] : theDecisions[k];
        matched[row] = decision;
        used.add(decision);
      }
    };
    // Votes that put the item off, with the rows the clerk gave an action of that kind.
    const putOffRows = inMinutesOrder.filter((index) => putsOff(rows[index].action));
    const putOffDecisions = inTimeOrder.filter((index) => decisions[index].putOff !== undefined);
    pair(putOffRows, putOffDecisions, putOffRows.length !== putOffDecisions.length);
    // Votes that turned the item down, with the rows the clerk gave an action of that kind.
    const turnedDownRows = inMinutesOrder.filter((index) => matched[index] === null && turnsDown(rows[index].action));
    const turnedDownDecisions = inTimeOrder.filter((index) => decisions[index].putOff === undefined && decisions[index].turnedDown !== undefined);
    pair(turnedDownRows, turnedDownDecisions, turnedDownRows.length !== turnedDownDecisions.length);
    // Every other decision, with the rows that are left.
    const rowsLeft = inMinutesOrder.filter((index) => matched[index] === null);
    const others = inTimeOrder.filter((index) => decisions[index].putOff === undefined && decisions[index].turnedDown === undefined);
    let candidates = others;
    let fromEnd = false;
    if (candidates.length !== rowsLeft.length) {
      candidates = others.filter((index) => decisions[index].motion !== "procedural");
      fromEnd = candidates.length !== rowsLeft.length;
    }
    pair(rowsLeft, candidates, fromEnd);
  }
  const unmatchedDecisions: number[] = [];
  decisions.forEach((_, index) => {
    if (!used.has(index)) unmatchedDecisions.push(index);
  });
  return { rows: matched, unmatchedDecisions };
}
