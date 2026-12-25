// A clerk's title is written for the law, not for a reader: a consent agenda can hold forty of them,
// up to a thousand letters each. These functions cut a title down to the part that says what it does.
// They only ever cut. Every word that is left is the clerk's own, in the clerk's order.

/** Titles are cut to about this many letters, at the end of a word. */
const LONGEST = 150;

/** Denver's clerk follows the legal sentence with a plain one, and it always opens with one of these. */
const PLAIN_SENTENCE =
  /(?:^|[.”"]\s+)((?:Accepts|Adds|Adopts|Allows|Amends|Appoints|Appropriates|Approves|Assesses|Authorizes|Changes|Confirms|Creates|Dedicates|Designates|Establishes|Extends|Grants|Levies|Modifies|Names|Reappoints|Removes|Renames|Renews|Repeals|Rescinds|Rezones|Sets|Settles|Transfers|Updates|Vacates)\s)/g;

/** Housekeeping: when it was filed, contract numbers, end dates, zip codes, and which clause of the code it sits in. */
const HOUSEKEEPING: [RegExp, string][] = [
  [/\. (?:A (?:bill|resolution) |No change to ).*$/i, ""],
  [/\s*The last regularly scheduled Council meeting.*$/i, ""],
  [
    /\s*(?:The Committee approved filing|This item was approved for filing).*$/i,
    "",
  ],
  [
    /\s*\((?:Public Hearing|Executive Session|Waiver of Rule|Needs to)[^)]*\)/gi,
    "",
  ],
  [/\s*\([A-Z]{2,}-[\d/A-Z-]+\)/g, ""],
  [
    /,?\s+(?:with an end date of|for a new end date of|and to add [\w\s()]+ for a new end date of) \d+-\d+-\d+,?/gi,
    "",
  ],
  [/\s+for a term from \d+-\d+-\d+ through .*?appointed/i, ""],
  [/\s+for (?:a )?new total (?:of )?\$[\d,.]*\d/gi, ""],
  [/,? subject to certain terms and conditions,?/i, ""],
  [/, its successors and assigns,?/i, ""],
  [/, [A-Z][\w ]+, [A-Z]{2} \d{5}(?:-\d{4})?/g, ""],
  [/ at Title \w+: .*?(?= (?:so as to|in order to|by) )/i, ""],
  [/, citywide(?=\W|$)/g, ""],
  [/(\$[\d,]+)\.00(?!\d)/g, "$1"],
  [/^\s*(?:[A-Z]|\d+)\)\s+/, ""],
  [/;\s+(?:And|Or)\s*$/i, ""],
];

const tidy = (text: string) =>
  HOUSEKEEPING.reduce(
    (rest, [pattern, left]) => rest.replace(pattern, left),
    text.replace(/\s+/g, " ").trim(),
  )
    .replace(/[\s.;,]+$/, "")
    .trim();

/** The last plain sentence in a title that has one. An earlier one can be the same thing said more loosely. */
function plainSentence(title: string): string | null {
  const found = [...title.matchAll(PLAIN_SENTENCE)].pop();
  return found
    ? title.slice(found.index + found[0].length - found[1].length)
    : null;
}

/** What Oakland's clerk writes around the matter itself: "Subject: … From: … Recommendation: …". */
function parted(title: string) {
  const parts =
    /^Subject:\s*(.+?)\s+From:\s*.+?\s+Recommendation:\s*(.+)$/i.exec(title);
  if (!parts) return null;
  const [, subject, asked] = parts;
  return {
    subject,
    asked: asked.replace(
      /^(?:Conduct .*?,? )?Adopt (?:The Following Pieces Of Legislation:\s*(?:\d+\)|\w\))\s*)?/i,
      "",
    ),
  };
}

/** "A resolution approving …" is left as "approving …": they are all resolutions, or bills, or ordinances. */
const opening = (text: string) =>
  text.replace(
    /^(?:An? )?(?:resolution|ordinance|bill for an ordinance):?\s+(?:that\s+)?(?=\S)/i,
    "",
  );
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Cut at the end of a word, and marked so that nobody takes it for the whole. */
function clip(text: string): string {
  if (text.length <= LONGEST) return text;
  return `${text
    .slice(0, LONGEST)
    .replace(/\s+\S*$/, "")
    // Better to stop at the end of a phrase than to leave "for the" hanging.
    .replace(
      /(?:[\s,;:]+(?:a|an|and|as|at|by|for|from|in|of|on|or|the|to|with|its))+$/i,
      "",
    )
    .replace(/[\s,;:]+$/, "")}…`;
}

export type ShortTitle = {
  short: string;
  /** The title as the clerk wrote it, when `short` leaves anything out. */
  full: string | null;
};

/** Short forms for every item that passed on one roll call, in the clerk's order. */
export function shortTitles(titles: string[]): ShortTitle[] {
  const subjects = titles.map((title) => parted(title)?.subject);
  return titles.map((title) => {
    const full = title.replace(/\s+/g, " ").trim();
    const parts = parted(full);
    let words: string;
    if (parts) {
      // Two items can share a subject, and an appointment's subject leaves out who was appointed.
      const shared =
        subjects.filter((subject) => subject === parts.subject).length > 1;
      words =
        shared || /^(?:\w+ )?Appointments?\b/i.test(parts.subject)
          ? parts.asked
          : parts.subject;
    } else {
      const plain = plainSentence(full);
      words = plain ?? full;
      // A settlement's plain sentence leaves out what it cost. The legal one has it in brackets.
      const sum =
        plain && !plain.includes("$")
          ? /\(\$[\d,]+(?:\.\d\d)?\)/.exec(full)
          : null;
      if (sum) words = `${tidy(words)} ${sum[0]}`;
    }
    const short = clip(capital(opening(tidy(words))));
    return { short, full: short === full.replace(/[\s.]+$/, "") ? null : full };
  });
}
