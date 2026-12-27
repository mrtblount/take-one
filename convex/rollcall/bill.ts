// A bill, read from its status file at govinfo.gov (the Government Publishing Office's bulk data).
// The file holds the bill's title, its subjects, and the plain summaries written by the
// Congressional Research Service. A bill's file also lists other bills, each with a title of its
// own, so this walks down from the top one step at a time and never searches the whole text.
import { cut } from "./types";
import { field, find, kid, kids, root, text, type El } from "./xml";

// The eight kinds of measure, as a file name spells them and as people write them.
const WRITTEN: Record<string, string> = {
  hr: "H.R.",
  hres: "H.Res.",
  hjres: "H.J.Res.",
  hconres: "H.Con.Res.",
  s: "S.",
  sres: "S.Res.",
  sjres: "S.J.Res.",
  sconres: "S.Con.Res.",
};

export type Bill = {
  key: string;
  congress: number;
  type: string;
  number: number;
  title: string;
  policyArea: string | null;
  subjects: string[];
  summary: string | null;
  summaryAsOf: string | null;
  latestAction: { date: string; text: string } | null;
  sourceUrl: string;
  searchText: string;
};

/**
 * A measure named the way either chamber prints it ("H R 6504", "H.J.Res. 142", "S. 2"), as people
 * write it and as a key. null when the words do not name a bill or a resolution.
 */
export function measureOf(printed: string, congress: number): { measure: string; billKey: string } | null {
  const match = /^(hr|hres|hjres|hconres|s|sres|sjres|sconres)(\d+)$/.exec(printed.replace(/[.\s]/g, "").toLowerCase());
  if (!match) return null;
  const number = Number(match[2]);
  return { measure: `${WRITTEN[match[1]]} ${number}`, billKey: `${congress}-${match[1]}-${number}` };
}

/** Where a bill's status file is. null when the key is not a bill's. */
export function billUrl(key: string): string | null {
  const match = /^(\d+)-([a-z]+)-(\d+)$/.exec(key);
  if (!match || !WRITTEN[match[2]]) return null;
  const [, congress, type, number] = match;
  return `https://www.govinfo.gov/bulkdata/BILLSTATUS/${congress}/${type}/BILLSTATUS-${congress}${type}${number}.xml`;
}

const SUMMARY_MOST = 1500;
const SEARCH_MOST = 4000;

/** Reads a bill's status file. Throws when the file is not the status of the bill asked for. */
export function readBill(xml: string, key: string, sourceUrl: string): Bill {
  const top = root(xml);
  const bill = top?.name === "billStatus" ? kid(xml, top, "bill") : null;
  if (!bill) throw new Error(`The file for ${key} is not a bill's status.`);
  const type = field(xml, bill, "type").toLowerCase();
  const number = Number(field(xml, bill, "number"));
  const congress = Number(field(xml, bill, "congress"));
  if (`${congress}-${type}-${number}` !== key) throw new Error(`The file for ${key} is about ${congress}-${type}-${number}.`);
  const title = field(xml, bill, "title");
  if (!title) throw new Error(`The file for ${key} has no title.`);

  const policyArea = text(xml, find(xml, bill, "policyArea", "name")) || null;
  const subjects = namesIn(xml, find(xml, bill, "subjects", "legislativeSubjects"));
  const newest = newestSummary(xml, kid(xml, bill, "summaries"));
  const action = kid(xml, bill, "latestAction");
  const latestAction = action && field(xml, action, "text") ? { date: field(xml, action, "actionDate"), text: field(xml, action, "text") } : null;
  // The names a bill goes by, so a search for its short title finds it even when its official title has changed.
  const names = [...new Set(titlesIn(xml, kid(xml, bill, "titles")))].filter((name) => name !== title);
  const searchText = cut([`${WRITTEN[type]} ${number}`, title, ...names, policyArea ?? "", ...subjects, newest?.text ?? ""].filter(Boolean).join(" \n"), SEARCH_MOST);

  return {
    key,
    congress,
    type,
    number,
    title,
    policyArea,
    subjects,
    summary: newest ? cut(newest.text, SUMMARY_MOST) : null,
    summaryAsOf: newest?.date ?? null,
    latestAction,
    sourceUrl,
    searchText,
  };
}

/** The <name> of each item in a list. */
function namesIn(xml: string, list: El | null): string[] {
  if (!list) return [];
  return [...kids(xml, list)].map((item) => field(xml, item, "name")).filter(Boolean);
}

/** The <title> of each item in the bill's list of titles. */
function titlesIn(xml: string, list: El | null): string[] {
  if (!list) return [];
  return [...kids(xml, list)].map((item) => field(xml, item, "title")).filter(Boolean);
}

/** The summary of the latest version of the bill, as plain text, with the date of that version. */
function newestSummary(xml: string, summaries: El | null): { date: string; text: string } | null {
  if (!summaries) return null;
  let newest: { date: string; updated: string; text: string } | null = null;
  for (const summary of kids(xml, summaries)) {
    const body = plainText(text(xml, kid(xml, summary, "text")));
    if (!body) continue;
    const date = field(xml, summary, "actionDate");
    const updated = field(xml, summary, "updateDate");
    // Later in the bill's life wins; of two on one day, the one written last.
    if (!newest || date > newest.date || (date === newest.date && updated >= newest.updated)) newest = { date, updated, text: body };
  }
  return newest ? { date: newest.date, text: newest.text } : null;
}

const HTML_NAMED: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  sect: "§",
};

/** A summary is written as a web page. This keeps its words: one line per paragraph or list item, no tags. */
export function plainText(html: string): string {
  return html
    .replace(/<\/(p|li|ul|ol|div|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
      if (body[0] !== "#") return HTML_NAMED[body.toLowerCase()] ?? whole;
      const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}
