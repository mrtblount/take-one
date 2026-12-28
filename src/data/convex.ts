import { ConvexReactClient } from "convex/react";

/** The one line to the backend. The pages ask through it (hooks.ts), and so does the router, ahead of a move. */
export const convex = new ConvexReactClient(
  import.meta.env.VITE_CONVEX_URL as string,
  // A heartbeat on its way as somebody leaves is not something to stop them over.
  { unsavedChangesWarning: false },
);
