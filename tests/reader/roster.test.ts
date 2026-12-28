// Who is seated on a given day (convex/reader/roster.ts): the function, and the days in data/cities.json
// held against the clerks' own rolls of the meetings on disk.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { dayOf, memberForClerkName, normaliseClerkRecord, rosterOn, seatedOn } from "../../convex/reader/index";
import type { ClerkItem, ClerkVote, Member } from "../../convex/reader/index";
import { repoRoot } from "./helpers";

describe("the day in a date", () => {
  it("is read from a day and from a day with a time after it", () => {
    expect(dayOf("2026-11-16")).toBe("2026-11-16");
    expect(dayOf("2026-11-16T00:00:00")).toBe("2026-11-16");
  });

  it("is null when there is none", () => {
    for (const none of ["", "soon", "11/16/2026", null, undefined]) expect(dayOf(none)).toBeNull();
  });
});

describe("whether a member is seated on a day", () => {
  it("counts the first day and the last day as seated", () => {
    const term = { from: "2031-03-10", until: "2031-09-08" };
    expect(seatedOn(term, "2031-03-09")).toBe(false);
    expect(seatedOn(term, "2031-03-10")).toBe(true);
    expect(seatedOn(term, "2031-06-01")).toBe(true);
    expect(seatedOn(term, "2031-09-08")).toBe(true);
    expect(seatedOn(term, "2031-09-09")).toBe(false);
  });

  it("takes no first day as seated since before the list begins, and no last day as still seated", () => {
    expect(seatedOn({ until: "2031-09-08" }, "2019-01-01")).toBe(true);
    expect(seatedOn({ until: "2031-09-08" }, "2031-09-09")).toBe(false);
    expect(seatedOn({ from: "2031-03-10" }, "2099-01-01")).toBe(true);
    expect(seatedOn({ from: "2031-03-10" }, "2031-03-09")).toBe(false);
    expect(seatedOn({}, "2031-03-09")).toBe(true);
  });

  it("reads the day out of a date with a time", () => {
    expect(seatedOn({ from: "2031-03-10" }, "2031-03-10T00:00:00")).toBe(true);
    expect(seatedOn({ until: "2031-03-10" }, "2031-03-10T19:30:00")).toBe(true);
  });

  it("reads a date with no day in it as today: only the members still seated", () => {
    expect(seatedOn({ until: "2031-09-08" }, "")).toBe(false);
    expect(seatedOn({ from: "2031-03-10" }, undefined)).toBe(true);
    expect(seatedOn({}, null)).toBe(true);
  });
});

describe("the roster of a day", () => {
  const council = {
    members: [
      { id: "abel", name: "Robin Abel", lastName: "Abel" },
      { id: "boone", name: "Robin Boone", lastName: "Boone", until: "2031-03-10" },
      { id: "castro", name: "Robin Castro", lastName: "Castro", from: "2031-06-02" },
      { id: "dunn", name: "Robin Dunn", lastName: "Dunn" },
    ],
  };
  const ids = (date: string | undefined) => rosterOn(council, date).map((member) => member.id);

  it("is the members seated that day, in the order the council lists them", () => {
    expect(ids("2031-02-03")).toEqual(["abel", "boone", "dunn"]);
    expect(ids("2031-03-10")).toEqual(["abel", "boone", "dunn"]);
    expect(ids("2031-06-02")).toEqual(["abel", "castro", "dunn"]);
  });

  it("has a seat standing empty between a member's last day and the next member's first", () => {
    expect(ids("2031-04-07")).toEqual(["abel", "dunn"]);
  });

  it("is today's members when the date has no day in it", () => {
    expect(ids(undefined)).toEqual(["abel", "castro", "dunn"]);
  });

  it("hands back the members themselves, with everything they carry", () => {
    expect(rosterOn(council, "2031-02-03")[1]).toBe(council.members[1]);
  });
});

// The councils' own lists. The days in them were learned from who appears in each clerk's roll.
type Council = { slug: string; seats: number; members: Member[] };
const citiesPath = resolve(repoRoot, "data/cities.json");
const councils = existsSync(citiesPath) ? (JSON.parse(readFileSync(citiesPath, "utf8")) as Council[]) : [];
const lastNames = (slug: string, date: string) => {
  const council = councils.find((candidate) => candidate.slug === slug);
  return council ? rosterOn(council, date).map((member) => member.lastName) : [];
};

describe.skipIf(councils.length === 0)("the councils' lists, by day", () => {
  it("Denver: Parady to 3 August 2026, an empty seat, Mejía from 30 November 2026", () => {
    expect(lastNames("denver", "2026-08-03")).toHaveLength(13);
    expect(lastNames("denver", "2026-08-03")).toContain("Parady");
    expect(lastNames("denver", "2026-08-10")).toHaveLength(12);
    expect(lastNames("denver", "2026-11-23")).toHaveLength(12);
    expect(lastNames("denver", "2026-11-23")).not.toContain("Mejía");
    expect(lastNames("denver", "2026-11-30")).toHaveLength(13);
    expect(lastNames("denver", "2026-11-30")).toContain("Mejía");
    expect(lastNames("denver", "2026-11-30")).not.toContain("Parady");
  });

  it("Pittsburgh: Kail-Smith to 29 December 2025, Salinetro from 5 January 2026, nine all along", () => {
    expect(lastNames("pittsburgh", "2025-12-29")).toHaveLength(9);
    expect(lastNames("pittsburgh", "2025-12-29")).toContain("Kail-Smith");
    expect(lastNames("pittsburgh", "2025-12-29")).not.toContain("Salinetro");
    expect(lastNames("pittsburgh", "2026-01-05")).toHaveLength(9);
    expect(lastNames("pittsburgh", "2026-01-05")).toContain("Salinetro");
  });

  it("Oakland: eight with Bas and Kaplan in March 2025, seven in April, Jenkins then Wang in May", () => {
    expect(lastNames("oakland", "2025-03-18")).toEqual(["Bas", "Brown", "Fife", "Gallo", "Houston", "Kaplan", "Ramachandran", "Unger"]);
    expect(lastNames("oakland", "2025-04-14")).toEqual(["Brown", "Fife", "Gallo", "Houston", "Kaplan", "Ramachandran", "Unger"]);
    expect(lastNames("oakland", "2025-05-14")).toEqual(["Brown", "Fife", "Gallo", "Houston", "Jenkins", "Ramachandran", "Unger"]);
    expect(lastNames("oakland", "2025-05-28")).toEqual(["Brown", "Fife", "Gallo", "Houston", "Jenkins", "Ramachandran", "Unger", "Wang"]);
  });

  it("today, every council has as many members as seats", () => {
    for (const council of councils) expect(rosterOn(council, undefined), council.slug).toHaveLength(council.seats);
  });
});

// Every meeting that is studied (the list in eval/local.ts): the roster of its day against the names in the
// clerk's roll of that meeting. Names only. How anybody voted is not looked at. Records that happen to lie
// in the folder and are not on that list are left alone: they belong to meetings that are scored and never
// opened, and a test must not read them.
const officialDir = resolve(repoRoot, "data/official");
const studied = existsSync(resolve(repoRoot, "eval/local.ts"))
  ? [...readFileSync(resolve(repoRoot, "eval/local.ts"), "utf8").matchAll(/^\s+"([a-z]+-\d+)",$/gm)].map((match) => match[1])
  : [];
const keys = existsSync(officialDir)
  ? readdirSync(officialDir)
      .filter((file) => /^[a-z]+-\d+\.json$/.test(file))
      .map((file) => file.replace(/\.json$/, ""))
      .filter((key) => studied.includes(key))
  : [];

describe.skipIf(councils.length === 0 || keys.length === 0)("the roster of each meeting's day, against the clerk's roll of that meeting", () => {
  it("is the same people: nobody in the roll is missing from the roster, and nobody on the roster is missing from the roll", () => {
    expect(keys.length).toBeGreaterThan(30);
    for (const key of keys) {
      const council = councils.find((candidate) => key.startsWith(`${candidate.slug}-`));
      if (!council) continue;
      const record = JSON.parse(readFileSync(resolve(officialDir, `${key}.json`), "utf8")) as {
        event?: { EventDate?: string | null };
        items: ClerkItem[];
        votesByEventItemId: Record<string, ClerkVote[] | undefined>;
      };
      const roster = rosterOn(council, record.event?.EventDate);
      const rows = normaliseClerkRecord(record.items, record.votesByEventItemId, roster);
      // Somebody in the clerk's roll whom the roster of that day does not have.
      // (A member of the day whose recorded value is one the scorer does not know, such as "NO VOTE", is listed
      // with the strangers too. That is a value to learn, not somebody missing from the roster.)
      const strangers = [...new Set(rows.flatMap((row) => (row.strangers ?? []).map((stranger) => stranger.name)))].filter((name) => memberForClerkName(name, roster) === null);
      expect(strangers, `${key}: in the clerk's roll and not on the roster of ${record.event?.EventDate}`).toEqual([]);
      // Somebody on the roster of that day who is in none of the clerk's rolls of the meeting.
      const inARoll = new Set(rows.flatMap((row) => row.votes.map((vote) => vote.memberId)));
      const unseen = roster.filter((member) => !inARoll.has(member.id)).map((member) => member.id);
      expect(unseen, `${key}: on the roster of ${record.event?.EventDate} and in no roll of the meeting`).toEqual([]);
    }
  });
});
