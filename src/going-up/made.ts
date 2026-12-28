import type { PoleView } from "../../convex/views";
import { count, duration } from "../lib/format";

type Made = PoleView["made"];
type Step = Made[number];

/** The steps of a run, in the words for what is happening while each one runs. */
const DOING: Record<string, string> = {
  listening: "Listening to the recording.",
  reading: "Finding the roll calls.",
  writing: "Writing the flyers.",
  cutting: "Cutting each member’s voice out of the recording.",
};

/** What is going on at the pole during a step, in plain words. */
export const doing = (step: string) => DOING[step] ?? "Working on it.";

/**
 * A step of putting the pole up, which gets a sheet of its own while it runs. What is done once the
 * pole is up (a second speech model hearing each quote again) is in the same log, and gets none.
 */
export const hasSheet = ({ step }: Step) => step in DOING;

/**
 * How the log puts the second hearing: "8 quotes, 1 with a different word", or "5 of 8 quotes, 0 with
 * a different word" while some still wait. The number is of quotes with a word of substance heard
 * differently, which is what a tab marks. The step's name and its words are written in convex/tabs.ts.
 * A log written before marks were weighed says "with a difference", and counted every difference.
 */
const HEARD_AGAIN =
  /^(?:(\d+) of )?(\d+) quotes?, (\d+) with a (difference|different word)$/;
const heardAgain = ({ step, detail }: Step) =>
  step === "hearing again" ? HEARD_AGAIN.exec(detail ?? "") : null;

const NUMBERS = [
  "No",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
];

const seconds = (ms: number) => Math.round(ms / 1000);

/** "8 seconds", "under a second", "2 minutes 10 seconds" */
function took(ms: number): string {
  if (seconds(ms) < 1) return "under a second";
  if (seconds(ms) < 60) return count(seconds(ms), "second");
  if (ms >= 3_600_000) return duration(ms);
  const rest = seconds(ms) % 60;
  return [
    count(Math.floor(seconds(ms) / 60), "minute"),
    rest && count(rest, "second"),
  ]
    .filter(Boolean)
    .join(" ");
}

/** How many decisions the reader found: "10 roll calls, 8 decisions" gives 8. */
export function decisionsIn(made: Made): number | null {
  const detail = made.find(({ step }) => step === "reading")?.detail;
  const found = /(\d+) decisions?/.exec(detail ?? "");
  return found ? Number(found[1]) : null;
}

/** What one finished step did, up to the word "in". Null for a step there is nothing to say about. */
function did({ step, detail }: Step, written: number | null): string | null {
  // A recording that was heard for an earlier run is not heard twice.
  if (step === "listening") return detail === "0" ? null : "Heard";
  if (step === "reading") return "Read";
  if (step === "writing") {
    if (written === null) return "Flyers written";
    return `${NUMBERS[written] ?? written} ${written === 1 ? "flyer" : "flyers"} written`;
  }
  if (step === "cutting") return `${count(Number(detail) || 0, "clip")} cut`;
  const heard = heardAgain({ step, detail, ms: null });
  if (heard) {
    const [, some, all] = heard;
    const quotes = count(Number(all), "quote");
    return `${some ? `${some} of ${quotes}` : quotes} heard again`;
  }
  return null;
}

/** What a step found, said after the time it took: how many of the quotes heard again differ. */
function found(step: Step): string {
  const heard = heardAgain(step);
  if (!heard) return "";
  return `, ${Number(heard[3]) === 0 ? "none" : heard[3]} with a ${heard[4]}`;
}

/** What the person at the pole has in front of them for a step, when the run has said. */
export function atHand(made: Made, i: number): string | null {
  const { step, detail } = made[i];
  if (step === "listening" && detail === "0")
    return "This recording was heard before.";
  if (step === "listening" && detail)
    return `${count(Number(detail), "piece")} of audio.`;
  if (step === "writing") {
    const read = made.find((other) => other.step === "reading")?.detail;
    // "1 answers heard two ways" is one answer.
    return read ? `${read.replace(/\b1 (\w+)s\b/g, "1 $1")}.` : null;
  }
  if (step === "cutting" && detail)
    return `${count(Number(detail), "clip")} to cut.`;
  return null;
}

/**
 * The run in a line: "Heard in 8 seconds. Read in 2. Eight flyers written in 14. 93 clips cut in 6.
 * 5 quotes heard again in 3, 1 with a different word."
 * The word "seconds" is said once and then left out, for as long as every time that follows is in seconds.
 */
export function howItWasMade(made: Made): string {
  const written = decisionsIn(made);
  let saidSeconds = false;
  return made
    .flatMap((step) => {
      const what = step.ms === null ? null : did(step, written);
      if (what === null || step.ms === null) return [];
      const time = took(step.ms);
      const short = saidSeconds ? time.replace(/^(\d+) seconds?$/, "$1") : time;
      saidSeconds = /^\d+ seconds?$/.test(time);
      return [`${what} in ${short}${found(step)}.`];
    })
    .join(" ");
}
