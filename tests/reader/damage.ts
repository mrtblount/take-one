// The accidents a speech model has with the words the reader depends on, as functions that do the
// same thing to any words.
//
// The reader was changed five times in one night to answer five accidents, each seen in one meeting:
// a file number written in two pieces, an "uh" inside a list, "eyes" for "ayes". Meetings nobody has
// read will have other accidents of the same kinds. This file makes them on purpose, so that what the
// reader does with each kind can be measured on every meeting there is, and measured again after the
// next change (damage.test.ts, eval/damage.ts).
//
// Each kind below was seen in the development transcripts; where, is written on it. A kind does one
// thing to one place: it picks one of the places it applies to and damages it. Nothing here knows how
// the reader works, beyond where a roll call's names, answers, counts and numbers are.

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
  /** A file number that names an item where the reader looks for one. `list`: inside a list read into a motion. */
  fileNumbers: { at: number; to: number; list: boolean }[];
  /** An agenda number in a motion: "item 6.33". */
  itemNumbers: { at: number }[];
};

/** A list read into a motion begins at these words: "...for the following items: Series 26, 1403, ...". */
function listStart(plain: string[], from: number, to: number): number {
  let start = -1;
  for (let i = from; i + 1 < to; i++) if (plain[i] === "following" && (plain[i + 1] === "items" || plain[i + 1] === "item")) start = i + 2;
  return start;
}

export function marksOf(words: Word[], roster: Member[], agenda: AgendaLine[]): Marks {
  const work = workOn(words, roster, agenda);
  const tok = tokenize(words);
  const marks: Marks = { names: [], answers: [], counts: [], announcements: [], leads: [], fileNumbers: [], itemNumbers: [] };
  const rollCalls = work.reading.rollCalls;
  rollCalls.forEach((rollCall, r) => {
    const vote = rollCall.kind === "vote";
    for (const call of rollCall.calls) {
      if (call.name.to <= call.name.from) continue;
      let titled = call.name.from;
      while (titled > 0 && !tok.end[titled - 1] && (isTitle(tok.plain[titled - 1]) || tok.plain[titled - 1] === "and")) titled--;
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
      const inCalls = ref.at >= rollCall.span.from && ref.at < rollCall.span.to;
      if (inCalls) continue;
      if (ref.kind === "agenda") {
        if (ref.at >= lead.from && ref.at < lead.to) marks.itemNumbers.push({ at: ref.at });
      } else if (ref.whole || ref.cued) {
        marks.fileNumbers.push({ at: ref.at, to: ref.to, list: list >= 0 && ref.at >= list && ref.at < lead.to });
      }
    }
  });
  return marks;
}

/** What one accident did, in words, and the words after it. */
export type Damaged = { words: Word[]; what: string };

/** One kind of accident. `seen`: where in the development transcripts it happened. */
export type Kind = {
  name: string;
  seen: string;
  /** Damage one place, or return null when the transcript has no place of this kind. */
  damage: (words: Word[], marks: Marks, rng: Rng) => Damaged | null;
};

/** Put `inserted` where `count` words stood at `at`, with their times shared out over the same stretch. */
export function splice(words: Word[], at: number, count: number, inserted: string[]): Word[] {
  const before = at > 0 ? words[at - 1].e : 0;
  const startMs = count > 0 ? words[at].s : before;
  const endMs = count > 0 ? words[at + count - 1].e : at < words.length ? Math.max(before, words[at].s) : before;
  const step = inserted.length > 0 ? (endMs - startMs) / inserted.length : 0;
  const made: Word[] = inserted.map((w, i) => ({ w, s: Math.round(startMs + i * step), e: Math.round(startMs + (i + 1) * step) }));
  return [...words.slice(0, at), ...made, ...words.slice(at + count)];
}

const trail = (raw: string) => /[.,;:?!)]*$/.exec(raw)?.[0] ?? "";
const core = (raw: string) => raw.replace(/^[#(]/, "").replace(/[.,;:?!)]*$/, "");
const digitsOf = (raw: string) => raw.replace(/\D/g, "");
const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const at = (words: Word[], i: number) => clock(words[Math.min(i, words.length - 1)].s);
const said = (words: Word[], from: number, to: number) =>
  words
    .slice(Math.max(0, from), Math.min(words.length, to))
    .map((word) => word.w)
    .join(" ");

/** The numbers of a list, one word each. */
const listNumbers = (words: Word[], marks: Marks) => marks.fileNumbers.filter((number) => number.list && number.to - number.at === 1 && /^\d{4}$/.test(core(words[number.at].w)));
/** A file number written as one word, in a list or not: "1414,", "261348.", "26-1348". */
const oneWordNumbers = (words: Word[], marks: Marks) => marks.fileNumbers.filter((number) => number.to - number.at === 1 && digitsOf(words[number.at].w).length >= 4);

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** A name as a speech model might write it another time: one sound changed, as the transcripts change them. */
export function respell(name: string, rng: Rng): string {
  const vowels = "aeiou";
  const alike: Record<string, string> = { c: "k", k: "c", s: "z", z: "s", f: "v", v: "f", d: "t", t: "d", b: "p", p: "b", g: "j", j: "g", m: "n", n: "m", i: "y", y: "i" };
  const letters = name.split("");
  const inside = letters.map((_, i) => i).filter((i) => i > 0);
  const ways: (() => string | null)[] = [
    // "Alvidrez" as "Alvedrez": a vowel for another.
    () => {
      const places = inside.filter((i) => vowels.includes(letters[i].toLowerCase()));
      if (places.length === 0) return null;
      const i = pick(places, rng);
      const other = pick(vowels.split("").filter((v) => v !== letters[i].toLowerCase()), rng);
      return [...letters.slice(0, i), other, ...letters.slice(i + 1)].join("");
    },
    // "Kashmann" as "Cashman": a letter for one that sounds like it.
    () => {
      const places = letters.map((_, i) => i).filter((i) => alike[letters[i].toLowerCase()] !== undefined);
      if (places.length === 0) return null;
      const i = pick(places, rng);
      const other = alike[letters[i].toLowerCase()];
      return [...letters.slice(0, i), i === 0 ? other.toUpperCase() : other, ...letters.slice(i + 1)].join("");
    },
    // "Hinds" as "Hines", "Kashmann" as "Kashman": a letter lost inside the name.
    () => (letters.length > 4 ? (() => {
      const i = pick(inside, rng);
      return [...letters.slice(0, i), ...letters.slice(i + 1)].join("");
    })() : null),
    // "Cashman" as "Ashman": the first sound lost.
    () => (letters.length > 4 && !vowels.includes(letters[0].toLowerCase()) ? capital(name.slice(1)) : null),
    // "Charland" as "Garland": the first sound heard as another.
    () => capital(pick("BDGKMPST".split("").filter((c) => c !== letters[0].toUpperCase()), rng) + name.slice(/^(Ch|Sh|Th|St|Gr|Fl|Tr|Br|Cl|Kr)/i.test(name) ? 2 : 1).toLowerCase()),
    // "Gilmore" as "Gilmour": a letter doubled or a vowel added.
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

/** Each kind picks one place among those it applies to. */
function one<T>(sites: T[], rng: Rng, make: (site: T) => Damaged | null): Damaged | null {
  if (sites.length === 0) return null;
  return make(pick(sites, rng));
}

export const KINDS: Kind[] = [
  {
    name: "number in pieces",
    seen: "denver-12987 2:31: “1413, 13, 14, 14, 14, 15, 14, 16” for 1413, 1414, 1415, 1416",
    damage: (words, marks, rng) =>
      one(listNumbers(words, marks), rng, (number) => {
        const raw = words[number.at].w;
        const digits = core(raw);
        return { words: splice(words, number.at, 1, [`${digits.slice(0, 2)},`, `${digits.slice(2)}${trail(raw)}`]), what: `${at(words, number.at)}: ${raw} written as ${digits.slice(0, 2)}, ${digits.slice(2)}${trail(raw)}` };
      }),
  },
  {
    name: "stray piece in a list",
    seen: "denver-12987 2:31: “1380, 13, and 1370”",
    damage: (words, marks, rng) =>
      one(listNumbers(words, marks), rng, (number) => {
        const piece = `${core(words[number.at].w).slice(0, 2)},`;
        return { words: splice(words, number.at + 1, 0, [piece]), what: `${at(words, number.at)}: “${piece}” left after ${words[number.at].w}` };
      }),
  },
  {
    name: "filler in a list",
    seen: "denver-13041 2:17: “1606, 1575, uh, 1583”",
    damage: (words, marks, rng) =>
      one(listNumbers(words, marks), rng, (number) => {
        const filler = pick(["uh,", "um,", "uh"], rng);
        return { words: splice(words, number.at + 1, 0, [filler]), what: `${at(words, number.at)}: “${filler}” after ${words[number.at].w}` };
      }),
  },
  {
    name: "number said twice",
    seen: "denver-13100 3:22: “1735, 1775 and 1775.”",
    damage: (words, marks, rng) =>
      one(listNumbers(words, marks), rng, (number) => {
        const raw = words[number.at].w;
        return { words: splice(words, number.at, 1, [`${core(raw)},`, raw]), what: `${at(words, number.at)}: ${raw} written twice` };
      }),
  },
  {
    name: "two numbers joined",
    seen: "not seen as such; “2616-18” and “26-16-17” join a file number's parts the same way",
    damage: (words, marks, rng) => {
      const numbers = listNumbers(words, marks);
      const pairs = numbers.filter((number) => numbers.some((next) => next.at === number.at + 1));
      return one(pairs, rng, (number) => {
        const joined = `${core(words[number.at].w)}${core(words[number.at + 1].w)}${trail(words[number.at + 1].w)}`;
        return { words: splice(words, number.at, 2, [joined]), what: `${at(words, number.at)}: ${words[number.at].w} ${words[number.at + 1].w} written as ${joined}` };
      });
    },
  },
  {
    name: "number loses a digit",
    seen: "denver-13112 0:50: “Council Bill 2017-62” for 26-1762 is a digit heard wrong; a digit lost is its neighbour",
    damage: (words, marks, rng) =>
      one(oneWordNumbers(words, marks), rng, (number) => {
        const raw = words[number.at].w;
        const body = core(raw);
        const places = body.split("").map((c, i) => (/\d/.test(c) ? i : -1)).filter((i) => i >= 0);
        const i = pick(places, rng);
        const made = `${body.slice(0, i)}${body.slice(i + 1)}${trail(raw)}`;
        return { words: splice(words, number.at, 1, [made]), what: `${at(words, number.at)}: ${raw} written as ${made}` };
      }),
  },
  {
    name: "number with a digit heard wrong",
    seen: "denver-13112 0:50: “Council Bill 2017-62 has failed” for 26-1762",
    damage: (words, marks, rng) =>
      one(oneWordNumbers(words, marks), rng, (number) => {
        const raw = words[number.at].w;
        const body = core(raw);
        const places = body.split("").map((c, i) => (/\d/.test(c) ? i : -1)).filter((i) => i >= 0);
        const i = pick(places, rng);
        const other = pick("0123456789".split("").filter((d) => d !== body[i]), rng);
        const made = `${body.slice(0, i)}${other}${body.slice(i + 1)}${trail(raw)}`;
        return { words: splice(words, number.at, 1, [made]), what: `${at(words, number.at)}: ${raw} written as ${made}` };
      }),
  },
  {
    name: "file number written another way",
    seen: "denver: “261348”, “26-1348”, “2616-18”, “26-16-17”, “26, 1941” are all one kind of number",
    damage: (words, marks, rng) =>
      one(
        marks.fileNumbers.filter((number) => !number.list && number.to - number.at === 1 && /^\d{6}$/.test(digitsOf(words[number.at].w))),
        rng,
        (number) => {
          const raw = words[number.at].w;
          const d = digitsOf(raw);
          const forms = [[`${d.slice(0, 2)}-${d.slice(2)}`], [d], [`${d.slice(0, 4)}-${d.slice(4)}`], [`${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`], [`${d.slice(0, 2)},`, d.slice(2)]].filter((form) => form.join(" ") !== core(raw));
          const form = pick(forms, rng);
          form[form.length - 1] += trail(raw);
          return { words: splice(words, number.at, 1, form), what: `${at(words, number.at)}: ${raw} written as ${form.join(" ")}` };
        },
      ),
  },
  {
    name: "item number in two parts",
    seen: "oakland-9622: “items 6.6. 14” for 6.6 and 6.14",
    damage: (words, marks, rng) =>
      one(
        marks.itemNumbers.filter((number) => /^\d+\.\d+$/.test(core(words[number.at].w))),
        rng,
        (number) => {
          const raw = words[number.at].w;
          const [section, item] = core(raw).split(".");
          return { words: splice(words, number.at, 1, [`${section}.`, `${item}${trail(raw)}`]), what: `${at(words, number.at)}: ${raw} written as ${section}. ${item}${trail(raw)}` };
        },
      ),
  },
  {
    name: "answer written as a sound-alike",
    seen: "denver-13100: “Flynn? May.”, “Flynn. Right.”; denver-13112: “Lewis? Zip.”; “I.” and “Eye.” for aye",
    damage: (words, marks, rng) =>
      one(
        marks.answers.filter((answer) => answer.vote),
        rng,
        (answer) => {
          const raw = words[answer.at].w;
          const aye = answerOf(raw) === "aye";
          const made = `${pick(aye ? ["I", "Eye", "Hi", "Hey", "Right", "Ay"] : ["May", "Neigh", "Nah", "Ney"], rng)}${trail(raw) || "."}`;
          return { words: splice(words, answer.at, 1, [made]), what: `${at(words, answer.at)}: ${said(words, marks.names[answer.name].from, answer.at)} ${raw} written as ${made}` };
        },
      ),
  },
  {
    name: "answer heard as the other one",
    seen: "denver-13100 3:10 and 3:19: “Torres? Aye.” where the clerk counted seven nays",
    damage: (words, marks, rng) =>
      one(
        marks.answers.filter((answer) => answer.vote && (answerOf(words[answer.at].w) === "aye" || answerOf(words[answer.at].w) === "no")),
        rng,
        (answer) => {
          const raw = words[answer.at].w;
          const made = `${answerOf(raw) === "aye" ? "Nay" : "Aye"}${trail(raw) || "."}`;
          return { words: splice(words, answer.at, 1, [made]), what: `${at(words, answer.at)}: ${said(words, marks.names[answer.name].from, answer.at)} ${raw} written as ${made}` };
        },
      ),
  },
  {
    name: "answer not written",
    seen: "denver, every meeting: “Cashman? Lewis? Aye.”; pittsburgh-12138 2:51",
    damage: (words, marks, rng) =>
      one(
        marks.answers.filter((answer) => answer.vote),
        rng,
        (answer) => ({ words: splice(words, answer.at, 1, []), what: `${at(words, answer.at)}: the answer after ${said(words, marks.names[answer.name].from, answer.at)} not written` }),
      ),
  },
  {
    name: "name not written",
    seen: "pittsburgh-12138 2:49: six answers and no name; oakland-9636 0:07",
    damage: (words, marks, rng) =>
      one(
        marks.names.filter((name) => name.vote),
        rng,
        (name) => ({ words: splice(words, name.titled, name.to - name.titled, []), what: `${at(words, name.from)}: the name ${said(words, name.titled, name.to)} not written` }),
      ),
  },
  {
    name: "name and answer not written",
    seen: "pittsburgh-12138 2:47 and 2:51: a member's call is in none of three roll calls",
    damage: (words, marks, rng) =>
      one(
        marks.answers.filter((answer) => answer.vote && answer.at === marks.names[answer.name].to),
        rng,
        (answer) => {
          const name = marks.names[answer.name];
          return { words: splice(words, name.titled, answer.at + 1 - name.titled, []), what: `${at(words, name.from)}: ${said(words, name.titled, answer.at + 1)} not written` };
        },
      ),
  },
  {
    name: "name written another way",
    seen: "every meeting: Cashman, Poshman and Ashman for Kashmann; Alvedrez, Alvarez and Avitrez for Alvidrez; Garland for Charland",
    damage: (words, marks, rng) =>
      one(
        marks.names.filter((name) => name.vote && name.memberId !== null),
        rng,
        (name) => {
          const last = name.to - 1;
          const raw = words[last].w;
          const made = `${respell(core(raw), rng)}${trail(raw)}`;
          return { words: splice(words, last, 1, [made]), what: `${at(words, last)}: ${raw} written as ${made}` };
        },
      ),
  },
  {
    name: "name written as another word",
    seen: "denver-13100 3:45: “Juarez” for Torres; 3:23: “Albis” for Alvidrez",
    damage: (words, marks, rng) =>
      one(
        marks.names.filter((name) => name.vote && name.memberId !== null),
        rng,
        (name) => {
          const raw = words[name.to - 1].w;
          const made = `${pick(["Juarez", "Albis", "Zorbit", "Morrow", "Pelham", "Okafor", "Varga"], rng)}${trail(raw)}`;
          return { words: splice(words, name.from, name.to - name.from, [made]), what: `${at(words, name.from)}: ${said(words, name.from, name.to)} written as ${made}` };
        },
      ),
  },
  {
    name: "name and answer in one sentence",
    seen: "denver-13009 0:05: “Council members Sawyer, aye. Alvedrez, aye.”; denver-13014 1:04: “Alvarez, Flynn, nay.”",
    damage: (words, marks, rng) =>
      one(
        marks.answers.filter((answer) => answer.vote && answer.at === marks.names[answer.name].to && /[?.]$/.test(words[answer.at - 1].w)),
        rng,
        (answer) => {
          const raw = words[answer.at - 1].w;
          const made = `${core(raw)},`;
          const lower = words[answer.at].w.charAt(0).toLowerCase() + words[answer.at].w.slice(1);
          return { words: splice(words, answer.at - 1, 2, [made, lower]), what: `${at(words, answer.at)}: ${raw} ${words[answer.at].w} written as ${made} ${lower}` };
        },
      ),
  },
  {
    name: "word between a name and its answer",
    seen: "denver-13025 3:12: “Alvarez? Nay. I'm sorry, could you repeat that? Nay.”; oakland-9636 1:34",
    damage: (words, marks, rng) =>
      one(
        marks.answers.filter((answer) => answer.vote && answer.at === marks.names[answer.name].to),
        rng,
        (answer) => {
          const stray = pick([["Okay."], ["Thank", "you."], ["Sorry."], ["Go", "ahead."]], rng);
          return { words: splice(words, answer.at, 0, stray), what: `${at(words, answer.at)}: “${stray.join(" ")}” between ${said(words, marks.names[answer.name].from, answer.at)} and ${words[answer.at].w}` };
        },
      ),
  },
  {
    name: "count written as a sound-alike",
    seen: "denver-13025 3:46: “Seven eyes. Seven eyes.”",
    damage: (words, marks, rng) =>
      one(
        marks.counts.filter((count) => count.at + 1 < words.length && /^(ayes|nays|noes|nos)\b/i.test(core(words[count.at + 1].w))),
        rng,
        (count) => {
          const raw = words[count.at + 1].w;
          const made = `${/^ayes/i.test(core(raw)) ? pick(["eyes", "I's", "ice"], rng) : pick(["neighs", "nase", "knees"], rng)}${trail(raw)}`;
          return { words: splice(words, count.at + 1, 1, [made]), what: `${at(words, count.at)}: ${words[count.at].w} ${raw} written as ${words[count.at].w} ${made}` };
        },
      ),
  },
  {
    name: "count heard as another number",
    seen: "denver-13112 0:50: “12 nays. 13 nays.”",
    damage: (words, marks, rng) =>
      one(
        marks.counts.filter((count) => /^\d+$/.test(core(words[count.at].w)) || NUMBER_WORDS.includes(core(words[count.at].w).toLowerCase())),
        rng,
        (count) => {
          const raw = words[count.at].w;
          const digits = /^\d+$/.test(core(raw));
          const value = digits ? Number(core(raw)) : NUMBER_WORDS.indexOf(core(raw).toLowerCase());
          const other = Math.max(0, value + (rng() < 0.5 || value === 0 ? 1 : -1));
          const made = `${digits ? String(other) : /^[A-Z]/.test(raw) ? capital(NUMBER_WORDS[other]) : NUMBER_WORDS[other]}${trail(raw)}`;
          return { words: splice(words, count.at, 1, [made]), what: `${at(words, count.at)}: ${raw} ${words[count.at + 1].w} written as ${made} ${words[count.at + 1].w}` };
        },
      ),
  },
  {
    name: "count not written",
    seen: "denver-13025 5:23 and oakland: a result with no count; denver-13009 1:09: “11 ayes. ayes.”",
    damage: (words, marks, rng) =>
      one(marks.announcements.map((_, index) => index).filter((index) => marks.counts.some((count) => count.announcement === index)), rng, (index) => {
        // Every saying of the count in this announcement, last first so the places stay true.
        const counts = marks.counts.filter((count) => count.announcement === index).sort((a, b) => b.at - a.at);
        let made = words;
        for (const count of counts) made = splice(made, count.at, 2, []);
        return { words: made, what: `${at(words, counts[counts.length - 1].at)}: the count “${said(words, counts[counts.length - 1].at, counts[counts.length - 1].at + 2)}” not written` };
      }),
  },
  {
    name: "count written in words",
    seen: "denver-13041 2:29: “Eleven ayes. Eleven ayes.”",
    damage: (words, marks, rng) =>
      one(
        marks.counts.filter((count) => /^\d+$/.test(core(words[count.at].w)) && Number(core(words[count.at].w)) <= 20),
        rng,
        (count) => {
          const raw = words[count.at].w;
          const made = `${capital(NUMBER_WORDS[Number(core(raw))])}${trail(raw)}`;
          return { words: splice(words, count.at, 1, [made]), what: `${at(words, count.at)}: ${raw} written as ${made}` };
        },
      ),
  },
  {
    name: "result not written",
    seen: "denver-13025 5:24: the reader stopped before “has passed”; oakland: counts with no result",
    damage: (words, marks, rng) => {
      const tok = tokenize(words);
      const sites = marks.announcements.map((span) => resultIn(tok, span.from, span.to)).filter((result): result is NonNullable<typeof result> => result !== null);
      return one(sites, rng, (result) => {
        const from = tok.sentStart[result.at];
        const to = sentenceEnd(tok, result.at);
        return { words: splice(words, from, to - from, []), what: `${at(words, from)}: “${said(words, from, to)}” not written` };
      });
    },
  },
  {
    name: "sentence ended early",
    seen: "denver-13025 3:47: “...to the mayor's proposed. 2027 budget has passed.”; denver-13009 1:08: “...for the following items. Series 26,”",
    damage: (words, marks, rng) => {
      const spans = [...marks.leads, ...marks.announcements];
      const sites: number[] = [];
      for (const span of spans) for (let i = span.from; i + 1 < span.to; i++) if (!/[.?!]$/.test(words[i].w) && !isNumeric(words[i].w)) sites.push(i);
      return one(sites, rng, (i) => {
        const made = `${words[i].w.replace(/[,;:]+$/, "")}.`;
        return { words: splice(words, i, 1, [made]), what: `${at(words, i)}: a sentence ended after “${said(words, i - 2, i + 1)}”` };
      });
    },
  },
  {
    name: "sentence run on",
    seen: "denver-13025 2:58: the lead's last sentence split and joined at other places than the chair's",
    damage: (words, marks, rng) => {
      const spans = [...marks.leads, ...marks.announcements];
      const sites: number[] = [];
      for (const span of spans) for (let i = span.from; i + 1 < span.to; i++) if (/[.]$/.test(words[i].w) && !isNumeric(words[i].w)) sites.push(i);
      return one(sites, rng, (i) => {
        const made = `${words[i].w.replace(/[.]+$/, "")},`;
        return { words: splice(words, i, 1, [made]), what: `${at(words, i)}: no sentence end after “${said(words, i - 2, i + 1)}”` };
      });
    },
  },
];

/** A kind by its name. */
export function kind(name: string): Kind {
  const found = KINDS.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`No kind of damage is called “${name}”.`);
  return found;
}
