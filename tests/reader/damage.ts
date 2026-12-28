// The accidents a speech model has with the words the reader depends on, as functions that do the
// same thing to any words.
//
// The reader was changed five times in one night to answer five accidents, each seen in one meeting:
// a file number written in two pieces, an "uh" inside a list, "eyes" for "ayes". Meetings nobody has
// read will have other accidents of the same kinds. This file makes them on purpose, so that what the
// reader does with each kind can be measured on every meeting there is, and measured again after the
// next change (damage.test.ts, eval/damage.ts).
//
// Each kind below was seen in the development transcripts; where, is written on it, and so is any
// kind that goes a step past what was seen. A kind knows the places it can happen and what it writes
// there. Nothing here knows how the reader works, beyond where a roll call's names, answers, counts
// and numbers are.

import { countAt, resultIn } from "../../convex/reader/announcement";
import { answerOf } from "../../convex/reader/answers";
import { isTitle } from "../../convex/reader/names";
import { workOn } from "../../convex/reader/read";
import { isNumeric, sentenceEnd, tokenize } from "../../convex/reader/text";
import type { AgendaLine, Member, Word } from "../../convex/reader/index";

/** A source of numbers from 0 up to 1, the same every time for the same seed. */
export type Rng = () => number;

export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed from any text, so a trial can be named and run again. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const pick = <T>(list: T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/** Where the reader's evidence lies in one transcript, taken from a reading of the words as they are. */
export type Marks = {
  /** The name of each call, without the title before it. `titled`: where the call starts, title included. */
  names: { from: number; to: number; titled: number; memberId: string | null; vote: boolean }[];
  /** One answer word, with the name it follows. */
  answers: { at: number; name: number; vote: boolean }[];
  /** A count as announced: the number at `at`, the word for what is counted after it ("8 ayes"). */
  counts: { at: number; announcement: number }[];
  /** What the clerk or chair says after a roll call. */
  announcements: { from: number; to: number }[];
  /** The words that introduce a roll call. */
  leads: { from: number; to: number }[];
  /**
   * A number that names an item where the reader looks for what a roll call is on: a file number
   * ("26-1403", "Bill 1088") or an agenda number ("item 6.14"). `list`: inside a list read into a motion.
   */
  numbers: { at: number; to: number; kind: "file" | "item"; list: boolean }[];
  /** An item's title as it was said, where the reader took the item from its title. */
  titles: { from: number; to: number }[];
  /** The last names on the roster, for a name written as another member's. */
  lastNames: { memberId: string; lastName: string }[];
};

/** A list read into a motion begins after these words: "...for the following items: Series 26, 1403, ...". */
function listStart(plain: string[], from: number, to: number): number {
  let start = -1;
  for (let i = Math.max(0, from); i + 1 < to; i++) if (plain[i] === "following" && (plain[i + 1] === "items" || plain[i + 1] === "item")) start = i + 2;
  return start;
}

export function marksOf(words: Word[], roster: Member[], agenda: AgendaLine[]): Marks {
  const work = workOn(words, roster, agenda);
  const tok = tokenize(words);
  const marks: Marks = { names: [], answers: [], counts: [], announcements: [], leads: [], numbers: [], titles: [], lastNames: roster.map((member) => ({ memberId: member.id, lastName: member.lastName })) };
  const rollCalls = work.reading.rollCalls;
  rollCalls.forEach((rollCall, r) => {
    const vote = rollCall.kind === "vote";
    for (const call of rollCall.calls) {
      if (call.name.to <= call.name.from) continue;
      let titled = call.name.from;
      while (titled > 0 && !tok.end[titled - 1] && isTitle(tok.plain[titled - 1])) titled--;
      const name = marks.names.length;
      marks.names.push({ from: call.name.from, to: call.name.to, titled, memberId: call.memberId, vote });
      if (call.answerSpan && call.answer !== null && call.settledBy === "heard" && call.answerSpan.to - call.answerSpan.from === 1) {
        marks.answers.push({ at: call.answerSpan.from, name, vote });
      }
    }
    const lead = { from: rollCall.lead.from, to: rollCall.lead.to };
    if (lead.to > lead.from) marks.leads.push(lead);
    if (rollCall.announcement) {
      const { from, to } = rollCall.announcement.span;
      const announcement = marks.announcements.length;
      marks.announcements.push({ from, to });
      for (let i = from; i < to; i++) if (countAt(tok, i, to)) marks.counts.push({ at: i, announcement });
    }
    if (!vote) return;
    // Where an item is named for this roll call: since the roll call before it, up to the end of what is announced.
    const since = r > 0 ? Math.max(rollCalls[r - 1].span.to, rollCalls[r - 1].announcement?.span.to ?? 0) : 0;
    const until = rollCall.announcement ? rollCall.announcement.span.to : rollCall.span.to;
    const list = listStart(tok.plain, Math.max(since, lead.from - 260), lead.to);
    for (const ref of work.traces.refs) {
      if (ref.at < since || ref.at >= until || ref.lineIds.length === 0) continue;
      if (ref.at >= rollCall.span.from && ref.at < rollCall.span.to) continue;
      const inLead = ref.at >= lead.from && ref.at < lead.to;
      if (ref.kind === "agenda") {
        if (ref.cued || inLead) marks.numbers.push({ at: ref.at, to: ref.to, kind: "item", list: false });
      } else if (ref.whole || ref.cued) {
        marks.numbers.push({ at: ref.at, to: ref.to, kind: "file", list: list >= 0 && ref.at >= list && ref.at < lead.to });
      }
    }
  });
  // A title the reader went by: the longest run of the title's own words where the item was taken from.
  for (const decision of work.reading.decisions) {
    for (const item of decision.items) {
      if (item.how !== "title" && item.how !== "read-aloud") continue;
      const line = agenda.find((candidate) => candidate.id === item.lineId);
      if (!line) continue;
      const inTitle = new Set(tokenize(line.title.split(/\s+/).map((w) => ({ w, s: 0, e: 0 }))).plain);
      let best = { from: 0, to: 0 };
      let from = -1;
      for (let i = item.evidence.from; i <= item.evidence.to && i <= words.length; i++) {
        const of = i < item.evidence.to && i < words.length && inTitle.has(tok.plain[i]);
        if (of && from < 0) from = i;
        if (!of && from >= 0) {
          if (i - from > best.to - best.from) best = { from, to: i };
          from = -1;
        }
      }
      if (best.to - best.from >= 3 && !marks.titles.some((title) => title.from === best.from)) marks.titles.push(best);
    }
  }
  return marks;
}

/** One change to the words: `count` words at `at` give way to `inserted`. `what` says it in words. */
export type Edit = { at: number; count: number; inserted: string[]; what: string };

/** A place where a kind of accident can happen: called with the draw, it gives the change it makes there. */
export type Place = (rng: Rng) => Edit[];

/** One kind of accident. */
export type Kind = {
  name: string;
  /** Where in the development transcripts it happened, or what was seen that it goes one step past. */
  seen: string;
  /** Every place in these words where it can happen. */
  places: (words: Word[], marks: Marks) => Place[];
};

/** What the accidents did, in words, and the words after them. */
export type Damaged = { words: Word[]; what: string[] };

/** Put `inserted` where `count` words stood at `at`, with their times shared out over the same stretch. */
export function splice(words: Word[], at: number, count: number, inserted: string[]): Word[] {
  const before = at > 0 ? words[at - 1].e : 0;
  const startMs = count > 0 ? words[at].s : before;
  const endMs = count > 0 ? words[at + count - 1].e : at < words.length ? Math.max(before, words[at].s) : before;
  const step = inserted.length > 0 ? (endMs - startMs) / inserted.length : 0;
  const made: Word[] = inserted.map((w, i) => ({ w, s: Math.round(startMs + i * step), e: Math.round(startMs + (i + 1) * step) }));
  return [...words.slice(0, at), ...made, ...words.slice(at + count)];
}

/** Make every change, last place first so the places stay true. A change that touches one already made is left out. */
export function apply(words: Word[], edits: Edit[]): Damaged {
  const ordered = [...edits].sort((a, b) => b.at - a.at || b.count - a.count);
  const what: string[] = [];
  let made = words;
  let floor = Infinity;
  for (const edit of ordered) {
    if (edit.at + Math.max(edit.count, 1) > floor) continue;
    made = splice(made, edit.at, edit.count, edit.inserted);
    floor = edit.at;
    what.unshift(edit.what);
  }
  return { words: made, what };
}

/** One accident of this kind, at a place drawn by `rng`. null when the words have no place for it. */
export function damageOnce(kind: Kind, words: Word[], marks: Marks, rng: Rng): Damaged | null {
  const places = kind.places(words, marks);
  if (places.length === 0) return null;
  return apply(words, pick(places, rng)(rng));
}

/** This kind of accident at each of its places with probability `rate`. null when the draw damaged nothing. */
export function damageAtRate(kind: Kind, words: Word[], marks: Marks, rng: Rng, rate: number): Damaged | null {
  const edits: Edit[] = [];
  for (const place of kind.places(words, marks)) if (rng() < rate) edits.push(...place(rng));
  return edits.length > 0 ? apply(words, edits) : null;
}

const trail = (raw: string) => /[.,;:?!)]*$/.exec(raw)?.[0] ?? "";
const core = (raw: string) => raw.replace(/^[#(]/, "").replace(/[.,;:?!)]*$/, "");
const digitsOf = (raw: string) => raw.replace(/\D/g, "");
const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const at = (words: Word[], i: number) => clock(words[Math.max(0, Math.min(i, words.length - 1))].s);
const said = (words: Word[], from: number, to: number) =>
  words
    .slice(Math.max(0, from), Math.min(words.length, to))
    .map((word) => word.w)
    .join(" ");
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const lower = (word: string) => word.charAt(0).toLowerCase() + word.slice(1);

/** The four-digit numbers of a list, one word each: "1403," in "Series 26, 1403, 1404". */
const listNumbers = (words: Word[], marks: Marks) => marks.numbers.filter((number) => number.kind === "file" && number.list && number.to - number.at === 1 && /^\d{4}$/.test(core(words[number.at].w)));
/** A file number written as one word, in a list or not: "1414,", "261348.", "26-1348". */
const fileWords = (words: Word[], marks: Marks) => marks.numbers.filter((number) => number.kind === "file" && number.to - number.at === 1 && digitsOf(words[number.at].w).length >= 4);
/** An agenda number written as one word: "6.14", "S14". */
const itemWords = (words: Word[], marks: Marks) => marks.numbers.filter((number) => number.kind === "item" && number.to - number.at === 1 && /\d/.test(words[number.at].w));

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];

/** A name as a speech model might write it another time: one sound changed, the way the transcripts change them. */
export function respell(name: string, rng: Rng): string {
  const vowels = "aeiou";
  const alike: Record<string, string> = { c: "k", k: "c", s: "z", z: "s", f: "v", v: "f", d: "t", t: "d", b: "p", p: "b", g: "j", j: "g", m: "n", n: "m", i: "y", y: "i" };
  const letters = name.split("");
  const inside = letters.map((_, i) => i).filter((i) => i > 0);
  const ways: (() => string | null)[] = [
    // "Alvidrez" as "Alvedrez", "Salinetro" as "Salanetro": a vowel for another.
    () => {
      const places = inside.filter((i) => vowels.includes(letters[i].toLowerCase()));
      if (places.length === 0) return null;
      const i = pick(places, rng);
      const other = pick(
        vowels.split("").filter((v) => v !== letters[i].toLowerCase()),
        rng,
      );
      return [...letters.slice(0, i), other, ...letters.slice(i + 1)].join("");
    },
    // "Kashmann" as "Cashman", "Strassburger" as "Strasburger": a letter for one that sounds like it.
    () => {
      const places = letters.map((_, i) => i).filter((i) => alike[letters[i].toLowerCase()] !== undefined);
      if (places.length === 0) return null;
      const i = pick(places, rng);
      const other = alike[letters[i].toLowerCase()];
      return [...letters.slice(0, i), i === 0 ? other.toUpperCase() : other, ...letters.slice(i + 1)].join("");
    },
    // "Hinds" as "Hines", "Charland" as "Charlan": a letter lost inside the name.
    () => {
      if (letters.length <= 4) return null;
      const i = pick(inside, rng);
      return [...letters.slice(0, i), ...letters.slice(i + 1)].join("");
    },
    // "Cashman" as "Ashman": the first sound lost.
    () => (letters.length > 4 && !vowels.includes(letters[0].toLowerCase()) ? capital(name.slice(1)) : null),
    // "Charland" as "Garland", "Wang" as "Long": the first sound heard as another.
    () =>
      capital(
        pick(
          "BDGKLMPST".split("").filter((c) => c !== letters[0].toUpperCase()),
          rng,
        ) + name.slice(/^(Ch|Sh|Th|St|Gr|Fl|Tr|Br|Cl|Kr)/i.test(name) ? 2 : 1).toLowerCase(),
      ),
    // "Gilmore" as "Gilmour", "Lavelle" as "LaVelle": a letter added inside the name.
    () => {
      const i = pick(inside, rng);
      return [...letters.slice(0, i), vowels.includes(letters[i].toLowerCase()) ? pick(vowels.split(""), rng) : letters[i], ...letters.slice(i)].join("");
    },
  ];
  for (let tries = 0; tries < 12; tries++) {
    const made = pick(ways, rng)();
    if (made !== null && made !== name && made.length >= 3) return made;
  }
  return `${name}e`;
}

/** Words the transcripts wrote where a member's name was called. */
const OTHER_WORDS = ["Juarez", "Flores", "Albis", "Hudson", "Chairman", "Five", "5", "Dial", "Grace", "Buckler", "Lobel", "Giles"];

export const KINDS: Kind[] = [
  // ── Numbers and lists ────────────────────────────────────────────────────────────────────────
  {
    name: "number in pieces",
    seen: "denver-12987 2:31: “1413, 13, 14, 14, 14, 15, 14, 16” for 1413, 1414, 1415, 1416",
    places: (words, marks) =>
      fileWords(words, marks)
        .filter((number) => /^\d{4}$/.test(core(words[number.at].w)))
        .map((number) => () => {
          const raw = words[number.at].w;
          const digits = core(raw);
          const inserted = [`${digits.slice(0, 2)},`, `${digits.slice(2)}${trail(raw)}`];
          return [{ at: number.at, count: 1, inserted, what: `${at(words, number.at)}: ${raw} written as ${inserted.join(" ")}` }];
        }),
  },
  {
    name: "stray piece after a number",
    seen: "denver-12987 2:31: “1380, 13, and 1370”",
    places: (words, marks) =>
      listNumbers(words, marks).map((number) => () => {
        const piece = `${core(words[number.at].w).slice(0, 2)},`;
        return [{ at: number.at + 1, count: 0, inserted: [piece], what: `${at(words, number.at)}: “${piece}” left after ${words[number.at].w}` }];
      }),
  },
  {
    name: "filler in a list",
    seen: "denver-13041 2:17: “1606, 1575, uh, 1583”",
    places: (words, marks) =>
      listNumbers(words, marks).map((number) => (rng) => {
        const filler = pick(["uh,", "um,", "uh", "and,", "sorry,"], rng);
        return [{ at: number.at + 1, count: 0, inserted: [filler], what: `${at(words, number.at)}: “${filler}” after ${words[number.at].w}` }];
      }),
  },
  {
    name: "number written twice",
    seen: "denver-13100 3:22: “1735, 1775 and 1775.”",
    places: (words, marks) =>
      listNumbers(words, marks).map((number) => () => {
        const raw = words[number.at].w;
        return [{ at: number.at, count: 1, inserted: [`${core(raw)},`, raw], what: `${at(words, number.at)}: ${raw} written twice` }];
      }),
  },
  {
    name: "two numbers joined",
    seen: "not seen between two numbers; “2616-18” and “26-16-17” join the parts of one number the same way",
    places: (words, marks) => {
      const numbers = listNumbers(words, marks);
      return numbers
        .filter((number) => numbers.some((next) => next.at === number.at + 1))
        .map((number) => () => {
          const joined = `${core(words[number.at].w)}${core(words[number.at + 1].w)}${trail(words[number.at + 1].w)}`;
          return [{ at: number.at, count: 2, inserted: [joined], what: `${at(words, number.at)}: ${words[number.at].w} ${words[number.at + 1].w} written as ${joined}` }];
        });
    },
  },
  {
    name: "number broken off and said again",
    seen: "denver-13049 0:44: “26-1621, 26-6— 26-1584, 26-1619”",
    places: (words, marks) =>
      listNumbers(words, marks).map((number) => () => {
        const digits = core(words[number.at].w);
        const piece = `${digits.slice(0, 2)}—`;
        return [{ at: number.at, count: 0, inserted: [piece], what: `${at(words, number.at)}: “${piece}” before ${words[number.at].w}` }];
      }),
  },
  {
    name: "list started over",
    seen: "denver-13060 1:37: “for the following items: 26-1685, a series of 26-1685, 1686”",
    places: (words, marks) =>
      listNumbers(words, marks).map((number) => (rng) => {
        const raw = words[number.at].w;
        const again = pick([["a", "series", "of"], ["sorry,"], ["excuse", "me,"], ["I'll", "start", "that", "again,"]], rng);
        return [{ at: number.at + 1, count: 0, inserted: [...again, raw], what: `${at(words, number.at)}: “${again.join(" ")} ${raw}” after ${raw}` }];
      }),
  },
  {
    name: "aside inside a list",
    seen: "denver-13094 1:40: “1798, 1741. See back of page. 1728, 1727”",
    places: (words, marks) =>
      listNumbers(words, marks)
        .filter((number) => words[number.at + 1] !== undefined && /^\d/.test(words[number.at + 1].w))
        .map((number) => (rng) => {
          const raw = words[number.at].w;
          const aside = pick([["See", "back", "of", "page."], ["Next", "page."], ["Bear", "with", "me."], ["Almost", "there."]], rng);
          return [{ at: number.at, count: 1, inserted: [`${core(raw)}.`, ...aside], what: `${at(words, number.at)}: “${aside.join(" ")}” after ${raw}` }];
        }),
  },
  {
    name: "word between two numbers of a list",
    seen: "denver-13094 1:40: “1729, and hallelujah 1730.”",
    places: (words, marks) =>
      listNumbers(words, marks).map((number) => (rng) => {
        const word = pick(["hallelujah", "finally", "lastly", "also", "then"], rng);
        return [{ at: number.at, count: 0, inserted: [word], what: `${at(words, number.at)}: “${word}” before ${words[number.at].w}` }];
      }),
  },
  {
    name: "number loses a digit",
    seen: "one step past denver-13112 0:50, where “Council Bill 2017-62” for 26-1762 has a digit heard wrong",
    places: (words, marks) =>
      [...fileWords(words, marks), ...itemWords(words, marks)].map((number) => (rng) => {
        const raw = words[number.at].w;
        const body = core(raw);
        const digits = body
          .split("")
          .map((c, i) => (/\d/.test(c) ? i : -1))
          .filter((i) => i >= 0);
        const i = pick(digits, rng);
        const made = `${body.slice(0, i)}${body.slice(i + 1)}${trail(raw)}`;
        return [{ at: number.at, count: 1, inserted: [made], what: `${at(words, number.at)}: ${raw} written as ${made}` }];
      }),
  },
  {
    name: "number with a digit heard wrong",
    seen: "denver-13112 0:50: “Council Bill 2017-62 has failed” for 26-1762",
    places: (words, marks) =>
      [...fileWords(words, marks), ...itemWords(words, marks)].map((number) => (rng) => {
        const raw = words[number.at].w;
        const body = core(raw);
        const digits = body
          .split("")
          .map((c, i) => (/\d/.test(c) ? i : -1))
          .filter((i) => i >= 0);
        const i = pick(digits, rng);
        const other = pick(
          "0123456789".split("").filter((d) => d !== body[i]),
          rng,
        );
        const made = `${body.slice(0, i)}${other}${body.slice(i + 1)}${trail(raw)}`;
        return [{ at: number.at, count: 1, inserted: [made], what: `${at(words, number.at)}: ${raw} written as ${made}` }];
      }),
  },
  {
    name: "file number written another way",
    seen: "denver: “261348”, “26-1348”, “2616-18”, “26-16-17” and “26, 1941” are all the one kind of number",
    places: (words, marks) =>
      fileWords(words, marks)
        .filter((number) => /^\d{6}$/.test(digitsOf(words[number.at].w)))
        .map((number) => (rng) => {
          const raw = words[number.at].w;
          const d = digitsOf(raw);
          const forms = [[`${d.slice(0, 2)}-${d.slice(2)}`], [d], [`${d.slice(0, 4)}-${d.slice(4)}`], [`${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`], [`${d.slice(0, 2)},`, d.slice(2)]].filter((form) => form.join(" ") !== core(raw));
          const form = [...pick(forms, rng)];
          form[form.length - 1] += trail(raw);
          return [{ at: number.at, count: 1, inserted: form, what: `${at(words, number.at)}: ${raw} written as ${form.join(" ")}` }];
        }),
  },
  {
    name: "item number in two parts",
    seen: "oakland-9622 1:06: “items 6.6. 14” where 6.6 and 6.14 were said",
    places: (words, marks) =>
      itemWords(words, marks)
        .filter((number) => /^\d+\.\d+$/.test(core(words[number.at].w)))
        .map((number) => () => {
          const raw = words[number.at].w;
          const [section, item] = core(raw).split(".");
          const inserted = [`${section}.`, `${item}${trail(raw)}`];
          return [{ at: number.at, count: 1, inserted, what: `${at(words, number.at)}: ${raw} written as ${inserted.join(" ")}` }];
        }),
  },
  {
    name: "title cut short",
    seen: "denver-13025 3:47: “...to the mayor's proposed. 2027 budget has passed.”, a title broken off in the middle",
    places: (words, marks) =>
      marks.titles.map((title) => (rng) => {
        const lost = 1 + Math.floor(rng() * Math.max(1, Math.floor((title.to - title.from) / 2)));
        return [{ at: title.to - lost, count: lost, inserted: [], what: `${at(words, title.from)}: “${said(words, title.from, title.to)}” without its last ${lost === 1 ? "word" : `${lost} words`}` }];
      }),
  },
  // ── Names ────────────────────────────────────────────────────────────────────────────────────
  {
    name: "name written another way",
    seen: "every meeting: Cashman, Poshman and Ashman for Kashmann; Alvedrez, Alvarez and Avitrez for Alvidrez; Garland for Charland",
    places: (words, marks) =>
      marks.names
        .filter((name) => name.memberId !== null)
        .map((name) => (rng) => {
          const last = name.to - 1;
          const raw = words[last].w;
          const made = `${respell(core(raw), rng)}${trail(raw)}`;
          return [{ at: last, count: 1, inserted: [made], what: `${at(words, last)}: ${raw} written as ${made}` }];
        }),
  },
  {
    name: "name written as another word",
    seen: "denver-13100 3:45: “Juarez” for Torres; oakland: “5” and “Five” for Fife; pittsburgh: “Chairman” for Charland, “Buckler” for Coghill",
    places: (words, marks) =>
      marks.names
        .filter((name) => name.memberId !== null)
        .map((name) => (rng) => {
          const made = `${pick(OTHER_WORDS, rng)}${trail(words[name.to - 1].w)}`;
          return [{ at: name.from, count: name.to - name.from, inserted: [made], what: `${at(words, name.from)}: ${said(words, name.from, name.to)} written as ${made}` }];
        }),
  },
  {
    name: "name written as another member's",
    seen: "not seen; one step past “Flores” for Torres and “Hudson” for Watson, which are nobody's names",
    places: (words, marks) =>
      marks.names
        .filter((name) => name.memberId !== null && marks.lastNames.length > 1)
        .map((name) => (rng) => {
          const other = pick(
            marks.lastNames.filter((member) => member.memberId !== name.memberId),
            rng,
          );
          const made = other.lastName.split(/\s+/);
          made[made.length - 1] += trail(words[name.to - 1].w);
          return [{ at: name.from, count: name.to - name.from, inserted: made, what: `${at(words, name.from)}: ${said(words, name.from, name.to)} written as ${made.join(" ")}` }];
        }),
  },
  {
    name: "name not written",
    seen: "pittsburgh-12138 2:49: six answers and no name; oakland-9636 0:07",
    places: (words, marks) => marks.names.map((name) => () => [{ at: name.titled, count: name.to - name.titled, inserted: [], what: `${at(words, name.from)}: the name ${said(words, name.titled, name.to)} not written` }]),
  },
  {
    name: "name and answer not written",
    seen: "pittsburgh-12138 2:47 and 2:51: a member's call is in none of three roll calls",
    places: (words, marks) =>
      marks.answers
        .filter((answer) => answer.at === marks.names[answer.name].to)
        .map((answer) => () => {
          const name = marks.names[answer.name];
          return [{ at: name.titled, count: answer.at + 1 - name.titled, inserted: [], what: `${at(words, name.from)}: ${said(words, name.titled, answer.at + 1)} not written` }];
        }),
  },
  // ── Answers ──────────────────────────────────────────────────────────────────────────────────
  {
    name: "answer written as a sound-alike",
    seen: "denver-13100: “Flynn? May.”, “Flynn. Right.”; denver-13112: “Lewis? Zip.”; “I.” and “Eye.” for aye",
    places: (words, marks) =>
      marks.answers
        .filter((answer) => answerOf(words[answer.at].w) === "aye" || answerOf(words[answer.at].w) === "no")
        .map((answer) => (rng) => {
          const raw = words[answer.at].w;
          const made = `${pick(answerOf(raw) === "aye" ? ["I", "Eye", "Hi", "Hey", "Right", "Ay", "High"] : ["May", "Neigh", "Nah", "Ney", "Now", "Know"], rng)}${trail(raw) || "."}`;
          return [{ at: answer.at, count: 1, inserted: [made], what: `${at(words, answer.at)}: ${said(words, marks.names[answer.name].from, answer.at)} ${raw} written as ${made}` }];
        }),
  },
  {
    name: "answer heard as the other one",
    seen: "denver-13100 3:10 and 3:19: “Torres? Aye.” where the clerk counted seven nays and recorded Torres among them",
    places: (words, marks) =>
      marks.answers
        .filter((answer) => answerOf(words[answer.at].w) === "aye" || answerOf(words[answer.at].w) === "no")
        .map((answer) => () => {
          const raw = words[answer.at].w;
          const made = `${answerOf(raw) === "aye" ? "Nay" : "Aye"}${trail(raw) || "."}`;
          return [{ at: answer.at, count: 1, inserted: [made], what: `${at(words, answer.at)}: ${said(words, marks.names[answer.name].from, answer.at)} ${raw} written as ${made}` }];
        }),
  },
  {
    name: "answer not written",
    seen: "denver, every meeting: “Cashman? Lewis? Aye.”; pittsburgh-12138 2:51",
    places: (words, marks) => marks.answers.map((answer) => () => [{ at: answer.at, count: 1, inserted: [], what: `${at(words, answer.at)}: the answer after ${said(words, marks.names[answer.name].from, answer.at)} not written` }]),
  },
  {
    name: "answer written twice",
    seen: "denver-13009 1:09: “11 ayes. ayes.”; denver-13014 1:04: “Alvarez? Flynn? Nay. Nay.”",
    places: (words, marks) => marks.answers.map((answer) => () => [{ at: answer.at, count: 1, inserted: [words[answer.at].w, words[answer.at].w], what: `${at(words, answer.at)}: ${said(words, marks.names[answer.name].from, answer.at + 1)} written with the answer twice` }]),
  },
  {
    name: "name and answer in one sentence",
    seen: "denver-13009 0:05: “Council members Sawyer, aye. Alvedrez, aye.”; denver-13014 1:04: “Alvarez, Flynn, nay.”",
    places: (words, marks) =>
      marks.answers
        .filter((answer) => answer.at === marks.names[answer.name].to && /[?.]$/.test(words[answer.at - 1].w))
        .map((answer) => () => {
          const raw = words[answer.at - 1].w;
          const inserted = [`${core(raw)},`, lower(words[answer.at].w)];
          return [{ at: answer.at - 1, count: 2, inserted, what: `${at(words, answer.at)}: ${raw} ${words[answer.at].w} written as ${inserted.join(" ")}` }];
        }),
  },
  {
    name: "word between a name and its answer",
    seen: "denver-13025 3:12: “Alvarez? Nay. I'm sorry, could you repeat that? Nay.”; oakland-9636 1:34",
    places: (words, marks) =>
      marks.answers
        .filter((answer) => answer.at === marks.names[answer.name].to)
        .map((answer) => (rng) => {
          const stray = pick([["Okay."], ["Thank", "you."], ["Sorry."], ["Go", "ahead."], ["Uh,"]], rng);
          return [{ at: answer.at, count: 0, inserted: stray, what: `${at(words, answer.at)}: “${stray.join(" ")}” between ${said(words, marks.names[answer.name].from, answer.at)} and ${words[answer.at].w}` }];
        }),
  },
  // ── Counts and results ───────────────────────────────────────────────────────────────────────
  {
    name: "count written as a sound-alike",
    seen: "denver-13025 3:46: “Seven eyes. Seven eyes.”",
    places: (words, marks) =>
      marks.counts
        .filter((count) => count.at + 1 < words.length && /^(ayes|nays|noes|nos)$/i.test(core(words[count.at + 1].w)))
        .map((count) => (rng) => {
          const raw = words[count.at + 1].w;
          const made = `${/^ayes/i.test(core(raw)) ? pick(["eyes", "I's", "ice", "ays"], rng) : pick(["neighs", "nase", "knees", "nose"], rng)}${trail(raw)}`;
          return [{ at: count.at + 1, count: 1, inserted: [made], what: `${at(words, count.at)}: ${words[count.at].w} ${raw} written as ${words[count.at].w} ${made}` }];
        }),
  },
  {
    name: "count heard as another number",
    seen: "denver-13112 0:50: “12 nays. 13 nays.”; oakland-9636: “Five members present. Oh, six members present.”",
    places: (words, marks) =>
      marks.counts
        .filter((count) => /^\d+$/.test(core(words[count.at].w)) || NUMBER_WORDS.includes(core(words[count.at].w).toLowerCase()))
        .map((count) => (rng) => {
          const raw = words[count.at].w;
          const digits = /^\d+$/.test(core(raw));
          const value = digits ? Number(core(raw)) : NUMBER_WORDS.indexOf(core(raw).toLowerCase());
          const other = Math.min(20, Math.max(0, value + (rng() < 0.5 || value === 0 ? 1 : -1)));
          const made = `${digits ? String(other) : /^[A-Z]/.test(raw) ? capital(NUMBER_WORDS[other]) : NUMBER_WORDS[other]}${trail(raw)}`;
          return [{ at: count.at, count: 1, inserted: [made], what: `${at(words, count.at)}: ${said(words, count.at, count.at + 2)} written as ${made} ${words[Math.min(count.at + 1, words.length - 1)].w}` }];
        }),
  },
  {
    name: "count not written",
    seen: "denver-13025 5:23 and oakland: a result with no count; denver-13009 1:09: “11 ayes. ayes.”",
    places: (words, marks) =>
      marks.announcements
        .map((_, index) => marks.counts.filter((count) => count.announcement === index))
        .filter((counts) => counts.length > 0)
        // Every saying of the count in the announcement: the clerk says it and the chair says it again.
        .map((counts) => () => counts.map((count) => ({ at: count.at, count: Math.min(2, words.length - count.at), inserted: [], what: `${at(words, count.at)}: the count “${said(words, count.at, count.at + 2)}” not written` }))),
  },
  {
    name: "count written in words",
    seen: "denver-13041 2:29: “Eleven ayes. Eleven ayes.”",
    places: (words, marks) =>
      marks.counts
        .filter((count) => /^\d+$/.test(core(words[count.at].w)) && Number(core(words[count.at].w)) <= 20)
        .map((count) => () => {
          const raw = words[count.at].w;
          const made = `${capital(NUMBER_WORDS[Number(core(raw))])}${trail(raw)}`;
          return [{ at: count.at, count: 1, inserted: [made], what: `${at(words, count.at)}: ${raw} written as ${made}` }];
        }),
  },
  {
    name: "result not written",
    seen: "denver-13025 5:24: the words stop before “has passed”; oakland: counts with no result",
    places: (words, marks) => {
      const tok = tokenize(words);
      return marks.announcements
        .map((span) => resultIn(tok, span.from, span.to))
        .filter((result): result is NonNullable<typeof result> => result !== null)
        .map((result) => () => {
          const from = tok.sentStart[result.at];
          const to = sentenceEnd(tok, result.at);
          return [{ at: from, count: to - from, inserted: [], what: `${at(words, from)}: “${said(words, from, to)}” not written` }];
        });
    },
  },
  // ── Sentences ────────────────────────────────────────────────────────────────────────────────
  {
    name: "sentence ended early",
    seen: "denver-13025 3:47: “...to the mayor's proposed. 2027 budget has passed.”; denver-13009 1:08: “...for the following items. Series 26,”",
    places: (words, marks) => {
      const places: Place[] = [];
      for (const span of [...marks.leads, ...marks.announcements]) {
        for (let i = span.from; i + 1 < span.to; i++) {
          if (/[.?!]$/.test(words[i].w) || isNumeric(words[i].w)) continue;
          places.push(() => [{ at: i, count: 2, inserted: [`${words[i].w.replace(/[,;:]+$/, "")}.`, capital(words[i + 1].w)], what: `${at(words, i)}: a sentence ended after “${said(words, i - 2, i + 1)}”` }]);
        }
      }
      return places;
    },
  },
  {
    name: "sentence run on",
    seen: "denver-13025 2:58: the sentences of a lead split and joined at other places than the chair's",
    places: (words, marks) => {
      const places: Place[] = [];
      for (const span of [...marks.leads, ...marks.announcements]) {
        for (let i = span.from; i + 1 < span.to; i++) {
          if (!/[.]$/.test(words[i].w) || isNumeric(words[i].w)) continue;
          places.push(() => [{ at: i, count: 1, inserted: [`${words[i].w.replace(/[.]+$/, "")},`], what: `${at(words, i)}: no sentence end after “${said(words, i - 2, i + 1)}”` }]);
        }
      }
      return places;
    },
  },
];

/** A kind by its name. */
export function kind(name: string): Kind {
  const found = KINDS.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`No kind of damage is called “${name}”.`);
  return found;
}
