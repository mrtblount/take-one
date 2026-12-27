import { useQueries, useQuery } from "convex-helpers/react/cache";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import { persisted } from "../lib/persisted";
import { placeOf, type Place } from "./places";
import { byDay, endOf, type RollCall } from "./words";

/** The most roll calls one question may bring back. */
const STRETCH = 30;

const isCode = (value: unknown): value is string => value === "" || (typeof value === "string" && placeOf(value) !== null);
const chosen = persisted<string>("take-one/state", "", isCode);
/** The state whose street this visitor was last on, kept in this browser. */
export const useMyState = (): Place | null => placeOf(chosen.use());
/** Keeps it: whoever opens a street, or one of the poles on it, is on that street until they go to another. */
export function useKeepMyState(place: Place | null | undefined) {
  const code = place?.code;
  useEffect(() => {
    if (code) chosen.set(code);
  }, [code]);
}

export const useSeats = () => useQuery(api.uscongress.states, {});
/** How many people a place has sitting in Congress now. Undefined until it is known. */
export function useMembers(place: Place): number | undefined {
  const seats = useSeats()?.find(({ state }) => state === place.code);
  return seats && seats.senators + seats.representatives;
}
export const useNewest = () => useQuery(api.uscongress.newest, {});
/** The last day either chamber voted. */
export function useNewestDay(): string | undefined {
  const newest = useNewest();
  return [newest?.house?.date, newest?.senate?.date].sort().pop();
}
export const useRollCall = (key: string | undefined) => useQuery(api.uscongress.rollCall, key === undefined ? "skip" : { key });

/**
 * A state's record from the newest back, a stretch at a time. Each stretch begins where the one before it
 * ends, so it can only be asked for once that one is here, and it moves along when a new roll call comes in.
 */
export function useStretches(place: Place | null, wanted: number, from?: number) {
  const [starts, setStarts] = useState<(number | undefined)[]>([from]);
  const state = place?.code;
  const queries = useMemo(
    () =>
      state
        ? Object.fromEntries(
            starts.map((before, i) => [
              `${i}`,
              { query: api.uscongress.pole, args: { state, limit: STRETCH, ...(before === undefined ? {} : { before }) } },
            ]),
          )
        : {},
    [state, starts],
  );
  const answers = useQueries(queries) as Record<string, RollCall[] | undefined | Error>;
  const stretches = starts.map((_, i) => answers[i]);
  const isHere = (stretch: RollCall[] | undefined | Error): stretch is RollCall[] => Array.isArray(stretch);

  const next: (number | undefined)[] = [from];
  for (const stretch of stretches) {
    if (next.length >= wanted || !isHere(stretch) || stretch.length < STRETCH) break;
    next.push(stretch[stretch.length - 1].at);
  }
  if (next.length !== starts.length || next.some((at, i) => at !== starts[i])) {
    // While a stretch is still on its way, the ones after it are left as they are.
    const waiting = stretches.some((stretch) => stretch === undefined);
    if (!waiting || next[0] !== starts[0]) setStarts(next);
  }

  const last = stretches[stretches.length - 1];
  const rollCalls = stretches.filter(isHere).flat();
  return {
    rollCalls,
    here: stretches.length >= wanted ? stretches.every((stretch) => stretch !== undefined) : isHere(last) && last.length < STRETCH,
    /** The record goes back no further than this. */
    ended: isHere(last) && last.length < STRETCH,
    failed: stretches.some((stretch) => stretch instanceof Error),
  };
}

/** One day in Washington: every roll call of it, newest first. Without a day, the newest one there was. */
export function useDay(place: Place | null, day: string | undefined) {
  // A day has never had more than one stretch holds, but if one does, the second is asked for.
  const [stretches, setStretches] = useState(1);
  const { rollCalls, here, ended } = useStretches(place, stretches, day === undefined ? undefined : endOf(day));
  const [first] = byDay(rollCalls);
  const date = day ?? first?.date;
  const overflows = here && !ended && rollCalls.length > 0 && rollCalls[rollCalls.length - 1].date === date;
  if (overflows && stretches < 4) setStretches(stretches + 1);
  return {
    date,
    rollCalls: rollCalls.filter((rollCall) => rollCall.date === date),
    /** The day before this one that had any, for a day that had none. */
    before: first && first.date !== date ? first.date : undefined,
    here: here && !(overflows && stretches < 4),
  };
}
