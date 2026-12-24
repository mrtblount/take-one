// The nightly look at each council's calendar.
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// 11:00 UTC is early morning in every city on the street, after a clerk has posted last night's meeting.
crons.cron("look at each council's calendar", "0 11 * * *", internal.legistar.lookForMeetings, {});

export default crons;
