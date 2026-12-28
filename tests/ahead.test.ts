import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endOf } from "../src/congress/words";
import { HELD, WAIT, askAhead, shownFirstAt, whenHere, type Asks } from "../src/data/ahead";

const asked = (pathname: string) => shownFirstAt(pathname).map(({ query, args }) => [getFunctionName(query), args]);

describe("what a page shows first", () => {
  it("is the meeting, on a council's pole", () => {
    expect(asked("/pole/denver-13100")).toEqual([["poles:pole", { key: "denver-13100" }]]);
  });

  it("is that day's roll calls in Washington, or the newest when no day is named", () => {
    expect(asked("/congress/co")).toEqual([["uscongress:pole", { state: "CO", limit: 30 }]]);
    expect(asked("/congress/co/2026-12-21")).toEqual([["uscongress:pole", { state: "CO", limit: 30, before: endOf("2026-12-21") }]]);
  });

  it("is nothing where the page is drawn at once, or the address is not one", () => {
    for (const pathname of ["/", "/state/co", "/how", "/votes/denver", "/tab/abc", "/congress/co/votes", "/congress/zz", "/congress/co/someday", "/congress/co/house-2026-383/neguse"])
      expect(asked(pathname)).toEqual([]);
  });
});

/** A backend that answers when it is told to, and counts who is still asking. */
function backend() {
  const answers = new Map<string, unknown>();
  const listeners = new Map<string, Set<() => void>>();
  const asks: Asks = {
    watchQuery: (query, args) => {
      const key = JSON.stringify([getFunctionName(query), args]);
      return {
        localQueryResult: () => {
          const answer = answers.get(key);
          if (answer instanceof Error) throw answer;
          return answer;
        },
        onUpdate: (callback) => {
          const set = listeners.get(key) ?? new Set();
          listeners.set(key, set.add(callback));
          return () => set.delete(callback);
        },
      };
    },
  };
  return {
    asks,
    answer: (pathname: string, answer: unknown) => {
      for (const { query, args } of shownFirstAt(pathname)) {
        const key = JSON.stringify([getFunctionName(query), args]);
        answers.set(key, answer);
        listeners.get(key)?.forEach((callback) => callback());
      }
    },
    asking: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

describe("waiting for it before a move", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  /** Whether a wait is over, after everything that was already due has run. */
  const settled = async (wait: Promise<null>) => {
    let over = false;
    void wait.then(() => (over = true));
    await vi.advanceTimersByTimeAsync(0);
    return over;
  };

  it("is over at once when it is all here already", async () => {
    const { asks, answer } = backend();
    answer("/pole/denver-13100", { flyers: [] });
    expect(await settled(whenHere(asks, shownFirstAt("/pole/denver-13100")))).toBe(true);
  });

  it("is over at once for a page that asks for nothing", async () => {
    expect(await settled(whenHere(backend().asks, shownFirstAt("/state/co")))).toBe(true);
  });

  it("is over when the answer comes, and not before", async () => {
    const { asks, answer } = backend();
    const wait = whenHere(asks, shownFirstAt("/pole/denver-13100"));
    await vi.advanceTimersByTimeAsync(140);
    expect(await settled(wait)).toBe(false);
    answer("/pole/denver-13100", { flyers: [] });
    expect(await settled(wait)).toBe(true);
  });

  it("takes a pole that does not exist, or an error, for an answer", async () => {
    const { asks, answer } = backend();
    const none = whenHere(asks, shownFirstAt("/pole/nowhere-1"));
    answer("/pole/nowhere-1", null);
    expect(await settled(none)).toBe(true);
    const broken = whenHere(asks, shownFirstAt("/pole/broken-1"));
    answer("/pole/broken-1", new Error("no"));
    expect(await settled(broken)).toBe(true);
  });

  it("gives up at the limit, so that a slow line still moves", async () => {
    const { asks } = backend();
    const wait = whenHere(asks, shownFirstAt("/pole/denver-13100"));
    await vi.advanceTimersByTimeAsync(WAIT - 1);
    expect(await settled(wait)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await settled(wait)).toBe(true);
    expect(WAIT).toBeLessThanOrEqual(1000);
  });

  it("is over when whoever wanted it goes somewhere else", async () => {
    const { asks } = backend();
    const elsewhere = new AbortController();
    const wait = whenHere(asks, shownFirstAt("/pole/denver-13100"), { signal: elsewhere.signal });
    expect(await settled(wait)).toBe(false);
    elsewhere.abort();
    expect(await settled(wait)).toBe(true);
  });

  it("goes on asking after it is over, for the page that wanted it, and then lets go", async () => {
    const { asks, answer, asking } = backend();
    const wait = whenHere(asks, shownFirstAt("/pole/denver-13100"));
    answer("/pole/denver-13100", { flyers: [] });
    expect(await settled(wait)).toBe(true);
    expect(asking()).toBe(1);
    await vi.advanceTimersByTimeAsync(HELD);
    expect(asking()).toBe(0);
  });

  it("asks ahead without waiting, and only where there is something to ask", async () => {
    const { asks, asking } = backend();
    askAhead(asks, "/state/co");
    expect(asking()).toBe(0);
    askAhead(asks, "/pole/denver-13100");
    askAhead(asks, "/congress/co/2026-12-20");
    expect(asking()).toBe(2);
    await vi.advanceTimersByTimeAsync(HELD);
    expect(asking()).toBe(0);
  });
});
