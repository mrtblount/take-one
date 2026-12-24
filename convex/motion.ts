// The life of a motion, written as rules. The rules are data: the diagram is drawn from them,
// and a move the rules refuse comes back with the sentence that says why.
import { defineMachine } from "@convex-dev/state-machines";
import { v } from "convex/values";
import schema from "./schema";

/** How long a motion waits for a second before it dies. */
export const SECOND_WITHIN_MS = 30_000;

export const motion = defineMachine(
  schema,
  {
    name: "motion",
    table: "motions",
    description: "A motion, from the moment a member moves it to the moment the assembly decides it.",
    callers: {
      member: "Only a member can do that.",
      chair: "Only the chair can do that.",
    },
    events: {
      member: { MOVE: {}, SECOND: { by: v.string() }, WITHDRAW: {} },
      chair: { STATE: {}, PUT: {}, ANNOUNCE: { ayes: v.number(), noes: v.number() } },
    },
    guards: {
      notTheMover: "A member cannot second their own motion.",
      hasSecond: "The motion has not been seconded. Someone other than the mover says “Second” first.",
      isStated: "The chair states the question before it is debated or put to a vote.",
      notYetStated: "Once the chair has stated the question it belongs to the assembly, and the mover needs permission to withdraw it.",
      carries: "A majority of the votes cast is needed.",
    },
    states: {
      start: {
        on: { MOVE: { to: "moved", effect: "move", description: "A member moves that the assembly do something." } },
      },
      moved: {
        description: "Moved, and waiting for another member to second it.",
        timers: {
          NO_SECOND: { at: "secondBy", after: SECOND_WITHIN_MS, description: "Nobody seconded it in time." },
        },
        on: {
          NO_SECOND: { to: "died", description: "With no second, the motion is not considered." },
          SECOND: { to: "seconded", guard: "notTheMover", effect: "second", description: "Another member seconds it." },
          WITHDRAW: { to: "withdrawn", description: "The mover takes it back before it is stated." },
          STATE: { guard: "hasSecond", description: "Out of order: there is no second yet." },
          PUT: { guard: "hasSecond", description: "Out of order: there is no second yet." },
        },
      },
      seconded: {
        description: "Seconded, and waiting for the chair to state the question.",
        on: {
          STATE: { to: "open", effect: "state", description: "The chair states the question. It now belongs to the assembly." },
          WITHDRAW: { to: "withdrawn", description: "The mover takes it back before it is stated." },
          PUT: { guard: "isStated", description: "Out of order: the question has not been stated." },
        },
      },
      open: {
        description: "Stated by the chair and open to debate.",
        on: {
          PUT: { to: "voting", effect: "put", description: "Debate has ended and the chair puts the question to a vote." },
          WITHDRAW: { guard: "notYetStated", description: "Out of order without the assembly's permission." },
        },
      },
      voting: {
        description: "The chair has put the question and members are voting.",
        on: {
          ANNOUNCE: [
            { to: "adopted", guard: "carries", effect: "adopt", description: "The ayes have it. The motion is adopted." },
            { to: "lost", effect: "lose", description: "The noes have it, or the vote is tied. The motion is lost." },
          ],
        },
      },
      adopted: { description: "Adopted by the assembly." },
      lost: { description: "Lost." },
      died: { description: "Never seconded, so never considered." },
      withdrawn: { description: "Withdrawn by the mover." },
    },
  },
  {
    // The real app checks the caller's seat and role here.
    callers: { member: () => true, chair: () => true },
    guards: {
      notTheMover: (_ctx, { row, event }) => event.type !== "SECOND" || event.by !== row.mover,
      hasSecond: () => false,
      isStated: () => false,
      notYetStated: () => false,
      carries: (_ctx, { event }) => event.type === "ANNOUNCE" && event.ayes > event.noes,
    },
    effects: {
      move: async () => ({ kind: "moved" as const }),
      second: async (_ctx, { event }) => ({ kind: "seconded" as const, seconder: event.type === "SECOND" ? event.by : "" }),
      state: async (_ctx, { state }) => ({ kind: "open" as const, seconder: state.kind === "seconded" ? state.seconder : "" }),
      put: async (_ctx, { state }) => ({ kind: "voting" as const, seconder: state.kind === "open" ? state.seconder : "" }),
      adopt: async (_ctx, { event }) => ({
        kind: "adopted" as const,
        ayes: event.type === "ANNOUNCE" ? event.ayes : 0,
        noes: event.type === "ANNOUNCE" ? event.noes : 0,
      }),
      lose: async (_ctx, { event }) => ({
        kind: "lost" as const,
        ayes: event.type === "ANNOUNCE" ? event.ayes : 0,
        noes: event.type === "ANNOUNCE" ? event.noes : 0,
      }),
    },
  },
);
