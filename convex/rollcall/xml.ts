// Just enough XML to read the files Congress publishes. It walks one level at a time and never builds
// the whole tree, because a bill's status file can be several megabytes and only a few lines of it matter.

/** One element: its name, its attributes as written, and where its contents start and end in the file. */
export type El = { name: string; attrs: string; from: number; to: number };

/** The element that wraps the whole file, or null when the text is not XML with a root. */
export function root(xml: string): El | null {
  for (const el of kids(xml, { name: "", attrs: "", from: 0, to: xml.length })) return el;
  return null;
}

/** The elements directly inside `inside`, in the order they are written. */
export function* kids(xml: string, inside: El): Generator<El> {
  let at = inside.from;
  let depth = 0;
  let open: { name: string; attrs: string; from: number } | null = null;
  while (at < inside.to) {
    const lt = xml.indexOf("<", at);
    if (lt < 0 || lt >= inside.to) return;
    // Comments, quoted text and instructions are skipped whole: a "<" inside them opens nothing.
    const skip = xml.startsWith("<!--", lt) ? "-->" : xml.startsWith("<![CDATA[", lt) ? "]]>" : xml.startsWith("<?", lt) ? "?>" : null;
    if (skip) {
      const end = xml.indexOf(skip, lt);
      if (end < 0) return;
      at = end + skip.length;
      continue;
    }
    const gt = endOfTag(xml, lt);
    if (gt < 0) return;
    at = gt + 1;
    if (xml[lt + 1] === "!") continue;
    if (xml[lt + 1] === "/") {
      depth--;
      if (depth === 0 && open) {
        yield { ...open, to: lt };
        open = null;
      }
      continue;
    }
    const alone = xml[gt - 1] === "/";
    if (depth === 0) {
      const tag = xml.slice(lt + 1, alone ? gt - 1 : gt);
      const space = tag.search(/\s/);
      const name = space < 0 ? tag : tag.slice(0, space);
      const attrs = space < 0 ? "" : tag.slice(space + 1);
      if (alone) yield { name, attrs, from: at, to: at };
      else open = { name, attrs, from: at };
    }
    if (!alone) depth++;
  }
}

/** Where a tag that starts at `lt` ends. A ">" inside a quoted attribute does not end it. */
function endOfTag(xml: string, lt: number): number {
  let quote = "";
  for (let i = lt + 1; i < xml.length; i++) {
    const c = xml[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}

/** The first element called `name` directly inside `inside`. */
export function kid(xml: string, inside: El, name: string): El | null {
  for (const el of kids(xml, inside)) if (el.name === name) return el;
  return null;
}

/** Follows a path of names down from `inside`, taking the first match at each step. */
export function find(xml: string, inside: El, ...names: string[]): El | null {
  let el: El | null = inside;
  for (const name of names) {
    el = kid(xml, el, name);
    if (!el) return null;
  }
  return el;
}

/** Every word inside an element as plain text: tags dropped, quoted sections kept as they are, spaces tidied. */
export function text(xml: string, el: El | null): string {
  if (!el) return "";
  let out = "";
  let at = el.from;
  while (at < el.to) {
    const lt = xml.indexOf("<", at);
    if (lt < 0 || lt >= el.to) {
      out += plain(xml.slice(at, el.to));
      break;
    }
    out += plain(xml.slice(at, lt));
    if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt);
      if (end < 0) break;
      out += xml.slice(lt + 9, end);
      at = end + 3;
    } else if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt);
      if (end < 0) break;
      at = end + 3;
    } else {
      const gt = endOfTag(xml, lt);
      if (gt < 0) break;
      at = gt + 1;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

/** The text of the first element called `name` directly inside `inside`. Empty when there is none. */
export const field = (xml: string, inside: El, name: string): string => text(xml, kid(xml, inside, name));

/** One attribute of an element, or "" when it is not there. */
export function attr(el: El, name: string): string {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(el.attrs);
  return match ? plain(match[1] ?? match[2]) : "";
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Turns the five escapes XML has, and numbered ones, back into the characters they stand for. */
export function plain(escaped: string): string {
  if (!escaped.includes("&")) return escaped;
  return escaped.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (whole, body: string) => {
    if (body[0] !== "#") return NAMED[body] ?? whole;
    const code = body[1] === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}
