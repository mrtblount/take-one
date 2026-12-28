// Checking what was heard against the count the clerk announced, and using the count as evidence
// where exactly one reading agrees with it.
//
// The rule throughout: a vote is stated only when the words settle it. Where the count and the words
// disagree, or more than one reading fits, the member is left blank with the reason.

import { on } from "./switches";
import type { Answer } from "./types";

/** What the words alone show for one member in one roll call. */
export type Evidence =
  /** A clear answer after the member's name, or a clear statement of their vote on this item. */
  | { kind: "heard"; answer: Answer; word: string | null; source: "call" | "exception" }
  /**
   * The name was called and what came back does not settle the answer: a word that is not an answer
   * ("Right."), or an answer word another speech model heard differently (`unsure`). `lean`: what the
   * word sounds like or reads as. A lean never settles a vote; only the count does. `notAVote`: the
   * word is "present" or "here", said in a vote. The member was there; whether a vote was cast is as
   * open as for a member from whom nothing was heard, so the count asks them last, as it asks those.
   */
  | { kind: "unclear"; word: string; lean: Answer | null; unsure?: boolean; notAVote?: boolean }
  /** The name was called and nothing was heard. */
  | { kind: "silent" }
  /**
   * The name was not heard at all. `expected`: the member voted in the roll call just before.
   * `unowned`: this roll call has an answer that could not be given to anyone (no name before it, or a
   * name that matched nobody), so the member may have answered after all. `gone`: the words have
   * established that the member was away: in the last roll call that says anything about them they
   * said so, or the clerk counted them away, or their name was not heard, or was called with nothing
   * coming back, while the count was complete without them. A member who is neither expected nor gone
   * is one the words leave open: the name may be one the transcript lost. `calledOtherwise`, of a
   * member named in no roll call (`never`): answered calls that matched nobody stand in two or more
   * roll calls of the meeting, so this member may be the one called by a name the reader cannot
   * match ("Madam President").
   */
  | { kind: "not-called"; expected: boolean; unowned?: boolean; never?: boolean; gone?: boolean; calledOtherwise?: boolean; saidAfter?: boolean };

export type Counts = {
  ayes: number | null;
  noes: number | null;
  abstain: number | null;
  excused: number | null;
  absent: number | null;
  present: number | null;
};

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
  /**
   * The same, when the clerk counted both the ayes and the noes aloud and the answers heard meet both:
   * the member cast neither.
   */
  neitherSide?: boolean;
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
      if (evidence.notAVote) return `“${evidence.word}” was heard where the answer should be, which says the member was there and not how they voted`;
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
  // Members whose names were not heard, who had not been taking part, and whom the words have not
  // established as away either. They may own a vote the count is short of: the transcript loses a name
  // as easily as an answer.
  const leftOpen: number[] = [];
  evidence.forEach((e, i) => {
    if (e.kind === "heard") {
      if (e.answer === "aye") heardAye.push(i);
      else if (e.answer === "no") heardNo.push(i);
    } else if (e.kind === "unclear") (e.notAVote ? silent : unclear).push(i);
    else if (e.kind === "silent") silent.push(i);
    else if (e.unowned) silent.push(i);
    else if (e.expected) expected.push(i);
    else if (e.gone !== true && (e.never !== true || e.calledOtherwise === true)) leftOpen.push(i);
    else away.push(i);
  });
  // A count that is short of the answers heard has a remainder: votes somebody cast whom the words do
  // not show. Every member the words leave open could own one, so each is asked like a member who had
  // been taking part. Where nothing is missing they are away, as before.
  {
    const A = (announced ?? NO_COUNTS).ayes;
    const N = (announced ?? NO_COUNTS).noes;
    const over = (A !== null && heardAye.length > A) || (N !== null && heardNo.length > N);
    const short = (A !== null && heardAye.length < A) || (N !== null && heardNo.length < N);
    if (short && !over) expected.push(...leftOpen);
    else away.push(...leftOpen);
  }
  const uncertain = [...unclear, ...silent, ...expected];

  const give = (i: number, vote: Answer, by: "count" | "not-called") => {
    out[i] = { vote, settledBy: by, blank: null };
  };
  const A = counts.ayes;
  const N = counts.noes;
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
  // Called, not heard, and every announced vote was heard from somebody else.
  const fullWithout = () => {
    for (const i of silent) if (evidence[i].kind === "silent" && out[i].vote === null) out[i] = { ...out[i], fullWithout: true };
    // So is the count complete without a member whose name was not heard at all and who had been answering.
    for (const i of expected) if (out[i].vote === null) out[i] = { ...out[i], fullWithout: true };
  };
  // And without a member whose name was not heard and who had not been answering. rollcalls.ts asks
  // this of a member named in no roll call of the meeting (namedInNoRollCall).
  const fullWithoutAway = () => {
    for (const i of away) out[i] = { ...out[i], fullWithout: true };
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
      notCalledAbsent(expected);
    };
    if (need === 0) {
      for (const i of unclear) blank(i, `, and the count the clerk announced (${said}) is complete without it.`);
      completeWithout();
      fullWithout();
      notCalledAbsent(away);
      fullWithoutAway();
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
      fullWithoutAway();
    } else if (short < u && q === 0) {
      // Fewer votes are missing than there are unclear answers: some of them are the missing votes, and
      // the words do not say which.
      for (const i of unclear) blank(i, `. The clerk announced ${said} and ${heard} were heard; more than one of the unclear answers could be the missing ${aMissing}.`);
      notCalledAbsent(away);
    } else if (short === u && q === 0) {
      // Exactly as many votes are missing as there are unclear answers, and nobody else could have
      // given them: each of them is one.
      for (const i of unclear) give(i, which, "count");
      notCalledAbsent(away);
    } else if (short < u + q) {
      // More members could have given the missing votes than there are votes missing. Only one side was
      // counted aloud, so an unclear answer may have been on the other side, and a missing vote may be
      // that of a member whose answer was not heard at all. (Denver 12987, 0:35:01: "Cashman? Lewis? Nay."
      // and "10 ayes" with nine heard. Two speech models disagreed about the nay, and it was read as the
      // tenth aye. It was a nay; the tenth aye was the member not heard.) The words do not say who.
      for (const i of unclear) blank(i, `. The clerk announced ${said} and ${heard} were heard; the missing ${aMissing} may be this answer, or that of a member whose answer was not heard.`);
      for (const i of quiet) blank(i, `. The clerk announced ${said} and ${heard} were heard; more than one member could be the missing ${aMissing}.`);
      // When members from whom nothing was heard are needed, the count cannot vouch for the other side.
      if (short > u) unconfirmed(opposite);
      notCalledAbsent(away);
    } else if (short === u + q) {
      // Every member whose answer is open is needed to make the count: each unclear answer is one of the
      // missing votes. A silent member is one of them when no answer was heard on the other side; if any
      // was, that answer may be the misheard one and the member may be away.
      for (const i of unclear) give(i, which, "count");
      for (const i of quiet) {
        if (o === 0) give(i, which, "count");
        else blank(i, `. The clerk announced ${said} and ${heard} were heard. The missing ${aMissing} may be this member's, or an answer heard as ${other === "aye" ? "an aye" : "a no"} may have been misheard.`);
      }
      if (q > 0) unconfirmed(opposite);
      notCalledAbsent(away);
    } else if (short <= u + q + o) {
      // Even with every uncertain member the count is short, so an answer on the other side was misheard.
      // An unclear answer is one of the missing votes. A member who may not have answered at all is one
      // of them only if every other possibility is needed too.
      const everyoneNeeded = short === u + q + o;
      for (const i of unclear) {
        if (everyoneNeeded) give(i, which, "count");
        else blank(i, `. The clerk announced ${said} and ${heard} were heard, so at least one answer was misheard; this answer may be one of the missing votes, or not.`);
      }
      for (const i of quiet) {
        if (everyoneNeeded) give(i, which, "count");
        else blank(i, `. The clerk announced ${said} and ${heard} were heard, so at least one answer was misheard; this member may have given one of the missing votes, or none.`);
      }
      const have = heard + u + q;
      for (const i of opposite) blank(i, `, but the clerk announced ${said} and only ${have} can be accounted for, so at least one answer was misheard.`);
      notCalledAbsent(away);
    } else {
      // More votes were announced than everyone heard could have cast: someone whose name was not heard voted.
      for (const i of unclear) give(i, which, "count");
      for (const i of quiet) blank(i, `. The clerk announced ${said}, more than the answers heard can account for.`);
      for (const i of opposite) blank(i, `, but the clerk announced ${said}, more than the answers heard can account for, so at least one answer was misheard.`);
      for (const i of away) blank(i, `, and the clerk's count of ${said} leaves a vote unaccounted for.`);
    }
  }

  // "Council Member Ramachandran? Excuse Council Member Wang— I'm sorry, Wong. Aye. … Motion passes
  // with a vote of 6 ayes", with four ayes read and three members who could be the other two. A member
  // who had been away, and whose call could not be read, is printed absent as not called. Her name is
  // said after the last call that could be read, and the count's missing votes could not be given to
  // anyone: one of them may be hers. Nothing is stated. Where the count comes out with the members
  // who had been taking part, it is complete without her and she stays absent.
  const short = (A !== null && heardAye.length < A) || (N !== null && heardNo.length < N);
  const leftUnsettled = evidence.some((e, i) => out[i].vote === null && (e.kind === "silent" || e.kind === "unclear" || (e.kind === "not-called" && e.expected)));
  if (short && leftUnsettled && on("TAKE_ONE_NAMED_AFTER_THE_CALLS")) {
    evidence.forEach((e, i) => {
      if (e.kind !== "not-called" || e.saidAfter !== true || out[i].vote !== "absent" || out[i].settledBy !== "not-called") return;
      out[i] = { vote: null, settledBy: null, blank: "This member's name is said after the last call that could be read, and the clerk's count is more than the answers heard: they may have been called and have answered." };
    });
  }

  // "7 ayes, 1 excused": a count of members not voting can account for someone still unsettled.
  const open = evidence.map((e, i) => ({ e, i })).filter(({ e, i }) => out[i].vote === null && (e.kind === "silent" || e.kind === "not-called" || (e.kind === "unclear" && e.notAVote === true))).map(({ i }) => i);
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
  // Both sides were counted aloud ("8 ayes, 0 nos") and the answers heard meet both counts exactly. A
  // member who was called by name and from whom nothing came back then cast neither an aye nor a no:
  // the clerk's own count of the noes rules out a no said off the microphone, which is why the same
  // member stays blank when only the ayes are counted. Not when a count of members abstaining, excused
  // or absent was announced as well (that count decides, above), and not when any answer was unclear.
  // Marked here; rollcalls.ts states the absence, after the rule for a member never called again.
  if (A !== null && N !== null && a === A && n === N && unclear.length === 0 && counts.abstain === null && counts.excused === null && counts.absent === null) {
    evidence.forEach((e, i) => {
      if (e.kind === "silent" && out[i].vote === null) out[i] = { ...out[i], neitherSide: true };
    });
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
  // When the count of members present is short of the answers heard, a member whose name was not
  // heard could be one of those missing as well as a member who was called and not heard answering,
  // unless the words have established that they were away. (Denver 12714, 0:03:08: "12 members
  // present", ten heard, two called with no answer written, and "Herdy. Here." for the thirteenth.)
  const someMissing = present !== null && present > here;
  evidence.forEach((e, i) => {
    if (e.kind === "unclear" || e.kind === "silent") uncertain.push(i);
    else if (e.kind === "not-called" && someMissing && e.gone !== true && e.never !== true) uncertain.push(i);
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
