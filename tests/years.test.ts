import { describe, expect, it } from "vitest";
import { monthsOf, yearsOf } from "../src/time/years";

const days = (...dates: string[]) => dates.map((date) => ({ date }));
const LIST = days("2027-01-11", "2027-01-04", "2026-12-21", "2026-12-14", "2026-11-30", "2025-12-22");

describe("the meetings on a pole, by year and month", () => {
  it("puts each in its month, and each month in its year, newest first", () => {
    expect(yearsOf(LIST).map(({ year, count, months }) => [year, count, months.map(({ name, of }) => [name, of.map(({ date }) => date.slice(8))])])).toEqual([
      ["2027", 2, [["January", ["11", "04"]]]],
      ["2026", 3, [["December", ["21", "14"]], ["November", ["30"]]]],
      ["2025", 1, [["December", ["22"]]]],
    ]);
  });

  it("does not take one December for another", () => {
    expect(yearsOf(days("2026-12-01", "2025-12-30")).map(({ count }) => count)).toEqual([1, 1]);
  });

  it("keeps every meeting, each one once", () => {
    expect(yearsOf(LIST).flatMap(({ months }) => months.flatMap(({ of }) => of))).toEqual(LIST);
    expect(yearsOf(LIST).reduce((sum, { count }) => sum + count, 0)).toBe(LIST.length);
  });

  it("says the year once, where it changes", () => {
    expect(monthsOf(LIST).map(({ name }) => name)).toEqual(["January 2027", "December 2026", "November", "December 2025"]);
  });

  it("is nothing for a pole with nothing on it", () => {
    expect(yearsOf([])).toEqual([]);
    expect(monthsOf([])).toEqual([]);
  });
});
