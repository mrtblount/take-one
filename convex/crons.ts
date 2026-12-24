// The nightly look at each council's calendar.
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// 11:17 UTC is early morning in every city on the street, after a clerk has posted last night's
// meeting, and off the top of the hour, when everybody else's jobs run.
crons.cron("look at each council's calendar", "17 11 * * *", internal.legistar.lookForMeetings, {});

export default crons;
