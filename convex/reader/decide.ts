// Turning a roll call and the agenda lines it was on into decisions: one member's vote per seat,
// the tally, the announced count, the result and the checks.
//
// One roll call is usually one decision. It becomes several when members vote differently on some of
// the items ("No on 1123 and 1124. Aye on all other bills."): each such item gets its own decision
// with its own tally, and the rest stay together.
//
// An item the motion notes votes on without settling whose ("noting nos on item 6.33 from Council
// Member Ramachandran": more than one no, one name) also gets its own decision. It carries the
// announced result and no votes: every member is left blank on it, because somebody's vote on it
// differs from their answer and it is not known whose. When no result was announced either, there is
// nothing to state about the item and it gets no decision.

import type { Answer, Decision, Exception, MemberVote, PartialNote, PutOff, RollCall, Span, TurnedDown, Word } from "./types";
import { spokenSuffixLines, undotted, withoutLeadingZeros, type AgendaIndex } from "./agenda";
import { settleVotes, type Counts, type Evidence, type Settled } from "./count";
import type { Link, LinkedItem } from "./link";
import { sameKind } from "./noted";
import { namedInNoRollCall, type Analysis } from "./rollcalls";
import { clock, spanOf, textOf } from "./text";
import { on } from "./switches";

type Unit = { key: string; items: LinkedItem[] };

/** Items that share an agenda number are one unit ("item 5.3" and the resolutions listed under it). */
function unitsOf(index: AgendaIndex, items: LinkedItem[]): Unit[] {
  const units: Unit[] = [];
  for (const item of items) {
    const key = index.numberOf.get(item.lineId) ?? `line:${item.lineId}`;
    const unit = units.find((u) => u.key === key);
    if (unit) unit.items.push(item);
    else units.push({ key, items: [item] });
  }
  return units;
}

/**
 * Which unit a spoken reference names. "outside": it names an agenda line that is not part of this
 * vote. "unknown": it names nothing on the agenda.
 */
export function resolveRef(index: AgendaIndex, units: Unit[], ref: string): { unit: Unit } | "outside" | "unknown" {
  if (/^\d{1,3}\.\d{1,3}$/.test(ref)) {
    const unit = units.find((u) => u.key === ref);
    if (unit) return { unit };
    return index.numbers.has(ref) ? "outside" : "unknown";
  }
  const digits = ref.replace(/\D/g, "");
  if (digits.length === 0) return "unknown";
  const matches = units.filter((unit) =>
    unit.items.some((item) => {
      if (!item.fileNumber) return false;
      const whole = item.fileNumber.replace(/\D/g, "");
      const groups = item.fileNumber.match(/\d+/g) ?? [];
      const last = groups.length > 0 ? groups[groups.length - 1] : "";
      return whole === digits || last === digits || (digits.length > whole.length && digits.endsWith(whole) && digits.length - whole.length <= 2);
    }),
  );
  if (matches.length === 1) return { unit: matches[0] };
  if (matches.length > 1) return "unknown";
  // "No on 847" for file 2026-0847: the number as it is said, without its leading zeros. Only where
  // that names exactly one line of the whole agenda (agenda.ts, spokenSuffixLines).
  const spoken = digits.length >= 3 ? spokenSuffixLines(index, digits) : null;
  if (spoken !== null) {
    const unit = units.find((candidate) => candidate.items.some((item) => item.lineId === spoken[0] && item.fileNumber !== null && withoutLeadingZeros((item.fileNumber.match(/\d+/g) ?? [""]).slice(-1)[0]) === digits));
    return unit ? { unit } : "outside";
  }
  if (index.fullDigits.has(digits) || index.suffix.has(digits)) return "outside";
  // "541" for item 5.41: an agenda number said with its dot left out (agenda.ts, undotted).
  const number = /^\d{2,4}$/.test(ref) ? undotted(index, ref) : null;
  if (number !== null) {
    const unit = units.find((candidate) => candidate.key === number);
    return unit ? { unit } : "outside";
  }
  return "unknown";
}

/**
 * The lines a roll call on the consent calendar states nothing about (Link.setAside), as units, so
 * that a spoken reference can be looked up among them the way it is among the items voted on.
 */
function asideUnits(index: AgendaIndex, setAside: string[]): Unit[] {
  const span: Span = { from: 0, to: 0, startMs: 0, endMs: 0 };
  return unitsOf(
    index,
    setAside.map((lineId) => ({ lineId, fileNumber: index.byId.get(lineId)?.fileNumber ?? null, how: "section" as const, evidence: span })),
  );
}

/** Why every member is blank on an item a partial note names, as a sentence without the time to listen at. */
function doubtInWords(note: PartialNote, words: Word[]): string {
  const said = textOf(words, note.evidence.from, note.evidence.to).replace(/[.,;:?!]+$/, "");
  switch (note.why) {
    case "one-name-for-several":
      return `More than one vote of “${note.answer}” was noted on this item and one name could be read, so it is not known whose they are: “${said}”.`;
    case "name-not-read":
      return `A vote of “${note.answer}” was noted on this item for a list of members, and a name in it could not be read: “${said}”.`;
    default:
      return `A vote of “${note.answer}” was noted on this item with no name that could be read: “${said}”.`;
  }
}

/** The same for an item that more than one partial note names: each note in turn, in the order said. */
function doubtsInWords(notes: PartialNote[], words: Word[]): string {
  return notes.map((note) => doubtInWords(note, words)).join(" ");
}

/**
 * Why code makes no decisions from a roll call whose motion carries a partial note, in plain words:
 * one sentence for each item that stands in the way, and none when the roll call can be decided.
 *
 * A partial note is carried on its own items alone. That needs every item it names to be an item of
 * this vote, so that it is known where the doubt lies. A note that names anything else is like any
 * other note that could not be read: somebody's vote differs, and it is not known on what.
 */
export function partialNoteRefusals(index: AgendaIndex, words: Word[], rollCall: RollCall, items: LinkedItem[], setAside: string[] = []): string[] {
  const reasons: string[] = [];
  const units = unitsOf(index, items);
  const aside = asideUnits(index, setAside);
  for (const note of rollCall.partialNotes ?? []) {
    const said = textOf(words, note.evidence.from, note.evidence.to).replace(/[.,;:?!]+$/, "");
    for (const ref of note.refs) {
      const where = resolveRef(index, units, ref);
      // An item of this same calendar about which nothing is stated: the note is about that item.
      if (where === "outside" && typeof resolveRef(index, aside, ref) !== "string") continue;
      if (where === "outside") reasons.push(`The motion notes a vote on ${ref}, which is not among the items of this roll call, in words that do not settle whose it is: “${said}”.`);
      else if (where === "unknown") reasons.push(`The motion notes a vote on “${ref}”, which matches nothing on the agenda, in words that do not settle whose it is: “${said}”.`);
    }
  }
  return reasons;
}

export function tallyOf(votes: MemberVote[]): Decision["tally"] {
  const tally = { ayes: 0, noes: 0, abstain: 0, excused: 0, absent: 0, blank: 0 };
  for (const vote of votes) {
    switch (vote.vote) {
      case "aye":
        tally.ayes++;
        break;
      case "no":
        tally.noes++;
        break;
      case "abstain":
      case "recused":
      case "present":
        tally.abstain++;
        break;
      case "excused":
        tally.excused++;
        break;
      case "absent":
        tally.absent++;
        break;
      default:
        tally.blank++;
    }
  }
  return tally;
}

function anyCount(counts: Counts | null): boolean {
  return counts !== null && (counts.ayes !== null || counts.noes !== null);
}

/**
 * The result of a decision: what was announced. When nobody says a result and the clerk counted both
 * sides aloud with no noes ("Ayes 8, noes 0. Thank you. And finally, Councilman…"), the count is the
 * result: a motion with no vote against it and at least three quarters of the seated members for it
 * carried, whatever number of votes it needed. Fewer ayes than that, or no count of the noes, and
 * nothing is stated.
 */
function resultOf(announcement: RollCall["announcement"], counts: Counts | null, seated: number, tally: Decision["tally"], doubted: boolean): { result: "passed" | "failed" | null; resultWords: string | null } {
  if (announcement && announcement.result !== null) return { result: announcement.result, resultWords: announcement.resultWords };
  if (counts !== null && counts.ayes !== null && counts.noes === 0 && seated > 0 && counts.ayes * 4 >= seated * 3) {
    return { result: "passed", resultWords: `${counts.ayes} ayes, 0 noes` };
  }
  // "With a vote of 8 ayes.": a clerk who counts the noes only when there are some. The ayes she
  // counted are three quarters of the seated members or more, she counted no noes, and no member is
  // heard or settled as a no. Not for an item on which votes were noted that the words do not
  // settle: the count is the calendar's, and that item's own ayes are not known.
  if (on("TAKE_ONE_RESULT_FROM_THE_AYES") && !doubted && counts !== null && counts.ayes !== null && counts.noes === null && tally.noes === 0 && seated > 0 && counts.ayes * 4 >= seated * 3) {
    return { result: "passed", resultWords: `${counts.ayes} ayes` };
  }
  // Nothing was heard after the last answer, no count and no result. Every seated member's answer is
  // known, none is a no, and three quarters or more are ayes.
  if (on("TAKE_ONE_RESULT_FROM_THE_ANSWERS") && !anyCount(counts) && tally.blank === 0 && tally.noes === 0 && seated > 0 && tally.ayes * 4 >= seated * 3) {
    return { result: "passed", resultWords: `${tally.ayes} ayes heard` };
  }
  return { result: announcement ? announcement.result : null, resultWords: announcement ? announcement.resultWords : null };
}

/** Build the decisions one linked vote roll call makes. */
export function buildDecisions(analysis: Analysis, index: AgendaIndex, rollCall: RollCall, link: Link): { decisions: Decision[]; notes: string[] } {
  const words = analysis.tok.words;
  const roster = analysis.roster;
  const rc = rollCall.index;
  const baseEvidence = analysis.evidence[rc];
  const baseSettled = analysis.settled[rc];
  const callOf = analysis.callOf[rc];
  const notes: string[] = [...link.notes];
  const announcement = rollCall.announcement;
  const units = unitsOf(index, link.items);
  // The callers check this before they build. If one did not, it gets no decisions and not wrong ones.
  const refused = partialNoteRefusals(index, words, rollCall, link.items, link.setAside ?? []);
  if (refused.length > 0) return { decisions: [], notes: [...notes, ...refused] };
  const aside = asideUnits(index, link.setAside ?? []);
  const setAside = (ref: string) => typeof resolveRef(index, aside, ref) !== "string";
  // The units a partial note names, each with every such note, in the order said. Somebody's vote on
  // each differs from their answer, and it is not known whose.
  const doubted = new Map<string, PartialNote[]>();
  for (const note of [...(rollCall.partialNotes ?? [])].sort((x, y) => x.evidence.from - y.evidence.from)) {
    for (const ref of note.refs) {
      const where = resolveRef(index, units, ref);
      if (typeof where === "string") {
        if (setAside(ref)) notes.push(`A vote of “${note.answer}” was noted on ${ref}, about which nothing is stated from this roll call: “${textOf(words, note.evidence.from, note.evidence.to).replace(/[.,;:?!]+$/, "")}”.`);
        continue;
      }
      const list = doubted.get(where.unit.key) ?? [];
      if (!list.includes(note)) list.push(note);
      doubted.set(where.unit.key, list);
    }
  }

  // Votes that apply to some items only, said by the member or noted by the clerk.
  const exceptions: Exception[] = [...rollCall.exceptions];
  for (const call of rollCall.calls) for (const exception of call.exceptions) exceptions.push(exception);
  const byUnit = new Map<string, Exception[]>();
  const unsettled = new Map<string, string>();
  // A note said after the roll call that gives a member another vote on an item than was already
  // noted or said for that member: by unit, then by member, the two statements. Neither is taken.
  const contested = new Map<string, Map<string, [Exception, Exception]>>();
  const saidAfter = (exception: Exception) => exception.saidBy === "clerk" && exception.evidence.from >= rollCall.span.to;
  for (const exception of exceptions) {
    const name = roster.find((member) => member.id === exception.memberId)?.lastName ?? exception.memberId;
    let placed = 0;
    const loose: string[] = [];
    for (const ref of exception.refs) {
      const where = resolveRef(index, units, ref);
      if (where === "outside" && setAside(ref)) {
        // The item is one of this calendar's, and nothing is stated about it here. The member's vote
        // on it differs, and that is all the note says: their vote on the other items is their answer.
        notes.push(`A vote of “${exception.answer}” was noted for ${name} on ${ref}, about which nothing is stated from this roll call.`);
        placed++;
        continue;
      }
      if (typeof where === "string") {
        loose.push(ref);
        if (where === "outside") notes.push(`A vote of “${exception.answer}” was noted for ${name} on ${ref}, which is not among the items of this roll call.`);
        else notes.push(`A vote of “${exception.answer}” was noted for ${name} on “${ref}”, which matches nothing on the agenda.`);
        continue;
      }
      const list = byUnit.get(where.unit.key) ?? [];
      const earlier = list.find((other) => other.memberId === exception.memberId);
      if (!earlier) list.push(exception);
      else if (!sameKind(earlier.answer, exception.answer) && (saidAfter(earlier) || saidAfter(exception))) {
        const members = contested.get(where.unit.key) ?? new Map<string, [Exception, Exception]>();
        if (!members.has(exception.memberId)) members.set(exception.memberId, [earlier, exception]);
        contested.set(where.unit.key, members);
      }
      byUnit.set(where.unit.key, list);
      placed++;
    }
    if (placed === 0) {
      // We know this member voted differently on something, and not on what. Their vote on the rest cannot be stated.
      const said = textOf(words, exception.evidence.from, exception.evidence.to).replace(/[.,;:?!]+$/, "");
      unsettled.set(
        exception.memberId,
        loose.length > 0
          ? `A vote of “${exception.answer}” was noted for this member on an item that could not be identified (“${loose.join(", ")}”).`
          : exception.saidBy === "clerk"
            ? `A vote of “${exception.answer}” was noted for this member on items that could not all be read: “${said}”.`
            : `This member stated a vote of “${exception.answer}” on items that could not be identified.`,
      );
    }
  }

  const topCounts: Counts | null = announcement
    ? { ayes: announcement.ayes, noes: announcement.noes, abstain: announcement.abstain, excused: announcement.excused, absent: announcement.absent, present: announcement.present }
    : null;
  const countsForUnit = (unit: Unit): Counts | null => {
    if (!announcement) return null;
    for (const entry of announcement.byRef) {
      const where = resolveRef(index, [unit], entry.ref);
      if (typeof where !== "string") return { ayes: entry.ayes, noes: entry.noes, abstain: null, excused: null, absent: null, present: null };
    }
    return null;
  };

  const excepted = units.filter((unit) => byUnit.has(unit.key) || doubted.has(unit.key));
  const rest = units.filter((unit) => !byUnit.has(unit.key) && !doubted.has(unit.key));
  type Group = { items: LinkedItem[]; overrides: Exception[]; counts: Counts | null; isRest: boolean; doubt: PartialNote[] | null; contested: Map<string, [Exception, Exception]>; putOff?: PutOff; turnedDown?: TurnedDown };
  const groups: Group[] = [];
  for (const unit of excepted) {
    const doubt = doubted.get(unit.key) ?? null;
    // On a doubted unit a vote the clerk noted for a named member is not taken either: the note that
    // could not be read may be about that same member. Only a member's own statement of their vote on
    // this very item stands, and not when a half-read note names that member with another vote
    // ("noting abstentions on item 4.2 from Council Member Boone", and Boone answers "No on 4.2").
    const overrides = (byUnit.get(unit.key) ?? []).filter((exception) => {
      if (doubt === null) return true;
      return exception.saidBy === "member" && !doubt.some((note) => note.named.includes(exception.memberId) && !sameKind(note.answer, exception.answer));
    });
    groups.push({ items: unit.items, overrides, counts: countsForUnit(unit), isRest: false, doubt, contested: contested.get(unit.key) ?? new Map<string, [Exception, Exception]>() });
  }
  if (rest.length > 0) {
    let counts: Counts | null = anyCount(topCounts) ? topCounts : null;
    if (counts === null && excepted.length === 0 && rest.length === 1) counts = countsForUnit(rest[0]);
    // "On Bill 847, 5 ayes, 4 nos. And on bills 982, 983, 984 and 994, 9 ayes.": no count for "all
    // other bills", and one count stated for a list. When every item decided together here was
    // listed with that same count, it is their count.
    if (counts === null && rest.length > 1) {
      const each = rest.map((unit) => countsForUnit(unit));
      const first = each[0];
      if (first !== null && each.every((own) => own !== null && own.ayes === first.ayes && own.noes === first.noes)) counts = first;
    }
    groups.push({ items: rest.flatMap((unit) => unit.items), overrides: [], counts, isRest: true, doubt: null, contested: new Map<string, [Exception, Exception]>() });
  }
  // The items the motion itself puts off to another day ("which includes continuing item 6.5"). The
  // roll call is the vote on that as well: every member's vote on it is their answer, with the count
  // announced for the motion. It is a step on the way for those items, stated as what it does.
  for (const also of link.alsoPutsOff ?? []) {
    groups.push({ items: also.items, overrides: [], counts: anyCount(topCounts) ? topCounts : null, isRest: false, doubt: null, contested: new Map<string, [Exception, Exception]>(), putOff: also.word });
  }
  // The items the same motion turns down ("a motion to reject the slate", on the resolution that
  // would accept it): every member's vote on that is their answer too, as a vote to turn it down.
  for (const also of link.alsoTurnsDown ?? []) {
    groups.push({ items: also.items, overrides: [], counts: anyCount(topCounts) ? topCounts : null, isRest: false, doubt: null, contested: new Map<string, [Exception, Exception]>(), turnedDown: also.word });
  }

  const floor: Span = spanOf(words, Math.min(link.floorFrom, rollCall.lead.from), rollCall.lead.from);
  const decisions: Decision[] = [];
  for (const group of groups) {
    if (group.doubt !== null && (!announcement || announcement.result === null)) {
      // No votes can be stated on this item, and no result was announced either. A decision with
      // neither would say nothing, and whatever counted its votes would take it for a motion that
      // failed. The item is left out; the rest of the roll call does not depend on it.
      const files = group.items.map((item) => item.fileNumber ?? item.lineId).join(", ");
      notes.push(`Nothing is stated about ${files}: ${doubtsInWords(group.doubt, words).replace(/^./, (first) => first.toLowerCase())} No result was announced for the roll call either.`);
      continue;
    }
    const override = new Map<string, Exception>();
    for (const exception of group.overrides) override.set(exception.memberId, exception);
    let settled: Settled[];
    if (override.size === 0) {
      // The roll call as answered. It was checked against the announced count when it was read; only
      // re-check when the count for this decision is a different one.
      if (group.counts !== null && group.counts !== topCounts) {
        settled = settleVotes(baseEvidence, group.counts);
        // A member named in no roll call of the meeting, by the same rule as when the roll call was read.
        namedInNoRollCall(baseEvidence, settled, group.counts, analysis.rollCallsWithNames, rollCall.calls.length > 0);
      } else {
        settled = baseSettled.map((s) => ({ ...s }));
      }
    } else if (group.counts !== null) {
      const evidence: Evidence[] = roster.map((member, m) => {
        const exception = override.get(member.id);
        if (!exception) return baseEvidence[m];
        return { kind: "heard", answer: exception.answer, word: textOf(words, exception.evidence.from, exception.evidence.to), source: "exception" };
      });
      settled = settleVotes(evidence, group.counts);
      namedInNoRollCall(evidence, settled, group.counts, analysis.rollCallsWithNames, rollCall.calls.length > 0);
    } else {
      settled = roster.map((member, m) => {
        const exception = override.get(member.id);
        return exception ? { vote: exception.answer, settledBy: "exception" as const, blank: null } : { ...baseSettled[m] };
      });
    }

    const votes: MemberVote[] = roster.map((member, m) => {
      const callIndex = callOf[m];
      const call = callIndex === null ? null : rollCall.calls[callIndex];
      const exception = override.get(member.id) ?? null;
      const listenAt = clock(call ? call.name.startMs : rollCall.span.startMs);
      let vote: Answer | null = settled[m].vote;
      let settledBy = settled[m].settledBy;
      let blankReason: string | null = settled[m].blank !== null ? `${settled[m].blank} Listen at ${listenAt}.` : null;
      if (vote !== null && exception === null && unsettled.has(member.id)) {
        vote = null;
        settledBy = null;
        blankReason = `${unsettled.get(member.id)} Listen at ${clock(rollCall.lead.startMs)}.`;
      }
      const clash = group.contested.get(member.id);
      if (clash) {
        // Two statements of this member's vote on this item, one of them made after the roll call, that
        // do not say the same thing. Neither is taken.
        const [first, second] = [...clash].sort((x, y) => x.evidence.from - y.evidence.from);
        const said = (statement: Exception) => textOf(words, statement.evidence.from, statement.evidence.to).replace(/[.,;:?!]+$/, "");
        vote = null;
        settledBy = null;
        blankReason = `Two different votes were stated for this member on this item: “${said(first)}” and then “${said(second)}”. Listen at ${clock(first.evidence.startMs)}.`;
      }
      if (group.doubt !== null && !(exception !== null && vote !== null)) {
        // Nobody's vote on this item is stated from the roll call's answers: not an aye, and not an
        // "excused" either. What is left is a member's own statement on this item, when there is one.
        vote = null;
        settledBy = null;
        blankReason = `${doubtsInWords(group.doubt, words)} Listen at ${clock(group.doubt[0].evidence.startMs)}.`;
      }
      if (vote === null && blankReason === null) blankReason = `The words do not settle this vote. Listen at ${listenAt}.`;
      // The member's own voice: their answer in the roll call, or their own statement of an exception.
      const ownException = exception !== null && exception.saidBy === "member";
      const answerSpan = ownException ? exception.evidence : exception !== null ? null : call ? call.answerSpan : null;
      return {
        memberId: member.id,
        vote,
        blankReason,
        call: callIndex,
        nameAtMs: call ? call.name.startMs : null,
        answerAtMs: answerSpan ? answerSpan.startMs : null,
        answerEndMs: answerSpan ? answerSpan.endMs : null,
        calledAs: call ? call.calledAs : null,
        heard: ownException ? textOf(words, exception.evidence.from, exception.evidence.to) : call ? call.heard : null,
        settledBy,
        ...(vote !== null && exception === null && settled[m].why ? { settledWhy: settled[m].why } : {}),
        exceptionEvidence: exception ? exception.evidence : null,
      };
    });

    const tally = tallyOf(votes);
    const counts = group.counts;
    let matches: boolean | null = null;
    if (counts !== null && (counts.ayes !== null || counts.noes !== null)) {
      matches = (counts.ayes === null || counts.ayes === tally.ayes) && (counts.noes === null || counts.noes === tally.noes);
      if (matches && counts.abstain !== null && counts.abstain !== tally.abstain) matches = false;
      if (matches && counts.excused !== null && counts.absent === null && counts.excused !== tally.excused + tally.absent) matches = false;
    }
    // What became of these items when the motion is not their passage. A group the motion puts off
    // or turns down carries its own word; the others carry the link's.
    const putOff = group.putOff ?? (group.turnedDown ? undefined : link.putOff);
    const turnedDown = group.turnedDown ?? (group.putOff ? undefined : link.turnedDown);
    // "The slate is rejected", announced of a motion to reject, says that the motion carried.
    const saidOfTheItem = turnedDown !== undefined && announcement !== null && announcement.result === "failed" && /\b(rejected|denied)\b/i.test(announcement.resultWords ?? "");
    decisions.push({
      rollCall: rc,
      kind: group.items.length > 1 ? "together" : "decision",
      motion: group.putOff ? "procedural" : link.motion,
      ...(putOff ? { putOff } : {}),
      ...(turnedDown ? { turnedDown } : {}),
      motionText: link.motionText,
      items: group.items.map((item) => ({ lineId: item.lineId, fileNumber: item.fileNumber, how: item.how, evidence: item.evidence })),
      votes,
      tally,
      announcedAyes: counts ? counts.ayes : null,
      announcedNoes: counts ? counts.noes : null,
      // What became of the item, when a motion to reject it failed; otherwise what was announced, or
      // the count when nobody says a result and no vote was against.
      ...(saidOfTheItem ? { result: "passed" as const, resultWords: announcement ? announcement.resultWords : null } : resultOf(announcement, counts, roster.length, tally, group.doubt !== null)),
      checks: {
        everyoneAccountedFor: votes.every((vote) => vote.vote !== null || vote.blankReason !== null),
        matchesAnnouncement: matches,
      },
      floor,
    });
  }
  return { decisions, notes };
}
