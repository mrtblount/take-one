// Whose words a stretch of debate is.
//
// The chair hands the floor to a member by name ("Councilmember Lewis."), and the member usually opens
// by thanking the chair. This file finds those hand-offs and nothing else: a turn is returned only when
// the chair's cue is a short utterance naming exactly one seated member. A member naming a colleague
// in the middle of their own remarks is not a hand-off. Missing a turn is preferred to inventing one,
// because a turn decides whose voice a quote is attributed to.

import type { Member, Span, Turn, Word } from "./types";
import { isTitle, matchName, nameIndex, type NameIndex } from "./names";
import { analyse } from "./rollcalls";
import { bare, fingerprint, plain, sentenceEnd, spanOf, textOf, tokenize, type Tokens } from "./text";

/** How names are recognised in debate: by the roster, and by spellings this meeting's roll calls taught. */
type Who = {
  names: NameIndex;
  /** A spelling the roll calls tied to one member ("Juarez" for Torres, from the calling order), in plain form. Matched exactly. */
  learned: Map<string, string>;
};

const whoCache = new WeakMap<Word[], { signature: string; who: Who }>();

/** The roster as the name matcher sees it, plus the spellings of each member's name heard in this meeting's roll calls. */
function whoIsWho(words: Word[], roster: Member[]): Who {
  const signature = `${fingerprint(words)}#${roster.map((member) => `${member.id}|${member.lastName}|${(member.aliases ?? []).join(",")}`).join(";")}`;
  const cached = whoCache.get(words);
  if (cached && cached.signature === signature) return cached.who;
  const seen = new Map<string, Set<string>>();
  for (const rollCall of analyse(words, roster).rollCalls) {
    for (const call of rollCall.calls) {
      if (call.memberId === null || call.calledAs.length === 0) continue;
      const key = plain(call.calledAs);
      const members = seen.get(key) ?? new Set<string>();
      members.add(call.memberId);
      seen.set(key, members);
    }
  }
  const learned = new Map<string, string>();
  for (const [spelling, members] of seen) if (members.size === 1 && spelling.length >= 3) learned.set(spelling, [...members][0]);
  const who: Who = { names: nameIndex(roster), learned };
  whoCache.set(words, { signature, who });
  return who;
}

/** Titles that mark a member of the body. A cue hands the floor to a member, so it carries one of these; "Mr. Brown" may be anyone. */
const COUNCIL_TITLES = new Set(["councilmember", "councilmembers", "councilman", "councilwoman", "councilperson", "council", "alderman", "alderwoman", "alderperson", "commissioner", "supervisor", "trustee", "selectman", "selectwoman", "tem", "protem", "vicemayor"]);

/** Words that may come before the title in a cue without changing what it is. */
const FILLERS = new Set(["uh", "um", "okay", "ok", "all", "right", "alright", "and", "now", "next", "oh", "so", "yes", "yeah", "well", "great", "then", "first", "second", "third", "round", "sorry", "if", "not", "also", "lets", "see"]);

/** Words that say the chair is handing over the floor, when they come before the name: "we'll start with", "let's go with". */
const HANDOFF_BEFORE = new Set(["start", "started", "begin", "go", "next", "queue", "queued", "recognize", "recognizes"]);
/**
 * Looser words of the same kind ("I did want to hear from Councilmember Unger"). They do not start a
 * turn, because a member may say them too, but whoever had the floor is not assumed to keep it.
 */
const HANDOFF_LOOSE = new Set(["hear", "call", "back", "going", "over", "turn", "up"]);

/** A named person in a sentence: a title followed by a name. `memberId` is null when the name is nobody seated. */
type Named = { memberId: string | null; from: number; to: number; council: boolean };

function namedIn(tok: Tokens, who: Who, from: number, to: number): Named[] {
  const found: Named[] = [];
  let j = from;
  while (j < to) {
    if (!isTitle(tok.plain[j])) {
      j++;
      continue;
    }
    const start = j;
    let k = j;
    let council = false;
    // "Council" alone is not a personal title: "Council Resolution 1796", "Council Bill 26-1814".
    let personal = false;
    while (k < to && isTitle(tok.plain[k])) {
      if (COUNCIL_TITLES.has(tok.plain[k])) council = true;
      if (tok.plain[k] !== "council") personal = true;
      k++;
    }
    if (k >= to) break;
    let best: { memberId: string; length: number; score: number } | null = null;
    let joined = "";
    for (let length = 1; length <= 3 && k + length <= to; length++) {
      const word = tok.plain[k + length - 1];
      if (word.length === 0 || isTitle(word) || word === "and") break;
      joined += word;
      // A spelling this meeting's roll calls tied to one member counts as that member's name.
      const taught = who.learned.get(joined);
      const match = matchName(who.names, joined);
      if (match && match.strong && (!best || match.score >= best.score)) best = { memberId: match.memberId, length, score: match.score };
      else if (taught !== undefined && !best) best = { memberId: taught, length, score: 0.72 };
      if (tok.end[k + length - 1] || tok.comma[k + length - 1]) break;
    }
    if (best) {
      found.push({ memberId: best.memberId, from: start, to: k + best.length, council });
      j = k + best.length;
      continue;
    }
    // A title followed by a capitalised word that is nobody seated: staff, a member of the public, or a misheard name.
    if (personal && /^[A-Z][A-Za-zÀ-ÿ'’-]{2,}$/.test(bare(tok.words[k].w))) {
      let end = k + 1;
      if (end < to && !tok.end[k] && !tok.comma[k] && /^[A-Z][A-Za-zÀ-ÿ'’-]{2,}$/.test(bare(tok.words[end].w)) && !isTitle(tok.plain[end])) end++;
      found.push({ memberId: null, from: start, to: end, council });
      j = end;
      continue;
    }
    j = k;
  }
  return found;
}

/** Phrases after the name that hand over the floor: "you're back up", "we have you up next", "please go ahead". */
function handsOver(tok: Tokens, from: number, to: number): boolean {
  if (to - from > 16) return false;
  const words = tok.plain.slice(from, to);
  const text = ` ${words.join(" ")} `;
  return /^ (please )?(go ahead|proceed)\b/.test(text) || /^ (youre|you are) (back )?(up|next|recognized)\b/.test(text) || /^ we have you (back )?(up )?(next|first)?\b/.test(text) || /^ (you have the floor|the floor is yours)\b/.test(text);
}

type Cue =
  /** The chair names one seated member and hands over the floor. `needsThanks`: only if the member then thanks the chair by title. */
  | { kind: "handoff"; memberId: string; needsThanks: boolean; to: number }
  /** The chair (or someone addressing a member) is speaking; whoever had the floor no longer does. */
  | { kind: "chair"; to: number };

/** Sentence openings that are the chair running the meeting. */
const CHAIR_OPENINGS: string[][] = [
  ["seeing", "no"],
  ["seeing", "none"],
  ["madam", "secretary"],
  ["madam", "clerk"],
  ["mr", "clerk"],
  ["will", "the", "clerk"],
  ["would", "the", "clerk"],
  ["all", "in", "favor"],
  ["all", "those", "in", "favor"],
  ["those", "opposed"],
  ["any", "opposed"],
  ["is", "there", "a", "motion"],
  ["is", "there", "a", "second"],
  ["ill", "entertain"],
  ["it", "has", "been", "moved"],
  ["any", "further"],
  ["any", "other"],
  ["any", "discussion"],
  ["any", "questions"],
  ["any", "comments"],
  ["is", "there", "any"],
  ["are", "there", "any"],
  ["second"],
  ["i", "second"],
  ["so", "moved"],
  ["anyone", "else"],
  ["anything", "else"],
  ["questions", "and", "comments"],
  ["questions", "from", "members"],
  ["comments", "by", "members"],
  ["comments", "from", "members"],
  ["there", "is", "another"],
  ["lets", "go", "to", "the", "public"],
  ["the", "public", "hearing", "is"],
  ["we", "have", "members", "in", "the", "queue"],
];

function opensWith(tok: Tokens, at: number, to: number, phrase: string[]): boolean {
  if (at + phrase.length > to) return false;
  for (let i = 0; i < phrase.length; i++) if (tok.plain[at + i] !== phrase[i]) return false;
  return true;
}

/** Read the sentence at `s` as a cue, if it is one. */
function cueAt(tok: Tokens, who: Who, s: number, limit: number): Cue | null {
  const e = Math.min(sentenceEnd(tok, s), limit);
  // What comes before a dash was abandoned: "If there's no further— Councilwoman Strassburger."
  let from = s;
  for (let i = s; i < e - 1; i++) if (tok.dash[i]) from = i + 1;
  let first = from;
  while (first < e && FILLERS.has(tok.plain[first])) first++;
  for (const phrase of CHAIR_OPENINGS) if (opensWith(tok, first, e, phrase)) return { kind: "chair", to: e };

  const named = namedIn(tok, who, from, e);
  if (named.length === 0) return null;
  const length = e - from;
  if (named.length > 1) return length <= 16 ? { kind: "chair", to: e } : null;
  // Only a member's title hands over the floor. "Mr. Brown." may be a member of the public being called.
  const only = named[0].council ? named[0] : { ...named[0], memberId: null };
  const before = tok.plain.slice(from, only.from);
  const afterEmpty = only.to >= e;
  const fillersOnly = before.every((word) => FILLERS.has(word));
  const thanks = before.length >= 2 && before.length <= 5 && before.includes("thank") && before.every((word) => FILLERS.has(word) || ["thank", "you", "thanks", "much", "very"].includes(word));

  if (afterEmpty && fillersOnly) {
    // "Councilmember Lewis." / "Uh, Council Member Lewis."
    return only.memberId !== null ? { kind: "handoff", memberId: only.memberId, needsThanks: false, to: e } : { kind: "chair", to: e };
  }
  if (afterEmpty && thanks) {
    // "Thank you, Councilmember Sawyer." may thank the last speaker or call the next one. It is a hand-off
    // only when the member named then thanks the chair.
    return only.memberId !== null ? { kind: "handoff", memberId: only.memberId, needsThanks: true, to: e } : { kind: "chair", to: e };
  }
  if (afterEmpty && !before.includes("thank") && !before.includes("thanks")) {
    // "Okay, we will get started with Councilmember Watson." / "Let's go with Councilmember Flynn."
    const short = before.length <= 8 || (before.length <= 12 && (before.includes("queue") || before.includes("queued")));
    if (short && before.some((word) => HANDOFF_BEFORE.has(word))) {
      return only.memberId !== null ? { kind: "handoff", memberId: only.memberId, needsThanks: false, to: e } : { kind: "chair", to: e };
    }
    if (before.length <= 14 && before.some((word) => HANDOFF_BEFORE.has(word) || HANDOFF_LOOSE.has(word))) return { kind: "chair", to: e };
  }
  if (fillersOnly && !afterEmpty) {
    // "Councilmember Lewis, you're back up." hands over; "Council Member Watson, I think we got your comments." does not.
    if (only.memberId !== null && handsOver(tok, only.to, e)) return { kind: "handoff", memberId: only.memberId, needsThanks: false, to: e };
    return length <= 16 ? { kind: "chair", to: e } : null;
  }
  return null;
}

const CHAIR_TITLES = new Set(["president", "chair", "chairman", "chairwoman", "chairperson", "mayor", "speaker", "tem"]);
const OPENERS = new Set(["yeah", "yes", "um", "uh", "okay", "ok", "well", "all", "right", "alright", "hi", "so", "oh", "great"]);

/** Whether the words at `at` open by thanking the chair. `byTitle`: the chair is addressed ("Thank you, Madam President."). */
function thanksAt(tok: Tokens, at: number, limit: number): { thanked: boolean; byTitle: boolean } {
  let i = at;
  while (i < limit && i - at < 4 && OPENERS.has(tok.plain[i])) i++;
  const thanked = i < limit && (tok.plain[i] === "thanks" || (tok.plain[i] === "thank" && i + 1 < limit && tok.plain[i + 1] === "you"));
  if (!thanked) return { thanked: false, byTitle: false };
  const until = Math.min(limit, sentenceEnd(tok, i), i + 9);
  let byTitle = false;
  for (let k = i; k < until; k++) if (CHAIR_TITLES.has(tok.plain[k])) byTitle = true;
  return { thanked: true, byTitle };
}

/** A sentence that is only thanks, with no title in it: the chair's "Thank you." between speakers. */
function bareThanks(tok: Tokens, s: number, e: number): boolean {
  if (e - s > 5) return false;
  let any = false;
  for (let i = s; i < e; i++) {
    const word = tok.plain[i];
    if (word === "thank" || word === "thanks") any = true;
    else if (!["you", "so", "much", "very", "okay", "ok", "all", "right", "great", "alright"].includes(word)) return false;
  }
  return any;
}

/** A short sentence in which a member thanks the chair by title: their closing words. */
function closingThanks(tok: Tokens, s: number, e: number): boolean {
  let thanked = false;
  let titled = false;
  for (let i = s; i < e; i++) {
    if (tok.plain[i] === "thank" || tok.plain[i] === "thanks") thanked = true;
    if (CHAIR_TITLES.has(tok.plain[i])) titled = true;
  }
  return thanked && titled;
}

/**
 * Where a member's words end before the chair's cue at `cue`. The chair usually says "Thank you." and
 * perhaps a short remark before naming the next speaker; those are not the member's words. The
 * member's own closing thanks to the chair ("Thank you, Madam President.") is.
 */
function endBefore(tok: Tokens, cue: number, start: number): number {
  let s = cue;
  let cut = cue;
  for (let walked = 0; walked < 4 && s > start; walked++) {
    const from = Math.max(tok.sentStart[s - 1], start);
    if (s - from > 12) break;
    if (bareThanks(tok, from, s)) cut = from;
    // The member's thanks to the chair at the very start of the turn is an opening, not a closing.
    else if (from > start && closingThanks(tok, from, s)) return s;
    s = from;
  }
  return cut;
}

/** Words for a job or an office, as people give them when they introduce themselves at the microphone. */
const ROLE_WORDS = new Set(["director", "manager", "attorney", "department", "office", "division", "deputy", "chief", "executive", "analyst", "administrator", "counsel", "ceo", "coordinator", "officer", "authority", "bureau", "staff", "planner", "engineer", "behalf", "protection", "services", "agency", "commission", "association", "union", "representing"]);

/** Bare titles used to address someone: "You hit the nail on the head, Councilman." */
const VOCATIVES = new Set(["councilman", "councilwoman", "councilmember", "councilperson", "sir", "maam", "madam"]);

/** First words of an answer to a question that was put to someone. */
const ANSWER_STARTS = new Set(["yes", "yeah", "yep", "no", "nope", "correct", "sure", "absolutely", "certainly", "exactly", "thats", "thank", "thanks"]);

function capitalised(tok: Tokens, at: number): boolean {
  return /^[A-Z][A-Za-zÀ-ÿ'’-]+$/.test(bare(tok.words[at].w));
}

/**
 * Signs inside a turn that someone else has started speaking: staff answering a question, a speaker
 * introducing themselves, someone addressing the member who has the floor.
 */
function otherSpeakerAt(tok: Tokens, who: Who, s: number, e: number, memberId: string, afterQuestion: boolean): boolean {
  const names = who.names;
  const a = tok.plain[s];
  const b = s + 1 < e ? tok.plain[s + 1] : "";
  if (a === "good" && (b === "morning" || b === "afternoon" || b === "evening")) return true;
  const text = ` ${tok.plain.slice(s, Math.min(e, s + 10)).join(" ")} `;
  if (/ my name is /.test(text)) return true;
  if (/ (thank you|thanks) for (the|that|your) question/.test(text) || / (great|good) question /.test(text)) return true;
  // Someone addresses the member who has the floor by title and name: they are not the one speaking.
  for (const named of namedIn(tok, who, s, e)) if (named.memberId === memberId) return true;
  // "Melanie Sobel, Director of Denver Animal Protection." / "Josh Rolfe with Denver Animal Protection."
  if (e - s <= 14 && s + 1 < e && capitalised(tok, s) && capitalised(tok, s + 1) && !isTitle(a) && !isTitle(b) && matchName(names, a) === null && matchName(names, b) === null) {
    const next = s + 2 < e ? tok.plain[s + 2] : "";
    const breaks = tok.comma[s + 1] || next === "with" || next === "from";
    let role = false;
    for (let i = s + 2; i < e; i++) if (ROLE_WORDS.has(tok.plain[i])) role = true;
    if (breaks && role) return true;
  }
  // A short sentence that ends by addressing a council member: the member is being spoken to.
  if (e - s <= 12 && e - s >= 2 && VOCATIVES.has(tok.plain[e - 1])) return true;
  // The sentence before was a question put to someone, and this one begins like an answer.
  if (afterQuestion && ANSWER_STARTS.has(a)) return true;
  return false;
}

/**
 * Find the turns inside `floor`: each place where the chair hands the floor to one named member, and
 * the member's words up to where the chair (or another speaker) comes in or the floor ends.
 */
/** Whether the sentence thanks one member by title and name: "Thank you, Councilmember Ramachandran." */
function thanksMember(tok: Tokens, who: Who, s: number, e: number, memberId: string): boolean {
  if (e - s > 12) return false;
  let thanked = -1;
  for (let i = s; i < e; i++) {
    if (tok.plain[i] === "thanks" || (tok.plain[i] === "thank" && i + 1 < e && tok.plain[i + 1] === "you")) {
      thanked = i;
      break;
    }
  }
  if (thanked < 0) return false;
  const named = namedIn(tok, who, thanked, e);
  return named.length === 1 && named[0].memberId === memberId;
}

/**
 * Find the turns inside `floor`: each place where the chair hands the floor to one named member, and
 * the member's words up to where the chair (or another speaker) comes in or the floor ends.
 *
 * A turn is confirmed in one of two ways: the member's first words thank the chair (`acknowledged`),
 * or the turn ends with the member being thanked by name (`closedByChair`). A turn with neither rests
 * on the cue alone.
 */
export function findTurns(words: Word[], roster: Member[], floor: Span): Turn[] {
  const tok = tokenize(words);
  const who = whoIsWho(words, roster);
  const from = Math.max(0, floor.from);
  const to = Math.min(words.length, floor.to);
  const turns: Turn[] = [];
  let current: { memberId: string; cueFrom: number; cueTo: number; start: number; acknowledged: boolean; ackText: string | null; speaker: string | null } | null = null;

  const close = (end: number, closedByChair: boolean) => {
    if (current && end > current.start) {
      const turn: Turn = {
        memberId: current.memberId,
        span: spanOf(words, current.start, end),
        cue: spanOf(words, current.cueFrom, current.cueTo),
        cueText: textOf(words, current.cueFrom, current.cueTo),
        acknowledged: current.acknowledged,
        closedByChair,
      };
      if (current.ackText !== null) turn.ackText = current.ackText;
      turns.push(turn);
    }
    current = null;
  };

  // Start at the first sentence that begins inside the floor.
  let s = from;
  while (s < to && s > 0 && !tok.end[s - 1]) s++;
  while (s < to) {
    const e = Math.min(sentenceEnd(tok, s), to);
    const cue = cueAt(tok, who, s, to);
    if (cue) {
      let handoff = cue.kind === "handoff" ? cue : null;
      // "Thank you, Councilmember Ramachandran." after Ramachandran's own remarks closes her turn; it is
      // not a hand-off to her.
      const closing = current !== null && thanksMember(tok, who, s, cue.to, current.memberId);
      if (closing) handoff = null;
      const thanks = handoff ? thanksAt(tok, handoff.to, to) : { thanked: false, byTitle: false };
      if (handoff && handoff.needsThanks && !thanks.byTitle) handoff = null;
      if (current) close(endBefore(tok, s, current.start), closing);
      if (handoff) {
        const ackEnd = thanks.thanked ? Math.min(sentenceEnd(tok, handoff.to), to) : handoff.to;
        current = {
          memberId: handoff.memberId,
          cueFrom: s,
          cueTo: handoff.to,
          start: handoff.to,
          acknowledged: thanks.thanked,
          ackText: thanks.thanked ? textOf(words, handoff.to, ackEnd) : null,
          speaker: null,
        };
        // With speaker labels, the member's label is the one their first words carry.
        const label = handoff.to < to ? words[handoff.to].sp : undefined;
        if (label !== undefined) current.speaker = label;
      }
      s = cue.to;
      continue;
    }
    if (current) {
      const before = s > current.start ? Math.max(tok.sentStart[s - 1], current.start) : s;
      const afterQuestion = s > current.start && s - before >= 4 && /\?/.test(words[s - 1].w);
      if (s > current.start && otherSpeakerAt(tok, who, s, e, current.memberId, afterQuestion)) {
        // Someone else is speaking. If they are thanking this member by name, that confirms whose words came before.
        close(s, thanksMember(tok, who, s, e, current.memberId));
      } else if (current.speaker !== null) {
        // A different speaker label for a whole sentence of three words or more ends the turn there.
        let other = 0;
        for (let i = s; i < e; i++) if (words[i].sp !== undefined && words[i].sp !== current.speaker) other++;
        if (e - s >= 3 && other === e - s) close(s, false);
      }
    }
    s = e;
  }
  if (current) close(endBefore(tok, to, current.start), false);
  return turns;
}
