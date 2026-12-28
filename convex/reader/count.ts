// Checking what was heard against the count the clerk announced, and using the count as evidence
// where exactly one reading agrees with it.
//
// The rule throughout: a vote is stated only when the words settle it. Where the count and the words
// disagree, or more than one reading fits, the member is left blank with the reason.

import type { Answer } from "./types";

/** What the words alone show for one member in one roll call. */
export type Evidence =
  /** A clear answer after the member's name, or a clear statement of their vote on this item. */
  | { kind: "heard"; answer: Answer; word: string | null; source: "call" | "exception" }
  /**
   * The name was called and what came back does not settle the answer: a word that is not an answer
   * ("Right."), or an answer word another speech model heard differently (`unsure`). `lean`: what the
   * word sounds like or reads as. A lean never settles a vote; only the count does.
   */
  | { kind: "unclear"; word: string; lean: Answer | null; unsure?: boolean }
  /** The name was called and nothing was heard. */
  | { kind: "silent" }
  /**
   * The name was not heard at all. `expected`: the member voted in the roll call just before.
   * `unowned`: this roll call has an answer that could not be given to anyone (no name before it, or a
   * name that matched nobody), so the member may have answered after all.
   */
  | { kind: "not-called"; expected: boolean; unowned?: boolean };

export type Counts = {
  ayes: number | null;
  noes: number | null;
  abstain: number | null;
  excused: number | null;
  absent: number | null;
  present: number | null;
  /** The count of ayes and noes was said more than once, the same each time: "11 ayes. 11 ayes." */
  repeated?: boolean;
  /**
   * How many seats there are for a count to account for. When given, the count gives a vote to a
   * member who was not heard only if something shows the number was heard right (`heardRight`).
   * Not given: the count is taken as it is.
   */
  seats?: number;
};

/**
 * Whether anything shows a count was heard right. A count is one or two numbers, and a speech model
 * that writes "9" for "8" changes what the count says about every member who was not heard. Two
 * things would not survive such a slip: the number said twice the same (the clerk, then the chair),
 * and numbers that account for every seat: the votes, with the members announced as not voting or,
 * when none were announced, the members known to be away (`away`), add up to the seats.
 *
 * A count that has neither still checks the answers that were heard: more answers than it allows are
 * left blank as before. It gives nobody a vote.
 */
export function heardRight(counts: Counts, away: number): boolean {
  if (counts.seats === undefined || counts.repeated === true) return true;
  if (counts.ayes === null && counts.noes === null) return false;
  const voting = (counts.ayes ?? 0) + (counts.noes ?? 0) + (counts.abstain ?? 0);
  const notVoting = Math.max((counts.excused ?? 0) + (counts.absent ?? 0), away);
  return voting + notVoting === counts.seats;
}

export type Settled = {
  vote: Answer | null;
  settledBy: "heard" | "count" | "exception" | "not-called" | "not-called-again" | null;
  /** Why the vote is blank, as a sentence without the time to listen at. Null when there is a vote. */
  blank: string | null;
  /**
   * The member was called, nothing came back, and the count the clerk announced is met by the answers
   * heard alone: it is complete without this member. The count does not say whether they were there.
   */
  fullWithout?: boolean;
  /** For a vote that is neither heard nor made by the count: how it was settled, in plain words. */
  why?: string;
};

const NO_COUNTS: Counts = { ayes: null, noes: null, abstain: null, excused: null, absent: null, present: null };

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function side(answer: "aye" | "no", count: number): string {
  return answer === "aye" ? plural(count, "aye", "ayes") : plural(count, "no", "noes");
}

/** The opening of a blank's reason: what was, or was not, heard for this member. */
function opening(evidence: Evidence): string {
  switch (evidence.kind) {
    case "unclear":
      return evidence.unsure ? "Speech models disagreed about this answer" : `The answer was not clear (the transcript has “${evidence.word}”)`;
    case "silent":
      return "No answer could be heard";
    case "not-called":
      return "The name was not heard in this roll call";
    case "heard":
      return evidence.word ? `The transcript has “${evidence.word.replace(/[.,;:?!]+$/, "")}”` : "A vote was noted";
  }
}

/**
 * Settle each member's vote in a vote roll call. `evidence` has one entry per member; the result has
 * one entry per member in the same order.
 */
export function settleVotes(evidence: Evidence[], announced: Counts | null): Settled[] {
  const counts = announced ?? NO_COUNTS;
  const out: Settled[] = evidence.map((e) =>
    e.kind === "heard"
      ? { vote: e.answer, settledBy: e.source === "exception" ? ("exception" as const) : ("heard" as const), blank: null }
      : { vote: null, settledBy: null, blank: null },
  );
  const heardAye: number[] = [];
  const heardNo: number[] = [];
  const unclear: number[] = [];
  const silent: number[] = [];
  const expected: number[] = [];
  const away: number[] = [];
  evidence.forEach((e, i) => {
    if (e.kind === "heard") {
      if (e.answer === "aye") heardAye.push(i);
      else if (e.answer === "no") heardNo.push(i);
    } else if (e.kind === "unclear") unclear.push(i);
    else if (e.kind === "silent") silent.push(i);
    else if (e.unowned) silent.push(i);
    else if (e.expected) expected.push(i);
    else away.push(i);
  });
  const uncertain = [...unclear, ...silent, ...expected];

  const A = counts.ayes;
  const N = counts.noes;
  const sure = heardRight(counts, away.length);
  const give = (i: number, vote: Answer, by: "count" | "not-called") => {
    if (by === "count" && !sure) {
      const told = [A !== null ? side("aye", A) : null, N !== null ? side("no", N) : null].filter((part) => part !== null).join(" and ");
      blank(i, `. The clerk's count${told ? ` (${told})` : ""} was said once and does not add up to every member, so it settles no vote that was not heard.`);
      return;
    }
    out[i] = { vote, settledBy: by, blank: null };
  };
  const blank = (i: number, rest: string) => {
    const e = evidence[i];
    // One plain sentence for an answer the speech models disagreed on, whatever the count looks like.
    if (e.kind === "unclear" && e.unsure) {
      out[i] = { vote: null, settledBy: null, blank: A === null && N === null ? "Speech models disagreed about this answer, and no count was announced to settle it." : "Speech models disagreed about this answer, and the clerk's count does not settle it." };
      return;
    }
    out[i] = { vote: null, settledBy: null, blank: `${opening(e)}${rest}` };
  };
  const notCalledAbsent = (list: number[]) => {
    for (const i of list) give(i, "absent", "not-called");
  };
  // Called, not heard, and every announced vote was heard from somebody else. Only a count known to be
  // heard right says so: one said once, a number too low, would be complete without a member who voted.
  const fullWithout = () => {
    if (!sure) return;
    for (const i of silent) if (evidence[i].kind === "silent" && out[i].vote === null) out[i] = { ...out[i], fullWithout: true };
  };

  const a = heardAye.length;
  const n = heardNo.length;

  if (A === null && N === null) {
    // Nothing to check against. Speech models do mishear "aye" for "nay", and it is the count that
    // catches it. Without one, answers are stated only when every answer heard is the same: one
    // misheard answer would then stand out as the only dissent, and that is left blank with the rest.
    if (a > 0 && n > 0) {
      for (const i of [...heardAye, ...heardNo]) blank(i, ", but ayes and noes were both heard and no count was announced to check them against.");
    }
    for (const i of unclear) blank(i, ", and no count was announced to settle it.");
    for (const i of silent) blank(i, ", and no count was announced to settle it.");
    for (const i of [...expected, ...away]) blank(i, ", and no count was announced to check against.");
  } else if ((A !== null && a > A) || (N !== null && n > N)) {
    // More answers of one kind were heard than the clerk counted: at least one was misheard, and the
    // words do not say which. Every answer of that kind is left blank.
    if (A !== null && a > A) {
      for (const i of heardAye) blank(i, `, but ${side("aye", a)} were heard and the clerk announced ${A}, so at least one answer was misheard.`);
    }
    if (N !== null && n > N) {
      for (const i of heardNo) blank(i, `, but ${side("no", n)} were heard and the clerk announced ${N}, so at least one answer was misheard.`);
    }
    for (const i of uncertain) blank(i, ", and the announced count does not match what was heard, so it cannot settle this.");
    notCalledAbsent(away);
  } else if (A !== null && N !== null) {
    // Both sides were announced: "7 ayes, 1 no". Each side's count vouches for the answers heard on it.
    const shortAyes = A - a;
    const shortNoes = N - n;
    const need = shortAyes + shortNoes;
    const said = `${side("aye", A)} and ${side("no", N)}`;
    const quiet = [...silent, ...expected];
    const oneSided = shortAyes === 0 || shortNoes === 0;
    const missing: "aye" | "no" = shortNoes === 0 ? "aye" : "no";
    const fits = `. The clerk announced ${said}; ${side("aye", a)} and ${side("no", n)} were heard, and more than one reading fits.`;
    const completeWithout = () => {
      for (const i of silent) blank(i, `, and the count the clerk announced (${said}) is complete without this member.`);
      // Both sides were counted and neither has room for this member: they did not vote. That rests on
      // the numbers, so it takes a count known to be heard right.
      if (sure) notCalledAbsent(expected);
      else for (const i of expected) blank(i, `, and the count the clerk announced (${said}) is complete without this member, but it was said once and does not add up to every member.`);
    };
    if (need === 0) {
      for (const i of unclear) blank(i, `, and the count the clerk announced (${said}) is complete without it.`);
      completeWithout();
      fullWithout();
      notCalledAbsent(away);
    } else if (need <= unclear.length) {
      // The unclear answers account for every missing vote. They are settled when all of them are needed
      // on one side; otherwise it is not known which is which.
      for (const i of unclear) {
        if (need === unclear.length && oneSided) give(i, missing, "count");
        else blank(i, fits);
      }
      completeWithout();
      notCalledAbsent(away);
    } else if (need <= uncertain.length) {
      // Members from whom nothing was heard are needed too. An unclear answer is one of the missing votes.
      for (const i of unclear) {
        if (oneSided) give(i, missing, "count");
        else blank(i, fits);
      }
      for (const i of quiet) {
        if (need === uncertain.length && oneSided) give(i, missing, "count");
        else blank(i, fits);
      }
      notCalledAbsent(away);
    } else {
      // Every uncertain member is needed, and still votes are missing: someone whose name was not heard voted.
      for (const i of uncertain) {
        if (oneSided) give(i, missing, "count");
        else blank(i, fits);
      }
      const left = need - uncertain.length;
      for (const i of away) {
        if (oneSided && away.length === left) give(i, missing, "count");
        else blank(i, `, and the count the clerk announced (${said}) leaves a vote unaccounted for.`);
      }
    }
  } else {
    // Only one side was announced: "8 ayes", or "7 nays".
    const which: "aye" | "no" = A !== null ? "aye" : "no";
    const other: "aye" | "no" = which === "aye" ? "no" : "aye";
    const told = (A !== null ? A : N) as number;
    const heard = which === "aye" ? a : n;
    const opposite = which === "aye" ? heardNo : heardAye;
    const short = told - heard;
    const said = side(which, told);
    const aMissing = which === "aye" ? "aye" : "no";
    // Members from whom nothing at all was heard, as against those who answered unclearly. An unclear
    // answer is still an answer: the member voted, and only which way is open.
    const quiet = [...silent, ...expected];
    const u = unclear.length;
    const q = quiet.length;
    const o = opposite.length;
    // Only one side was counted aloud. When that count can only be met by assuming a member answered
    // who may not have, it cannot vouch for the answers heard on the other side either: one of those
    // may be the misheard vote that is missing.
    const unconfirmed = (list: number[]) => {
      for (const i of list) blank(i, `, but the clerk announced ${said} and ${heard} were heard, so the count does not confirm the answers on the other side.`);
    };
    const completeWithout = () => {
      for (const i of quiet) blank(i, `. The clerk's count of ${said} is complete without this member, so it was not ${which === "aye" ? "an aye" : "a no"}.`);
    };
    // An unclear answer the count needs on the announced side. Not when the word itself sounds like
    // the other side: then the count and the word disagree, and neither is taken.
    const giveUnclear = () => {
      for (const i of unclear) {
        const e = evidence[i];
        if (e.kind === "unclear" && e.lean === other) blank(i, `. The clerk's count of ${said} would make this ${which === "aye" ? "an aye" : "a no"}, and the word heard sounds like ${other === "aye" ? "an aye" : "a no"}.`);
        else give(i, which, "count");
      }
    };
    if (short === 0) {
      for (const i of unclear) {
        const e = evidence[i];
        // The count shows it was not on the announced side; the word itself reads as the other side.
        if (e.kind === "unclear" && e.lean === other) give(i, other, "count");
        else blank(i, `, and the clerk's count of ${said} is complete without it.`);
      }
      // A member from whom nothing was heard. Only one side was announced, so they may be absent, or may
      // have voted on the other side without it being caught: the words do not say.
      completeWithout();
      fullWithout();
      notCalledAbsent(away);
    } else if (short < u) {
      // Fewer votes are missing than there are unclear answers: some of them are the missing votes, and
      // the words do not say which.
      for (const i of unclear) blank(i, `. The clerk announced ${said} and ${heard} were heard; more than one of the unclear answers could be the missing ${aMissing}.`);
      completeWithout();
      notCalledAbsent(away);
    } else if (short === u && q === 0) {
      // Exactly as many votes are missing as there are unclear answers, and nobody else was left
      // unheard: each of them is one.
      giveUnclear();
      notCalledAbsent(away);
    } else if (short === u) {
      // As many votes are missing as there are unclear answers, and a member was called from whom
      // nothing came back. Only one side was counted aloud, so an unclear answer may have been on the
      // other side and the missing vote that member's: the words do not say.
      for (const i of [...unclear, ...quiet]) blank(i, `. The clerk announced ${said} and ${heard} were heard; more than one member could be the missing ${aMissing}.`);
      notCalledAbsent(away);
    } else if (short <= u + q) {
      // Members from whom nothing was heard are needed as well. When every one of them is needed, each
      // unclear answer is one of the missing votes; when fewer are, an unclear answer may have been on
      // the side that was not counted aloud. A silent member is one of the missing votes when all are
      // needed and no answer was heard on the other side; if any was, that answer may be the misheard
      // one and the member may be away.
      const allNeeded = short === u + q;
      if (allNeeded) giveUnclear();
      else for (const i of unclear) blank(i, `. The clerk announced ${said} and ${heard} were heard; more than one member could be the missing ${aMissing}.`);
      for (const i of quiet) {
        if (allNeeded && o === 0) give(i, which, "count");
        else if (allNeeded) blank(i, `. The clerk announced ${said} and ${heard} were heard. The missing ${aMissing} may be this member's, or an answer heard as ${other === "aye" ? "an aye" : "a no"} may have been misheard.`);
        else blank(i, `. The clerk announced ${said} and ${heard} were heard; more than one member could be the missing ${aMissing}.`);
      }
      unconfirmed(opposite);
      notCalledAbsent(away);
    } else if (short <= u + q + o) {
      // Even with every uncertain member the count is short, so an answer on the other side was misheard.
      // An unclear answer is one of the missing votes. A member who may not have answered at all is one
      // of them only if every other possibility is needed too.
      const everyoneNeeded = short === u + q + o;
      giveUnclear();
      for (const i of quiet) {
        if (everyoneNeeded) give(i, which, "count");
        else blank(i, `. The clerk announced ${said} and ${heard} were heard, so at least one answer was misheard; this member may have given one of the missing votes, or none.`);
      }
      const have = heard + u + q;
      for (const i of opposite) blank(i, `, but the clerk announced ${said} and only ${have} can be accounted for, so at least one answer was misheard.`);
      notCalledAbsent(away);
    } else {
      // More votes were announced than everyone heard could have cast: someone whose name was not heard voted.
      giveUnclear();
      for (const i of quiet) blank(i, `. The clerk announced ${said}, more than the answers heard can account for.`);
      for (const i of opposite) blank(i, `, but the clerk announced ${said}, more than the answers heard can account for, so at least one answer was misheard.`);
      for (const i of away) blank(i, `, and the clerk's count of ${said} leaves a vote unaccounted for.`);
    }
  }

  // "7 ayes, 1 excused": a count of members not voting can account for someone still unsettled.
  const open = evidence.map((_e, i) => i).filter((i) => out[i].vote === null && (evidence[i].kind === "silent" || evidence[i].kind === "not-called"));
  if (open.length > 0) {
    const labels: { answer: Answer; told: number | null }[] = [
      { answer: "excused", told: counts.excused },
      { answer: "absent", told: counts.absent },
      { answer: "abstain", told: counts.abstain },
    ];
    const short = labels
      .map((label) => ({ answer: label.answer, missing: label.told === null ? 0 : label.told - out.filter((o) => sameKind(o.vote, label.answer)).length }))
      .filter((label) => label.missing > 0);
    if (short.length === 1 && short[0].missing === open.length) {
      for (const i of open) give(i, short[0].answer, "count");
    }
  }
  return out;
}

function sameKind(vote: Answer | null, label: Answer): boolean {
  if (vote === null) return false;
  if (label === "abstain") return vote === "abstain" || vote === "recused";
  return vote === label;
}

/** Settle an attendance roll call against "N members present". */
export function settleAttendance(evidence: Evidence[], present: number | null): Settled[] {
  const out: Settled[] = evidence.map((e) =>
    e.kind === "heard" ? { vote: e.answer, settledBy: "heard" as const, blank: null } : { vote: null, settledBy: null, blank: null },
  );
  const here = evidence.filter((e) => e.kind === "heard" && e.answer === "present").length;
  const uncertain: number[] = [];
  const notCalled: number[] = [];
  evidence.forEach((e, i) => {
    if (e.kind === "unclear" || e.kind === "silent") uncertain.push(i);
    // The clerk calls every seat at the opening roll call. A member she calls elsewhere in the meeting
    // and whose name is not here was called here too, and the name was lost: they may be one of the
    // members counted present, like a member whose answer was lost.
    else if (e.kind === "not-called" && e.expected) uncertain.push(i);
    else if (e.kind === "not-called") notCalled.push(i);
  });
  const blank = (i: number, rest: string) => {
    out[i] = { vote: null, settledBy: null, blank: `${opening(evidence[i])}${rest}` };
  };
  if (present === null) {
    for (const i of [...uncertain, ...notCalled]) blank(i, ", and no count of members present was announced.");
    return out;
  }
  const short = present - here;
  if (short === 0) {
    for (const i of uncertain) out[i] = { vote: "absent", settledBy: "count", blank: null };
    for (const i of notCalled) out[i] = { vote: "absent", settledBy: "not-called", blank: null };
  } else if (short === uncertain.length) {
    for (const i of uncertain) out[i] = { vote: "present", settledBy: "count", blank: null };
    for (const i of notCalled) out[i] = { vote: "absent", settledBy: "not-called", blank: null };
  } else if (short > 0 && short < uncertain.length) {
    for (const i of uncertain) blank(i, `. ${present} members were announced present and ${here} answered; more than one member could be the missing one.`);
    for (const i of notCalled) out[i] = { vote: "absent", settledBy: "not-called", blank: null };
  } else if (short > uncertain.length) {
    for (const i of uncertain) out[i] = { vote: "present", settledBy: "count", blank: null };
    const left = short - uncertain.length;
    for (const i of notCalled) {
      if (notCalled.length === left) out[i] = { vote: "present", settledBy: "count", blank: null };
      else blank(i, `, and ${present} members were announced present, more than answered.`);
    }
  } else {
    // More answered than were announced: leave what was heard, settle nothing else.
    for (const i of [...uncertain, ...notCalled]) blank(i, `, and the count of members present (${present}) does not match the answers heard.`);
  }
  return out;
}

/**
 * When the count was heard two ways ("12 nays. 13 nays."), settle under each and keep only what both
 * agree on.
 */
export function settleUnderEach(evidence: Evidence[], alternatives: Counts[], kind: "vote" | "attendance"): Settled[] {
  const each = alternatives.map((counts) => (kind === "attendance" ? settleAttendance(evidence, counts.present) : settleVotes(evidence, counts)));
  return each[0].map((first, i) => {
    if (each.every((settled) => settled[i].vote === first.vote && first.vote !== null)) return first;
    const reasoned = each.map((settled) => settled[i].blank).find((reason) => reason !== null);
    return { vote: null, settledBy: null, blank: reasoned ?? "The clerk's count was heard two different ways, and they do not agree on this vote." };
  });
}
