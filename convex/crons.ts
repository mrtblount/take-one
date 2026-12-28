// The nightly look at each council's calendar, and the hourly look for new votes in Congress.
//
// Both are switched off since 2026-12-28, so nothing on this deployment runs unless somebody starts it.
// The Congress record stands as it was that day. To start them again: set RUNNING to true, put "every
// hour" back in the words that now give that date (CongressPole.tsx, mcp.ts, mcp/congress.ts, the
// READMEs), and deploy. The hourly look fetches what it missed of the current year's votes; after the
// tenth of January it no longer looks at last year's (rollcall/clock.ts).
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const RUNNING: boolean = false;

const crons = cronJobs();

if (RUNNING) {
  // 11:17 UTC is early morning in every city on the street, after a clerk has posted last night's
  // meeting, and off the top of the hour, when everybody else's jobs run.
  crons.cron("look at each council's calendar", "17 11 * * *", internal.legistar.lookForMeetings, {});

  // Both chambers publish a roll call within minutes of the vote, at any hour they sit. 23 past is off the
  // top of the hour. The hook does nothing when a look is still under way.
  crons.cron("look for new votes in Congress", "23 * * * *", internal.uscongress.hourly, {});
}

export default crons;
