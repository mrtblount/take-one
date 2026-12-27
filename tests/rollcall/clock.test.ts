import { describe, expect, it } from "vitest";
import { congressOf, easternDay, easternToUtc, isoDay, monthOf, seriesToWatch, sessionOf, yearOf } from "../../convex/rollcall/clock";

const utc = (text: string) => Date.parse(text);

describe("Eastern time, worked out by rule", () => {
  it("is five hours behind UTC in winter and four in summer", () => {
    // House roll call 383: 21-Dec-2026, 16:41.
    expect(easternToUtc({ year: 2026, month: 12, day: 21 }, 16, 41)).toBe(utc("2026-12-21T21:41:00Z"));
    // Senate vote 105: April 23, 2026, 03:22 AM.
    expect(easternToUtc({ year: 2026, month: 4, day: 23 }, 3, 22)).toBe(utc("2026-04-23T07:22:00Z"));
  });

  it("changes on the second Sunday of March and the first Sunday of November", () => {
    // In 2026 those are March 8 and November 1.
    expect(easternToUtc({ year: 2026, month: 3, day: 8 }, 1, 59)).toBe(utc("2026-03-08T06:59:00Z"));
    expect(easternToUtc({ year: 2026, month: 3, day: 8 }, 3, 0)).toBe(utc("2026-03-08T07:00:00Z"));
    expect(easternToUtc({ year: 2026, month: 3, day: 7 }, 23, 0)).toBe(utc("2026-03-08T04:00:00Z"));
    expect(easternToUtc({ year: 2026, month: 10, day: 31 }, 23, 0)).toBe(utc("2026-11-01T03:00:00Z"));
    expect(easternToUtc({ year: 2026, month: 11, day: 1 }, 2, 0)).toBe(utc("2026-11-01T07:00:00Z"));
    // 2027: March 14 and November 7.
    expect(easternToUtc({ year: 2027, month: 3, day: 13 }, 12, 0)).toBe(utc("2027-03-13T17:00:00Z"));
    expect(easternToUtc({ year: 2027, month: 3, day: 14 }, 12, 0)).toBe(utc("2027-03-14T16:00:00Z"));
    expect(easternToUtc({ year: 2027, month: 11, day: 7 }, 12, 0)).toBe(utc("2027-11-07T17:00:00Z"));
  });

  it("uses the older rule for years before 2007", () => {
    // 2006: the first Sunday of April (the 2nd) to the last Sunday of October (the 29th).
    expect(easternToUtc({ year: 2006, month: 3, day: 15 }, 12, 0)).toBe(utc("2006-03-15T17:00:00Z"));
    expect(easternToUtc({ year: 2006, month: 4, day: 2 }, 12, 0)).toBe(utc("2006-04-02T16:00:00Z"));
    expect(easternToUtc({ year: 2006, month: 10, day: 28 }, 12, 0)).toBe(utc("2006-10-28T16:00:00Z"));
    expect(easternToUtc({ year: 2006, month: 10, day: 29 }, 12, 0)).toBe(utc("2006-10-29T17:00:00Z"));
  });

  it("gives the date in Washington at a moment", () => {
    expect(easternDay(utc("2027-01-01T03:00:00Z"))).toEqual({ year: 2026, month: 12, day: 31 });
    expect(easternDay(utc("2027-01-01T05:00:00Z"))).toEqual({ year: 2027, month: 1, day: 1 });
    expect(easternDay(utc("2026-07-04T03:59:00Z"))).toEqual({ year: 2026, month: 7, day: 3 });
    expect(easternDay(utc("2026-07-04T04:00:00Z"))).toEqual({ year: 2026, month: 7, day: 4 });
    expect(isoDay({ year: 2026, month: 1, day: 6 })).toBe("2026-01-06");
  });

  it("goes there and back for every hour of a year", () => {
    for (let at = utc("2026-01-01T05:00:00Z"); at < utc("2027-01-01T05:00:00Z"); at += 3_600_000) {
      const day = easternDay(at);
      const hours = Array.from({ length: 24 }, (_, hour) => easternToUtc(day, hour, 0));
      // One of the 24 hours of that day in Washington is this moment, except the hour that happens twice in November.
      if (!hours.includes(at)) expect(at).toBe(utc("2026-11-01T06:00:00Z"));
    }
  });
});

describe("Congresses, sessions and which lists to watch", () => {
  it("numbers Congresses from 1789, two years each", () => {
    expect([congressOf(2025), sessionOf(2025)]).toEqual([119, 1]);
    expect([congressOf(2026), sessionOf(2026)]).toEqual([119, 2]);
    expect([congressOf(2027), sessionOf(2027)]).toEqual([120, 1]);
    expect(yearOf(119, 2)).toBe(2026);
    expect(yearOf(120, 1)).toBe(2027);
    expect(monthOf("Dec")).toBe(12);
    expect(monthOf("January")).toBe(1);
    expect(monthOf("Smarch")).toBe(0);
  });

  it("watches this year's lists, and last year's too for the first ten days of January", () => {
    const years = (text: string) => seriesToWatch(utc(text)).map((series) => `${series.chamber} ${series.year}`);
    expect(years("2026-12-27T12:00:00Z")).toEqual(["house 2026", "senate 2026"]);
    expect(years("2027-01-05T12:00:00Z")).toEqual(["house 2026", "senate 2026", "house 2027", "senate 2027"]);
    expect(years("2027-01-11T12:00:00Z")).toEqual(["house 2027", "senate 2027"]);
    // Three in the morning UTC on New Year's Day is still December 31 in Washington.
    expect(years("2027-01-01T03:00:00Z")).toEqual(["house 2026", "senate 2026"]);
  });
});
