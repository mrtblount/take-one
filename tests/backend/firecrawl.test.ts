// @vitest-environment edge-runtime
//
// What Firecrawl reads of an item's attachment, with the clerk's API and Firecrawl both answered from
// here: no site is asked. On 2026-12-28 every flyer on the live site turned out to have been written
// without its document, because Firecrawl answered 429 to Convex and the reader returned nothing without
// a word. These tests are that it says why, keeps what it reads, and never keeps a refusal.
import { afterEach, describe, expect, it, vi } from "vitest";
import { internal } from "../../convex/_generated/api";
import { choose } from "../../convex/firecrawl";
import { seeded } from "./seeded";

const MATTERS = "https://webapi.legistar.com/v1/denver/matters";
const REPORT = "https://denver.legistar1.com/denver/attachments/report.pdf";
const BILL = "https://denver.legistar1.com/denver/attachments/bill.docx";
const DOCUMENT = "The Office of Human Resources asks the council to raise the pay bands of appointed officers by four percent. ".repeat(6);

type Answers = {
  /** What the clerk's API says of the matter: its id, or a status it refuses with. `null` is "no such file number". */
  matter?: number | null | { status: number };
  attachments?: { MatterAttachmentName: string | null; MatterAttachmentHyperlink: string | null }[];
  /** What Firecrawl gives for each address: the text, or a status it refuses with. */
  scrape?: Record<string, string | number>;
};

const BOTH = [
  { MatterAttachmentName: "26-1762_Bill_Text", MatterAttachmentHyperlink: BILL },
  { MatterAttachmentName: "26-1762_Staff_Report", MatterAttachmentHyperlink: REPORT },
];

/** Answers the clerk's API and Firecrawl, and lists what was asked of each. */
function answered(answers: Answers) {
  const asked: { clerk: string[]; firecrawl: string[] } = { clerk: [], firecrawl: [] };
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
    if (url.startsWith("https://api.firecrawl.dev/")) {
      const sent = init?.body;
      const wanted = (JSON.parse(typeof sent === "string" ? sent : "{}") as { url: string }).url;
      asked.firecrawl.push(wanted);
      const answer = answers.scrape?.[wanted];
      if (typeof answer === "number") return Promise.resolve(new Response("Slow down.", { status: answer }));
      return json({ success: true, data: { markdown: answer ?? "" } });
    }
    asked.clerk.push(decodeURIComponent(url));
    if (url.startsWith(`${MATTERS}?`)) {
      const matter = answers.matter === undefined ? 57683 : answers.matter;
      if (matter !== null && typeof matter === "object") return Promise.resolve(new Response("No.", { status: matter.status }));
      return json(matter === null ? [] : [{ MatterId: matter }]);
    }
    if (url === `${MATTERS}/57683/attachments`) return json(answers.attachments ?? BOTH);
    return Promise.resolve(new Response("Not found.", { status: 404 }));
  });
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("which attachment is read", () => {
  it("takes the one whose name says it explains the item, not the legal text that happens to come first", () => {
    expect(choose([{ name: "26-1762 Bill Text" }, { name: "26-1762 Staff Report" }])?.name).toBe("26-1762 Staff Report");
    expect(choose([{ name: "View Legislation" }, { name: "View Report" }])?.name).toBe("View Report");
  });

  it("takes the first when no name says so, and nothing when there is none", () => {
    expect(choose([{ name: "91415 C.M.S" }, { name: "Exhibit A" }])?.name).toBe("91415 C.M.S");
    expect(choose([])).toBeUndefined();
  });
});

describe("reading an item's document", () => {
  it("asks the clerk's API which attachments the item has and Firecrawl for one of them, once", async () => {
    const { t, raises } = await seeded();
    const asked = answered({ scrape: { [REPORT]: DOCUMENT } });
    const read = await t.action(internal.firecrawl.readItem, { flyerId: raises });
    expect(read.why).toBe("read");
    expect(read.text?.startsWith("From the attachment “26-1762 Staff Report”:\nThe Office of Human Resources")).toBe(true);
    expect(read.failed).toBeUndefined();
    expect(asked.clerk[0]).toContain("MatterFile eq '26-1762'");
    expect(asked.clerk[1]).toBe(`${MATTERS}/57683/attachments`);
    expect(asked.firecrawl).toEqual([REPORT]);
  });

  it("keeps what it read: a meeting read again asks nobody for the same document", async () => {
    const { t, raises } = await seeded();
    const asked = answered({ scrape: { [REPORT]: DOCUMENT } });
    const first = await t.action(internal.firecrawl.readItem, { flyerId: raises });
    const again = await t.action(internal.firecrawl.readItem, { flyerId: raises });
    expect(again).toEqual(first);
    expect(asked.clerk).toHaveLength(2);
    expect(asked.firecrawl).toHaveLength(1);
  });

  it("says that Firecrawl refused, and asks again the next time instead of keeping the refusal", async () => {
    const { t, raises } = await seeded();
    answered({ scrape: { [REPORT]: 429 } });
    expect(await t.action(internal.firecrawl.readItem, { flyerId: raises })).toEqual({ text: null, why: "Firecrawl answered 429 for the attachment", failed: true });
    const asked = answered({ scrape: { [REPORT]: DOCUMENT } });
    const read = await t.action(internal.firecrawl.readItem, { flyerId: raises });
    expect(read.why).toBe("read");
    expect(asked.firecrawl).toEqual([REPORT]);
  });

  it("does not take an error page that answers 200 for the document", async () => {
    const { t, raises } = await seeded();
    answered({ scrape: { [REPORT]: "## 404 - File or directory not found.\n\nThe resource you are looking for might have been removed." } });
    const read = await t.action(internal.firecrawl.readItem, { flyerId: raises });
    expect(read.text).toBeNull();
    expect(read.failed).toBe(true);
    expect(read.why).toMatch(/^the attachment came back as \d+ characters, too few to be the document$/);
  });

  it("says that the clerk's API refused", async () => {
    const { t, raises } = await seeded();
    const asked = answered({ matter: { status: 403 } });
    expect(await t.action(internal.firecrawl.readItem, { flyerId: raises })).toEqual({ text: null, why: "the clerk's API answered 403 for the matter", failed: true });
    expect(asked.firecrawl).toEqual([]);
  });

  it("says that there is nothing to read, which is not a failure and is kept", async () => {
    const { t, raises } = await seeded();
    const asked = answered({ attachments: [] });
    const nothing = { text: null, why: "the clerk lists no attachment for the item" };
    expect(await t.action(internal.firecrawl.readItem, { flyerId: raises })).toEqual(nothing);
    expect(await t.action(internal.firecrawl.readItem, { flyerId: raises })).toEqual(nothing);
    expect(asked.clerk).toHaveLength(2);
    expect(asked.firecrawl).toEqual([]);
  });

  it("says that the clerk has no such file number", async () => {
    const { t, raises } = await seeded();
    answered({ matter: null });
    expect(await t.action(internal.firecrawl.readItem, { flyerId: raises })).toEqual({ text: null, why: "the clerk's API has no matter with that file number" });
  });

  it("leaves out an attachment the clerk lists with no address", async () => {
    const { t, raises } = await seeded();
    const asked = answered({
      attachments: [{ MatterAttachmentName: "Staff Report (not published)", MatterAttachmentHyperlink: null }, { MatterAttachmentName: "Bill Text", MatterAttachmentHyperlink: BILL }],
      scrape: { [BILL]: DOCUMENT },
    });
    const read = await t.action(internal.firecrawl.readItem, { flyerId: raises });
    expect(read.text?.startsWith("From the attachment “Bill Text”:")).toBe(true);
    expect(asked.firecrawl).toEqual([BILL]);
  });
});
