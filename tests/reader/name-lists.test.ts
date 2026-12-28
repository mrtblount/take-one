// A note's list of names that was not read whole. "A no on item 4.3 from Councilmembers Boone and
// Quill", where Quill is not on the roster or is what the speech model made of a name, must not be
// read as Boone alone: Quill's vote on that item would then be printed as whatever Quill answered.
// The note names its item, so that item is left blank for everyone.
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import type { Reading } from "../../convex/reader/index";
import { votersOf } from "./helpers";
import { allAye, consent, everyone, files } from "./made-up";

const others = (...away: string[]) => everyone.filter((member) => !away.includes(member));

/** One item blank for everyone, with the note quoted, and the four others as answered. */
function oneItemBlank(reading: Reading, file: string, why: string, quote: string, label: string) {
  expect(reading.unlinked, label).toEqual([]);
  expect(reading.rollCalls[0].exceptions, label).toEqual([]);
  expect(reading.rollCalls[0].partialNotes, label).toHaveLength(1);
  expect(reading.rollCalls[0].partialNotes?.[0].why, label).toBe(why);
  const rest = ["41-0201", "41-0202", "41-0203", "41-0204", "41-0205"].filter((other) => other !== file);
  expect(files(reading), label).toEqual([[file], rest]);
  expect(votersOf(reading.decisions[0], null), label).toEqual(everyone);
  expect(reading.decisions[0].votes[0].blankReason, label).toContain(`“${quote}”`);
  expect(votersOf(reading.decisions[1], "aye"), label).toEqual(everyone);
}

describe("a list of names that goes on to a word the reader does not know", () => {
  it("is not read as the names it does know, after the items", () => {
    const notes: [string, string][] = [
      ["noting a no on item 4.3 from Councilmembers Boone and Quill.", "no on item 4.3 from Councilmembers Boone and Quill"],
      ["noting a no on item 4.3 from Councilmember Boone and Councilmember Zorbit.", "no on item 4.3 from Councilmember Boone and Councilmember Zorbit"],
      ["noting a no on item 4.3 from Council Members Boone and 5.", "no on item 4.3 from Council Members Boone and 5"],
      ["noting a no on item 4.3 from Councilmembers Boone, Quill and Ellis.", "no on item 4.3 from Councilmembers Boone, Quill"],
      ["noting a no on item 4.3 from Councilmember Boone and the Vice Mayor.", "no on item 4.3 from Councilmember Boone and the Vice Mayor"],
      ["noting a no on item 4.3 from the Vice Mayor and Councilmember Boone.", "no on item 4.3 from the Vice Mayor and Councilmember Boone"],
    ];
    for (const [note, quote] of notes) {
      const { reading } = consent(note);
      oneItemBlank(reading, "41-0203", "name-not-read", quote, note);
      expect(reading.rollCalls[0].partialNotes?.[0].named, note).toEqual(["boone"]);
      expect(reading.decisions[0].votes[0].blankReason, note).toMatch(/^A vote of “no” was noted on this item for a list of members, and a name in it could not be read: /);
    }
  });

  it("is not read as the names it does know, before the answer", () => {
    const notes: [string, string][] = [
      ["noting Councilmembers Quill and Ellis voting no on item 4.5.", "Councilmembers Quill and Ellis voting no on item 4.5"],
      ["noting Councilmembers Quill, Ellis and Frost voting no on item 4.5.", "Councilmembers Quill, Ellis and Frost voting no on item 4.5"],
      ["noting Council Members 5, Ellis and Frost voting no on item 4.5.", "Council Members 5, Ellis and Frost voting no on item 4.5"],
      ["noting the Vice Mayor and Councilmember Ellis voting no on item 4.5.", "Vice Mayor and Councilmember Ellis voting no on item 4.5"],
      // The possessive takes one owner. "Ellis and Dunn's no" is two members' no, and one was read.
      ["noting Councilmember Ellis and Dunn's no on item 4.5.", "Councilmember Ellis and Dunn's no on item 4.5"],
      ["noting Councilmembers Quill and Dunn's no on item 4.5.", "Councilmembers Quill and Dunn's no on item 4.5"],
    ];
    for (const [note, quote] of notes) oneItemBlank(consent(note).reading, "41-0205", "name-not-read", quote, note);
  });

  it("is doubted too when a plural title is followed by one name", () => {
    const notes: [string, string, string][] = [
      ["noting a no on item 4.3 from Councilmembers Boone.", "41-0203", "no on item 4.3 from Councilmembers Boone"],
      ["noting Council Members Dunn abstaining on item 4.5.", "41-0205", "Council Members Dunn abstaining on item 4.5"],
      ["noting Councilmembers Abel's nay on item 4.1.", "41-0201", "Councilmembers Abel's nay on item 4.1"],
    ];
    for (const [note, file, quote] of notes) {
      const { reading } = consent(note);
      oneItemBlank(reading, file, "one-name-for-several", quote, note);
      expect(reading.decisions[0].votes[0].blankReason, note).toMatch(/^More than one vote of “(no|abstain)” was noted on this item and one name could be read, so it is not known whose they are: /);
    }
  });

  it("does not let an aye that was noted go the way of the name that was lost", () => {
    // Boone answers no to the calendar and the clerk notes an aye on 4.5 for Boone and somebody else.
    // Passing the note over would print Boone's no on 4.5.
    const calls = allAye.replace("Councilmember Boone? Aye.", "Councilmember Boone? No.");
    const { reading } = consent("noting an aye on item 4.5 from Councilmembers Boone and Quill.", calls, "Motion passes with a vote of 5 ayes, 1 no.");
    expect(files(reading)).toEqual([["41-0205"], ["41-0201", "41-0202", "41-0203", "41-0204"]]);
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(votersOf(reading.decisions[1], "no")).toEqual(["boone"]);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(others("boone"));
  });

  it("does not lend the names it did read to the note after it", () => {
    const { reading } = consent("noting a no on item 4.3 from Councilmembers Boone and Quill and no on item 4.4.");
    expect(reading.rollCalls[0].exceptions).toEqual([]);
    expect(reading.rollCalls[0].partialNotes).toMatchObject([
      { refs: ["4.3"], why: "name-not-read" },
      { refs: ["4.4"], why: "no-name" },
    ]);
    expect(files(reading)).toEqual([["41-0203"], ["41-0204"], ["41-0201", "41-0202", "41-0205"]]);
    expect(reading.decisions.flatMap((decision) => votersOf(decision, "no"))).toEqual([]);
  });

  it("stops the whole roll call when its list of items runs on as well", () => {
    // A name that was not read and a list of items that goes on: the doubt has neither a member nor
    // an item to rest on.
    const { reading } = consent("noting Councilmembers Quill and Ellis voting no on item 4.5 and the one after it.");
    expect(reading.decisions).toEqual([]);
    expect(reading.unlinked).toEqual([0]);
    expect(reading.rollCalls[0].unreadNotes?.length).toBeGreaterThan(0);
    expect(reading.rollCalls[0].problems.some((problem) => problem.includes("nothing narrower than the whole roll call is safe to leave out"))).toBe(true);
  });

  it("costs the member, and nobody else, when the name is read and only the list of items runs on", () => {
    // In the first, item 4.4 is named as the end of a run the reader does not follow: nothing is stated about it.
    const cases: [string, string[]][] = [
      ["noting Councilmember Ellis's no on items 4.2 through 4.4.", ["41-0201", "41-0203", "41-0205"]],
      ["noting Councilmember Ellis voting no on item 4.2 as well as the towing contract.", ["41-0201", "41-0203", "41-0204", "41-0205"]],
    ];
    for (const [note, rest] of cases) {
      const { reading } = consent(note);
      expect(reading.unlinked, note).toEqual([]);
      expect(reading.rollCalls[0].unreadNotes, note).toBeUndefined();
      // The item that was read carries the noted vote; on every other item Ellis is blank.
      expect(files(reading), note).toEqual([["41-0202"], rest]);
      expect(votersOf(reading.decisions[0], "no"), note).toEqual(["ellis"]);
      expect(votersOf(reading.decisions[0], "aye"), note).toEqual(everyone.filter((id) => id !== "ellis"));
      expect(votersOf(reading.decisions[1], null), note).toEqual(["ellis"]);
      expect(votersOf(reading.decisions[1], "aye"), note).toEqual(everyone.filter((id) => id !== "ellis"));
      expect(reading.decisions[1].votes.find((vote) => vote.memberId === "ellis")?.blankReason, note).toMatch(/^A vote of “no” was noted for this member on items that could not all be read/);
    }
  });
});

describe("a list of names that is whole", () => {
  it("is read as before", () => {
    const notes: [string, Record<string, string[]>][] = [
      ["noting a no on item 4.3 from Councilmembers Boone and Ellis.", { "41-0203": ["boone", "ellis"] }],
      ["noting a no on item 4.3 from Councilmembers Boone, Dunn and Ellis.", { "41-0203": ["boone", "dunn", "ellis"] }],
      ["noting a no on item 4.3 from Councilmember Boone and Councilmember Ellis.", { "41-0203": ["boone", "ellis"] }],
      ["noting a no on item 4.3 from Councilmember Boone and a no on item 4.4 from Councilmember Dunn.", { "41-0203": ["boone"], "41-0204": ["dunn"] }],
      ["noting a no on item 4.3 from Councilmember Boone, with Councilmember Dunn voting no on item 4.4.", { "41-0203": ["boone"], "41-0204": ["dunn"] }],
      ["noting a no on item 4.3 from Councilmember Boone and also Councilmember Dunn's no on item 4.4.", { "41-0203": ["boone"], "41-0204": ["dunn"] }],
      ["noting Councilmember Boone voting no on item 4.3 and Councilmember Dunn's no on item 4.4.", { "41-0203": ["boone"], "41-0204": ["dunn"] }],
      ["noting Councilmembers Boone and Ellis voting no on item 4.3.", { "41-0203": ["boone", "ellis"] }],
      ["and Councilmember Ellis voting no on item 4.5.", { "41-0205": ["ellis"] }],
      ["noting Vice Mayor Castro's no on item 4.1.", { "41-0201": ["castro"] }],
    ];
    for (const [note, noes] of notes) {
      const { reading } = consent(note);
      expect(reading.unlinked, note).toEqual([]);
      expect(reading.rollCalls[0].partialNotes, note).toBeUndefined();
      expect(reading.rollCalls[0].unreadNotes, note).toBeUndefined();
      for (const [file, members] of Object.entries(noes)) {
        const decision = reading.decisions.find((candidate) => candidate.items.some((item) => item.fileNumber === file));
        expect(decision && votersOf(decision, "no"), note).toEqual(members);
        expect(decision && votersOf(decision, "aye"), note).toEqual(others(...members));
      }
      const rest = reading.decisions[reading.decisions.length - 1];
      expect(votersOf(rest, "aye"), note).toEqual(everyone);
    }
  });

  it("does not take in the member the next note is about", () => {
    // "…from Councilmember Boone and Councilmember Dunn's noes on item 4.4": Dunn's noes are on 4.4.
    // Read into the list before them, Dunn would be given a no on 4.3.
    const { reading } = consent("noting a no on item 4.3 from Councilmember Boone and Councilmember Dunn's noes on item 4.4.");
    expect(reading.rollCalls[0].exceptions.map((exception) => [exception.memberId, exception.answer, exception.refs])).toEqual([["boone", "no", ["4.3"]]]);
    expect(reading.rollCalls[0].partialNotes).toMatchObject([{ refs: ["4.4"], why: "one-name-for-several", named: ["dunn"] }]);
    expect(files(reading)).toEqual([["41-0203"], ["41-0204"], ["41-0201", "41-0202", "41-0205"]]);
    const [alley, benches, rest] = reading.decisions;
    expect(votersOf(alley, "no")).toEqual(["boone"]);
    expect(votersOf(alley, "aye")).toEqual(others("boone"));
    expect(votersOf(benches, null)).toEqual(everyone);
    expect(votersOf(rest, "aye")).toEqual(everyone);
  });
});

describe("a member's own words against a half-read note that names them", () => {
  it("are not printed when the note gives that member another vote", () => {
    // The clerk: abstentions on 4.2 from Boone (and somebody not read). Boone: "No on 4.2."
    const calls = allAye.replace("Councilmember Boone? Aye.", "Councilmember Boone? No on 4.2, aye on the rest.");
    const { reading } = consent("noting abstentions on item 4.2 from Councilmember Boone.", calls);
    expect(files(reading)).toEqual([["41-0202"], ["41-0201", "41-0203", "41-0204", "41-0205"]]);
    expect(votersOf(reading.decisions[0], null)).toEqual(everyone);
    expect(votersOf(reading.decisions[1], "aye")).toEqual(everyone);
  });

  it("are printed when the note says the same of that member", () => {
    const calls = allAye.replace("Councilmember Boone? Aye.", "Councilmember Boone? No on 4.2, aye on the rest.");
    const { reading } = consent("noting nos on item 4.2 from Councilmember Boone.", calls);
    expect(votersOf(reading.decisions[0], "no")).toEqual(["boone"]);
    expect(votersOf(reading.decisions[0], null)).toEqual(others("boone"));
  });
});
