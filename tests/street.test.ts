import { describe, expect, it } from "vitest";
import type { PoleSummary, Stage } from "../convex/views";
import { few, meetingsOf, townsOn, type Town } from "../src/data/towns";

const CITIES = {
  denver: { slug: "denver", name: "Denver", state: "CO" },
  pittsburgh: { slug: "pittsburgh", name: "Pittsburgh", state: "PA" },
  oakland: { slug: "oakland", name: "Oakland", state: "CA" },
  portlandOr: { slug: "portland-or", name: "Portland", state: "OR" },
  portlandMe: { slug: "portland-me", name: "Portland", state: "ME" },
};

function met(city: keyof typeof CITIES, date: string, stage: Stage = "posted"): PoleSummary {
  const flyers = stage === "posted" ? 8 : 0;
  return { key: `${city} ${date}`, city: CITIES[city], date, title: "City Council", durationMs: 3_445_000, stage, flyers, tabs: flyers * 13, torn: 0, lead: null };
}

/** A street in a few words: each city's pole, then what is under it, then what is going up on it. */
const inShort = (towns: Town[]) => towns.map(({ city, pole, earlier, goingUp }) => [city.slug, pole.date, earlier.map(({ date }) => date), goingUp.map(({ date }) => date)]);

describe("one pole per city", () => {
  // The four meetings that are up on 2026-12-25, in the order the backend sends them.
  const street = [met("denver", "2026-12-21"), met("pittsburgh", "2026-12-17"), met("denver", "2026-12-14"), met("oakland", "2026-12-01")];

  it("gives a city with two meetings one pole, with the later meeting on it", () => {
    expect(inShort(townsOn(street))).toEqual([
      ["denver", "2026-12-21", ["2026-12-14"], []],
      ["pittsburgh", "2026-12-17", [], []],
      ["oakland", "2026-12-01", [], []],
    ]);
  });

  it("puts the city with the latest meeting first, however many meetings the others have had", () => {
    const later = [met("oakland", "2027-01-05"), ...street];
    expect(townsOn(later).map(({ city }) => city.name)).toEqual(["Oakland", "Denver", "Pittsburgh"]);
  });

  it("does not depend on the order the meetings come in, and leaves that order alone", () => {
    const shuffled = [street[2], street[3], street[0], street[1]];
    const before = [...shuffled];
    expect(townsOn(shuffled)).toEqual(townsOn(street));
    expect(shuffled).toEqual(before);
  });

  it("keeps every meeting, each one once", () => {
    const all = [...street, met("oakland", "2026-12-15", "cutting")];
    const keys = townsOn(all).flatMap((town) => meetingsOf(town).map(({ key }) => key));
    expect(keys.sort()).toEqual(all.map(({ key }) => key).sort());
  });

  it("does not take two cities with one name for the same place", () => {
    expect(townsOn([met("portlandOr", "2026-12-16"), met("portlandMe", "2026-12-07")])).toHaveLength(2);
  });

  it("has no poles on an empty street", () => {
    expect(townsOn([])).toEqual([]);
  });
});

describe("a pole that is going up", () => {
  it("stays off the top of the pole until it is finished, and is named as going up", () => {
    const street = [met("denver", "2026-12-21"), met("denver", "2026-12-14"), met("denver", "2027-01-04", "cutting")];
    expect(inShort(townsOn(street))).toEqual([["denver", "2026-12-21", ["2026-12-14"], ["2027-01-04"]]]);
  });

  it("is the city's pole when nothing of that city's is up yet", () => {
    expect(inShort(townsOn([met("oakland", "2026-12-15", "listening")]))).toEqual([["oakland", "2026-12-15", [], []]]);
  });

  it("does not move its city ahead of the ones with a finished pole", () => {
    const street = [met("denver", "2026-12-14"), met("pittsburgh", "2026-12-08"), met("oakland", "2026-12-15", "reading")];
    expect(townsOn(street).map(({ city }) => city.name)).toEqual(["Denver", "Pittsburgh", "Oakland"]);
  });

  it("can be an older meeting, which is never taken for one that is already up", () => {
    const street = [met("denver", "2026-12-21"), met("denver", "2026-12-07", "writing")];
    expect(inShort(townsOn(street))).toEqual([["denver", "2026-12-21", [], ["2026-12-07"]]]);
  });
});

describe("as much as there is room for", () => {
  it("shows a whole list that fits", () => {
    expect(few([1, 2, 3], 3)).toEqual([[1, 2, 3], []]);
    expect(few([], 3)).toEqual([[], []]);
  });

  it("gives up one place to say how many more there are, so never says it of just one", () => {
    expect(few([1, 2, 3, 4], 3)).toEqual([[1, 2], [3, 4]]);
    expect(few([1, 2, 3, 4, 5, 6], 3)).toEqual([[1, 2], [3, 4, 5, 6]]);
  });
});
