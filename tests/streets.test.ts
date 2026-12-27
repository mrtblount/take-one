import { describe, expect, it } from "vitest";
import type { PoleSummary } from "../convex/views";
import { placeOf, type Place } from "../src/congress/places";
import { townsOn } from "../src/data/towns";
import { howTheyVoted, idOf, inSight, named, placeOfTown, polesOn, signOf, standsAt, statesWithTowns, streetOf, townsIn, whose } from "../src/street/street";

const at = (code: string) => placeOf(code) as Place;

function met(name: string, state: string, date: string): PoleSummary {
  const slug = name.toLowerCase();
  return { key: `${slug} ${date}`, city: { slug, name, state }, date, title: "City Council", durationMs: 3_445_000, stage: "posted", flyers: 8, tabs: 104, torn: 0, lead: null };
}

// Denver met last, so it comes first in the towns. On the street it stands where its name puts it.
const towns = townsOn([
  met("Denver", "CO", "2026-12-21"),
  met("Pittsburgh", "PA", "2026-12-17"),
  met("Boulder", "co", "2026-12-15"),
  met("Aurora", "CO", "2026-12-01"),
  met("Oakland", "CA", "2026-12-01"),
  met("Nowhere", "ZZ", "2026-12-01"),
]);
const ids = (code: string) => polesOn(at(code), towns).map(idOf);

describe("a state's street", () => {
  it("has its towns from A to Z, then its legislature, then Washington", () => {
    expect(ids("CO")).toEqual(["aurora", "boulder", "denver", "legislature", "congress"]);
    expect(ids("PA")).toEqual(["pittsburgh", "legislature", "congress"]);
  });

  it("has Washington on it even where no town has a pole", () => {
    expect(ids("WY")).toEqual(["legislature", "congress"]);
  });

  it("has no state legislature where there is no state", () => {
    expect(ids("DC")).toEqual(["congress"]);
  });

  it("knows where on it a pole stands", () => {
    const poles = polesOn(at("CO"), towns);
    expect(["aurora", "denver", "congress", "pittsburgh", undefined].map((id) => standsAt(poles, id))).toEqual([0, 2, 4, -1, -1]);
  });

  it("has an address in small letters", () => {
    expect(streetOf(at("CO"))).toBe("/state/co");
  });
});

describe("the poles in sight", () => {
  const poles = (code: string, here?: string) => polesOn(at(code), towns).filter((pole) => idOf(pole) !== here);
  const seen = (code: string, here?: string) => inSight(poles(code, here), 2).map((some) => some.map(idOf));

  it("are all of them when they fit", () => {
    expect(seen("PA", "pittsburgh")).toEqual([["legislature", "congress"], []]);
    expect(seen("PA", "congress")).toEqual([["pittsburgh", "legislature"], []]);
  });

  it("leave out the bare one first", () => {
    expect(seen("PA")).toEqual([["pittsburgh", "congress"], []]);
  });

  it("are the first ones along the street, with the rest further on", () => {
    expect(seen("CO", "boulder")).toEqual([["aurora", "denver"], ["congress"]]);
  });
});

describe("the states that have a town", () => {
  it("come by name, each with its own towns and nobody else's", () => {
    expect(statesWithTowns(towns).map(({ place, towns: of }) => [place.name, of.map(({ city }) => city.name)])).toEqual([
      ["California", ["Oakland"]],
      ["Colorado", ["Aurora", "Boulder", "Denver"]],
      ["Pennsylvania", ["Pittsburgh"]],
    ]);
  });

  it("are none when nothing is up", () => {
    expect(statesWithTowns([])).toEqual([]);
  });

  it("are found from the town, however its state is typed", () => {
    expect(towns.map((town) => placeOfTown(town)?.code)).toEqual(["CO", "PA", "CO", "CO", "CA", undefined]);
  });
});

describe("the words for a street", () => {
  it("says whose it is", () => {
    expect([signOf(at("CO")), signOf(at("DC")), whose(at("DC")), whose(at("VI"))]).toEqual([
      "Colorado’s",
      "District of Columbia’s",
      "the District of Columbia’s",
      "the U.S. Virgin Islands’",
    ]);
  });

  it("says how many members voted, once that is known", () => {
    expect([10, 1, undefined].map((members) => howTheyVoted(at("CO"), members))).toEqual([
      "How Colorado’s 10 members voted",
      "How Colorado’s one member voted",
      "How Colorado voted",
    ]);
  });

  it("names the towns in a sentence", () => {
    expect([named(townsIn(at("PA"), towns)), named(townsIn(at("CO"), towns))]).toEqual(["Pittsburgh", "Aurora, Boulder, and Denver"]);
  });
});
