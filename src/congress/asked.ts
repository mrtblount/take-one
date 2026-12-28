// How a state's record is asked for. Apart from the hooks that ask (data.ts), so that a move to Washington
// can ask the same question ahead of itself (src/data/ahead.ts).
import { api } from "../../convex/_generated/api";

/** The most roll calls one question may bring back. */
export const STRETCH = 30;

/** One stretch of a state's roll calls, newest first: all of them, or the ones before a moment. */
export const stretchOf = (state: string, before?: number) => ({
  query: api.uscongress.pole,
  args: { state, limit: STRETCH, ...(before === undefined ? {} : { before }) },
});
