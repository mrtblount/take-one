// App code imports its mutation builders from here, not from ./_generated/server.
// These builders give a `ctx.db` that cannot write a machine's state behind the rules' back.
import { machines } from "./machines";

export const { mutation, internalMutation, internalQuery } = machines;
