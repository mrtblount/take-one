import type { Rulebook } from "./types";

/** Stands in for the rules the backend runs, until they are read from it. */
export const rulebook: Rulebook = {
  description:
    "Every flyer lives by these rules. Code runs them, and nothing skips a step.",
  states: [
    { kind: "drafted", description: "Written, and not yet checked.", count: 0 },
    { kind: "held", description: "Off the pole, with the reasons.", count: 0 },
    {
      kind: "checked",
      description: "Every check passed. Ready to go up.",
      count: 0,
    },
    { kind: "posted", description: "On the pole, with its tabs.", count: 1 },
    {
      kind: "flagged",
      description: "Still on the pole, and marked.",
      count: 0,
    },
    { kind: "withdrawn", description: "Taken down for good.", count: 0 },
  ],
  transitions: [
    {
      from: "drafted",
      to: "checked",
      event: "pass",
      by: "server",
      description: "Every check passed.",
      whyNot: null,
    },
    {
      from: "drafted",
      to: "held",
      event: "hold",
      by: "server",
      description: "A check failed, so it stays off the pole with the reasons.",
      whyNot: null,
    },
    {
      from: "held",
      to: "drafted",
      event: "rewrite",
      by: "server",
      description:
        "Its words are written again, and it goes back through every check.",
      whyNot: null,
    },
    {
      from: "checked",
      to: "posted",
      event: "post",
      by: "server",
      description: "Stapled to the pole.",
      whyNot: "Not every tab has its audio cut from the recording yet.",
    },
    {
      from: "posted",
      to: "flagged",
      event: "flag",
      by: "reader",
      description:
        "A reader says something on it is wrong. It is marked, and the checks run again.",
      whyNot: null,
    },
    {
      from: "flagged",
      to: "posted",
      event: "stand",
      by: "server",
      description: "Someone looked, and the flyer stands.",
      whyNot: null,
    },
    {
      from: "flagged",
      to: "withdrawn",
      event: "withdraw",
      by: "server",
      description: "Someone looked, and the reader was right. It comes down.",
      whyNot: null,
    },
    {
      from: "flagged",
      to: "held",
      event: "hold",
      by: "server",
      description: "A check now fails. It comes down.",
      whyNot: null,
    },
  ],
};
