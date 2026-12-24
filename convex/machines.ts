// Every state machine in the app, checked together when the app loads.
import { defineMachines, type Machines } from "@convex-dev/state-machines";
import { components, internal } from "./_generated/api";
import { motion } from "./motion";
import schema from "./schema";

export const machines: Machines<typeof schema> = defineMachines(schema, [motion], {
  component: components.stateMachines,
  functions: internal.machines,
});

// The functions the library calls back: deliver an event, find the timers that are due, deliver them.
export const {
  deliverEvent,
  findDueTimers,
  deliverDueTimers,
  listFailingTimers,
  retryFailingTimers,
  wakeTimerLoop,
  pruneHistory,
} = machines.defineFunctions();
