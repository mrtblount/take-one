// Every state machine in the app, checked together when the app loads.
import { defineMachines, type Machines } from "@convex-dev/state-machines";
import { components, internal } from "./_generated/api";
import { flyer } from "./flyers";
import schema from "./schema";

export const machines: Machines<typeof schema> = defineMachines(schema, [flyer], {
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
