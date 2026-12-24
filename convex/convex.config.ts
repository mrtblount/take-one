import { defineApp } from "convex/server";
import stateMachines from "@convex-dev/state-machines/convex.config.js";

const app = defineApp();

// Keeps each motion's history and runs the loop that delivers timers (a motion with no second dies).
app.use(stateMachines);

export default app;
