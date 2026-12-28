// Read one meeting's transcript and print what the reader found: every roll call and every decision.
// Also writes the decisions in the shape the scorer takes.
//
//   npx tsx scripts/read-meeting.ts <meetingKey> [--out file]
//
// Reads data/transcripts/<meetingKey>.words.json, data/agenda/<meetingKey>.json and data/cities.json.
// Without --out the decisions are written to data/decisions/<meetingKey>.json.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { outcomeWord, readMeeting, rosterOn, toExport } from "../convex/reader/index";
import type { AgendaLine, Decision, Member, Reading, RollCall, Word } from "../convex/reader/types";

type City = { slug: string; name: string; members: Member[] };

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value));
  return `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

function shorten(text: string, length: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= length ? clean : `…${clean.slice(clean.length - length)}`;
}

function callsLine(rollCall: RollCall, roster: Member[]): string {
  const nameOf = (memberId: string | null) => (memberId === null ? "?" : (roster.find((member) => member.id === memberId)?.lastName ?? memberId));
  return rollCall.calls
    .map((call) => {
      const who = call.memberId === null ? `“${call.calledAs}”?` : call.calledAs && call.matchedBy === "name" ? nameOf(call.memberId) : `${nameOf(call.memberId)} (“${call.calledAs}”, by order)`;
      const answer = call.answer === null ? (call.heard ? `unclear “${call.heard}”` : "no answer") : `${call.answer}${call.settledBy === "count" ? " (by count)" : ""}`;
      const exceptions = call.exceptions.map((exception) => `${exception.answer} on ${exception.refs.join(", ")}`).join("; ");
      return `${who}: ${answer}${exceptions ? ` [${exceptions}]` : ""}`;
    })
    .join(" · ");
}

function decisionLines(decision: Decision, agenda: Map<string, AgendaLine>, roster: Member[]): string[] {
  const lines: string[] = [];
  const files = decision.items.map((item) => item.fileNumber ?? agenda.get(item.lineId)?.title.slice(0, 30) ?? item.lineId);
  const how = [...new Set(decision.items.map((item) => item.how))].join(", ");
  const tally = decision.tally;
  const tallyText = [`${tally.ayes} aye`, `${tally.noes} no`, tally.abstain ? `${tally.abstain} abstain` : "", tally.excused ? `${tally.excused} excused` : "", tally.absent ? `${tally.absent} absent` : "", tally.blank ? `${tally.blank} blank` : ""].filter(Boolean).join(", ");
  const announced = [decision.announcedAyes !== null ? `${decision.announcedAyes} ayes` : "", decision.announcedNoes !== null ? `${decision.announcedNoes} noes` : ""].filter(Boolean).join(", ");
  const check = decision.checks.matchesAnnouncement === null ? "no count to check" : decision.checks.matchesAnnouncement ? "matches the count" : "does NOT match the count";
  lines.push(`    ${decision.kind} · ${decision.motion} · ${files.length} item${files.length === 1 ? "" : "s"} by ${how}: ${files.slice(0, 8).join(", ")}${files.length > 8 ? `, … (${files.length})` : ""}`);
  lines.push(`      ${outcomeWord(decision) ?? "no result read"}${decision.resultWords ? ` (“${decision.resultWords}”)` : ""} · tally ${tallyText} · announced ${announced || "nothing"} · ${check}`);
  const nameOf = (memberId: string) => roster.find((member) => member.id === memberId)?.lastName ?? memberId;
  const special = decision.votes.filter((vote) => vote.vote !== "aye" || vote.settledBy !== "heard");
  for (const vote of special) {
    if (vote.vote === null) lines.push(`      ${nameOf(vote.memberId)}: BLANK. ${vote.blankReason ?? ""}`);
    else lines.push(`      ${nameOf(vote.memberId)}: ${vote.vote}${vote.settledBy && vote.settledBy !== "heard" ? ` (${vote.settledBy})` : ""}`);
  }
  return lines;
}

function summary(meetingKey: string, reading: Reading, agenda: AgendaLine[], roster: Member[]): string {
  const byId = new Map(agenda.map((line) => [line.id, line]));
  const lines: string[] = [`${meetingKey}: ${reading.rollCalls.length} roll calls, ${reading.decisions.length} decisions, ${reading.unlinked.length} vote roll calls not tied to an agenda line`];
  for (const rollCall of reading.rollCalls) {
    lines.push("");
    lines.push(`#${rollCall.index} ${rollCall.kind} at ${clock(rollCall.span.startMs)}${reading.unlinked.includes(rollCall.index) ? " · UNLINKED" : ""}`);
    lines.push(`  lead: ${shorten(rollCall.leadText, 200)}`);
    lines.push(`  ${callsLine(rollCall, roster)}`);
    if (rollCall.notCalled.length > 0) lines.push(`  not called: ${rollCall.notCalled.join(", ")}`);
    lines.push(`  announced: ${rollCall.announcement ? shorten(rollCall.announcement.text, 160) : "nothing heard"}`);
    const when = (from: number) => (from >= rollCall.span.to ? " (after the roll call)" : "");
    for (const exception of rollCall.exceptions) lines.push(`  noted by the clerk${when(exception.evidence.from)}: ${exception.memberId} ${exception.answer} on ${exception.refs.join(", ")}`);
    for (const note of rollCall.partialNotes ?? []) lines.push(`  noted by the clerk${when(note.evidence.from)}, and whose is not settled: ${note.answer} on ${note.refs.join(", ")}`);
    for (const decision of reading.decisions.filter((candidate) => candidate.rollCall === rollCall.index)) {
      for (const line of decisionLines(decision, byId, roster)) lines.push(line);
    }
    for (const problem of rollCall.problems) lines.push(`  ! ${problem}`);
  }
  return lines.join("\n");
}

function main(argv: string[]): number {
  const outFlag = argv.indexOf("--out");
  const outArg = outFlag >= 0 ? argv[outFlag + 1] : undefined;
  const meetingKey = argv.find((arg, index) => !arg.startsWith("--") && index !== outFlag + 1);
  if (!meetingKey || (outFlag >= 0 && !outArg)) {
    console.error("usage: npx tsx scripts/read-meeting.ts <meetingKey> [--out file]");
    return 2;
  }
  const { words } = JSON.parse(readFileSync(resolve(root, "data/transcripts", `${meetingKey}.words.json`), "utf8")) as { words: Word[] };
  const { lines: agenda, date } = JSON.parse(readFileSync(resolve(root, "data/agenda", `${meetingKey}.json`), "utf8")) as { lines: AgendaLine[]; date?: string };
  const cities = JSON.parse(readFileSync(resolve(root, "data/cities.json"), "utf8")) as City[];
  const city = cities.find((candidate) => meetingKey.startsWith(`${candidate.slug}-`));
  if (!city) {
    console.error(`No city in data/cities.json matches ${meetingKey}.`);
    return 2;
  }
  // The members seated on the meeting's day (convex/reader/roster.ts), as the pipeline hands them to the reader.
  const roster = rosterOn(city, date);
  const reading = readMeeting(words, roster, agenda);
  console.log(summary(meetingKey, reading, agenda, roster));
  const outFile = outArg ? resolve(process.cwd(), outArg) : resolve(root, "data/decisions", `${meetingKey}.json`);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, `${JSON.stringify(toExport(meetingKey, reading), null, 1)}\n`);
  console.log(`\ndecisions written to ${outFile}`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
