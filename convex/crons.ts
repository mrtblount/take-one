// The nightly look at each council's calendar, and the hourly look for new votes in Congress.
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// 11:17 UTC is early morning in every city on the street, after a clerk has posted last night's
// meeting, and off the top of the hour, when everybody else's jobs run.
crons.cron("look at each council's calendar", "17 11 * * *", internal.legistar.lookForMeetings, {});

// Both chambers publish a roll call within minutes of the vote, at any hour they sit. 23 past is off the
// top of the hour. The hook does nothing when a look is still under way.
crons.cron("look for new votes in Congress", "23 * * * *", internal.uscongress.hourly, {});

export default crons;
