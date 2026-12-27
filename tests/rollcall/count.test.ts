import { describe, expect, it } from "vitest";
import { addsUp, namesAddUp, tally, voteOf } from "../../convex/rollcall/count";

describe("counting the members' votes against the file's own totals", () => {
  it("stores each chamber's words the same way, and keeps any other word as printed", () => {
    expect(["Yea", "Aye", "Nay", "No", "Present", "Not Voting"].map(voteOf)).toEqual(["yea", "yea", "nay", "nay", "present", "not-voting"]);
    expect(voteOf(" Jeffries ")).toBe("Jeffries");
    expect(voteOf("Guilty")).toBe("Guilty");
  });

  it("adds up when every total matches", () => {
    const votes = ["yea", "yea", "nay", "present", "not-voting"];
    expect(tally(votes)).toEqual({ yeas: 2, nays: 1, present: 1, notVoting: 1, other: 0 });
    expect(addsUp(votes, { yeas: 2, nays: 1, present: 1, notVoting: 1 })).toBe(true);
  });

  it("does not add up when one vote is missing, moved, or is a word the totals have no place for", () => {
    expect(addsUp(["yea", "nay"], { yeas: 2, nays: 1, present: 0, notVoting: 0 })).toBe(false);
    expect(addsUp(["yea", "yea", "nay"], { yeas: 1, nays: 2, present: 0, notVoting: 0 })).toBe(false);
    expect(addsUp(["yea", "Jeffries"], { yeas: 2, nays: 0, present: 0, notVoting: 0 })).toBe(false);
  });

  it("counts the Senate's other printed forms where the Senate counts them, and still keeps the word", () => {
    // These forms are from the Senate's files of earlier years. None was printed in 2026.
    const trial = ["Guilty", "Guilty", "Not Guilty"].map(voteOf);
    expect(trial).toEqual(["Guilty", "Guilty", "Not Guilty"]);
    expect(addsUp(trial, { yeas: 2, nays: 1, present: 0, notVoting: 0 })).toBe(true);
    expect(addsUp(["yea", voteOf("Present, Giving Live Pair")], { yeas: 1, nays: 0, present: 1, notVoting: 0 })).toBe(true);
  });

  it("checks a vote by name against the total printed for each name", () => {
    const printed = [
      { name: "Johnson (LA)", votes: 2 },
      { name: "Jeffries", votes: 1 },
      { name: "Present", votes: 1 },
      { name: "Not Voting", votes: 0 },
    ];
    expect(namesAddUp(["Johnson (LA)", "Jeffries", "Johnson (LA)", "present"], printed)).toBe(true);
    expect(namesAddUp(["Johnson (LA)", "Jeffries", "present"], printed)).toBe(false);
    expect(namesAddUp(["Johnson (LA)", "Johnson (LA)", "Jeffries", "present", "Emmer"], printed)).toBe(false);
    expect(namesAddUp([], [])).toBe(false);
  });
});
