import { describe, expect, it } from "vitest";
import { billUrl, measureOf, plainText, readBill } from "../../convex/rollcall/bill";
import { fixture } from "./helpers";

const URL = "https://www.govinfo.gov/bulkdata/BILLSTATUS/119/hr/BILLSTATUS-119hr6504.xml";

describe("a bill, read from its status file", () => {
  const xml = fixture("BILLSTATUS-119hr6504.xml");
  const bill = readBill(xml, "119-hr-6504", URL);

  it("takes the bill's own title, not the title of a related bill listed in the same file", () => {
    // The file lists three related bills first, and the first is "Consolidated Appropriations Act, 2026".
    expect(xml.indexOf("<title>Consolidated Appropriations Act, 2026</title>")).toBeLessThan(xml.indexOf("<title>An act to treat amounts"));
    expect(bill.title).toBe("An act to treat amounts received as a result of the Texas Smokehouse Creek Fire and the Texas Windy Deuce Fire as qualified wildfire relief payments.");
    expect(bill).toMatchObject({ key: "119-hr-6504", congress: 119, type: "hr", number: 6504, sourceUrl: URL });
  });

  it("takes the bill's own latest action, not an amendment's or a related bill's", () => {
    expect(xml.match(/<latestAction>/g)).toHaveLength(6);
    expect(bill.latestAction).toEqual({
      date: "2026-12-21",
      text: "On motion that the House suspend the rules and agree to the Senate amendments Failed by the Yeas and Nays: (2/3 required): 182 - 150 (Roll no. 383).",
    });
  });

  it("reads the policy area and the subjects", () => {
    expect(bill.policyArea).toBe("Foreign Trade and International Finance");
    expect(bill.subjects).toEqual(["Caribbean area", "Haiti", "Tariffs"]);
  });

  it("keeps the newest summary as plain text, with the date of the version it describes", () => {
    expect(bill.summaryAsOf).toBe("2025-12-30");
    const lines = bill.summary!.split("\n");
    expect(lines[0]).toBe("Haiti Economic Lift Program Extension Act");
    expect(lines[1].startsWith("This bill extends through December 31, 2028, the special duty-free rules")).toBe(true);
    expect(lines).toHaveLength(4);
    expect(bill.summary).not.toMatch(/[<>]|&nbsp;|\u00a0/);
    expect(bill.summary).toContain("directs the President to proclaim such modifications to the Harmonized Tariff Schedule");
  });

  it("can be found by the name people know it by, which is not its official title", () => {
    expect(bill.title).not.toContain("Haiti");
    expect(bill.searchText).toContain("Haiti Economic Lift Program Extension Act");
    expect(bill.searchText.startsWith("H.R. 6504")).toBe(true);
    expect(bill.searchText.length).toBeLessThanOrEqual(4001);
  });

  it("refuses a file that is about another bill, or is not a bill's status at all", () => {
    expect(() => readBill(xml, "119-hr-6505", URL)).toThrow("The file for 119-hr-6505 is about 119-hr-6504.");
    expect(() => readBill("<html>Not found</html>", "119-hr-6504", URL)).toThrow("not a bill's status");
    expect(() => readBill(xml.replace(/<title>An act to treat[^<]*<\/title>\s*<titles>/, "<titles>"), "119-hr-6504", URL)).toThrow("has no title");
  });

  it("picks the summary of the latest version when there are several, and cuts a very long one", () => {
    const earlier = `<summary><versionCode>00</versionCode><actionDate>2025-12-09</actionDate><actionDesc>Introduced in House</actionDesc><updateDate>2026-06-01T00:00:00Z</updateDate><text><![CDATA[<p>The first version.</p>]]></text></summary>`;
    const later = `<summary><versionCode>53</versionCode><actionDate>2026-01-12</actionDate><actionDesc>Passed House</actionDesc><updateDate>2026-01-20T00:00:00Z</updateDate><text><![CDATA[<p>${"As passed. ".repeat(300)}</p>]]></text></summary>`;
    const withEarlier = readBill(xml.replace("<summaries>", `<summaries>${earlier}`), "119-hr-6504", URL);
    expect(withEarlier.summaryAsOf).toBe("2025-12-30");
    const withLater = readBill(xml.replace("<summaries>", `<summaries>${later}${earlier}`), "119-hr-6504", URL);
    expect(withLater.summaryAsOf).toBe("2026-01-12");
    expect(withLater.summary!.length).toBeLessThanOrEqual(1501);
    expect(withLater.summary!.endsWith("…")).toBe(true);
    const without = readBill(xml.replace(/<summaries>[\s\S]*<\/summaries>/, ""), "119-hr-6504", URL);
    expect([without.summary, without.summaryAsOf]).toEqual([null, null]);
  });
});

describe("how a measure is named", () => {
  it("reads the way either chamber prints it, and writes it one way", () => {
    expect(measureOf("H R 6504", 119)).toEqual({ measure: "H.R. 6504", billKey: "119-hr-6504" });
    expect(measureOf("H.R. 6938", 119)).toEqual({ measure: "H.R. 6938", billKey: "119-hr-6938" });
    expect(measureOf("H RES 977", 119)).toEqual({ measure: "H.Res. 977", billKey: "119-hres-977" });
    expect(measureOf("H J RES 142", 119)).toEqual({ measure: "H.J.Res. 142", billKey: "119-hjres-142" });
    expect(measureOf("H. J. Res. 142", 119)).toEqual({ measure: "H.J.Res. 142", billKey: "119-hjres-142" });
    expect(measureOf("H CON RES 68", 119)).toEqual({ measure: "H.Con.Res. 68", billKey: "119-hconres-68" });
    expect(measureOf("S 1383", 119)).toEqual({ measure: "S. 1383", billKey: "119-s-1383" });
    expect(measureOf("S. 2", 119)).toEqual({ measure: "S. 2", billKey: "119-s-2" });
    expect(measureOf("S.J.Res. 98", 119)).toEqual({ measure: "S.J.Res. 98", billKey: "119-sjres-98" });
    expect(measureOf("S CON RES 33", 119)).toEqual({ measure: "S.Con.Res. 33", billKey: "119-sconres-33" });
    expect(measureOf("S.Res. 690", 120)).toEqual({ measure: "S.Res. 690", billKey: "120-sres-690" });
  });

  it("says no to words that name no bill", () => {
    for (const printed of ["QUORUM", "ADJOURN", "JOURNAL", "PN12-1", "PN1425", "S.Amdt. 4272", "Treaty Doc. 118-1", ""]) expect(measureOf(printed, 119)).toBeNull();
  });

  it("knows where a bill's file is", () => {
    expect(billUrl("119-hr-6504")).toBe(URL);
    expect(billUrl("119-sconres-33")).toBe("https://www.govinfo.gov/bulkdata/BILLSTATUS/119/sconres/BILLSTATUS-119sconres33.xml");
    expect(billUrl("119-pn-12")).toBeNull();
    expect(billUrl("nonsense")).toBeNull();
  });
});

describe("a summary as plain text", () => {
  it("drops the tags and keeps one line per paragraph or list item", () => {
    expect(plainText("<p><strong>A Short Title</strong></p><p>This bill does&nbsp;two things:</p><ul><li>one &amp; only,</li> <li>two&#8212;last.</li></ul>")).toBe(
      "A Short Title\nThis bill does two things:\none & only,\ntwo—last.",
    );
    expect(plainText("")).toBe("");
  });
});
