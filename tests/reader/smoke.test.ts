import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("development transcripts", () => {
  it("are present and word-timed", () => {
    for (const key of ["denver-13100", "denver-13112", "pittsburgh-12187", "oakland-9622"]) {
      const { words } = JSON.parse(readFileSync(`data/transcripts/${key}.words.json`, "utf8")) as {
        words: { w: string; s: number; e: number }[];
      };
      expect(words.length).toBeGreaterThan(5000);
      expect(words[10].e).toBeGreaterThanOrEqual(words[10].s);
    }
  });
});
