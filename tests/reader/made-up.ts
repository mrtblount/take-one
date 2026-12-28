// A made-up council for testing rules about notes: its members, its agenda, and sentences put
// together the way clerks in the real excerpts speak. None of it is a real meeting.

import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Reading, Word } from "../../convex/reader/index";
import { filesOf } from "./helpers";

export const roster: Member[] = ["Abel", "Boone", "Castro", "Dunn", "Ellis", "Frost"].map((name) => ({ id: name.toLowerCase(), name: `Robin ${name}`, lastName: name }));
export const everyone = roster.map((member) => member.id);

export const agenda: AgendaLine[] = [
  { id: "h4", order: 1, agendaNumber: "4", fileNumber: null, title: "CONSENT CALENDAR", matterType: null },
  { id: "guards", order: 2, agendaNumber: "4.1", fileNumber: "41-0201", title: "A resolution awarding a contract for school crossing guards", matterType: "Resolution" },
  { id: "launch", order: 3, agendaNumber: "4.2", fileNumber: "41-0202", title: "A resolution setting fees for the municipal boat launch", matterType: "Resolution" },
  { id: "alley", order: 4, agendaNumber: "4.3", fileNumber: "41-0203", title: "An ordinance vacating the alley behind Juniper Street", matterType: "Ordinance" },
  { id: "benches", order: 5, agendaNumber: "4.4", fileNumber: "41-0204", title: "A resolution accepting a donation of park benches", matterType: "Resolution" },
  { id: "towing", order: 6, agendaNumber: "4.5", fileNumber: "41-0205", title: "A resolution renewing the contract for vehicle towing", matterType: "Resolution" },
  { id: "h7", order: 7, agendaNumber: "7", fileNumber: null, title: "REGULAR AGENDA", matterType: null },
  { id: "trees", order: 8, agendaNumber: "7.1", fileNumber: "41-0260", title: "An ordinance adopting a tree protection plan", matterType: "Ordinance" },
];

/** Words with made-up timings: one every 400 ms. */
export function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

export const consentRead =
  "We are now moving to item 4, the consent calendar. Item 4.1, a resolution awarding a contract for school crossing guards. Item 4.2, a resolution setting fees for the municipal boat launch. Item 4.3, an ordinance vacating the alley behind Juniper Street. Item 4.4, a resolution accepting a donation of park benches. Item 4.5, a resolution renewing the contract for vehicle towing. Are there any speakers? Seeing none.";
export const motion = "There was a motion by Councilmember Abel, seconded by Councilmember Boone, to approve the consent calendar,";
export const allAye = "Councilmember Abel? Aye. Councilmember Boone? Aye. Councilmember Castro? Aye. Councilmember Dunn? Aye. Councilmember Ellis? Aye. Councilmember Frost? Aye.";
export const castroExcused = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro is excused.");
export const passes = "Motion passes with a vote of 6 ayes.";

/**
 * The consent calendar read out, the motion with `note` in it, the roll call, and what is announced.
 * `after`: what is said between the last answer and the announcement.
 */
export function consent(note: string, calls = allAye, announced = passes, after = ""): { words: Word[]; reading: Reading } {
  const words = say(`${consentRead} ${motion} ${note} ${calls} ${after} ${announced}`);
  return { words, reading: readMeeting(words, roster, agenda) };
}

/** The motion with nothing noted in it. */
export const plainly = "as read.";

/** The file numbers of each decision, in order. */
export const files = (reading: Reading) => reading.decisions.map((decision) => filesOf(decision));

/** The agenda number of a line: "4.2". */
export const numberOf = (lineId: string) => agenda.find((line) => line.id === lineId)?.agendaNumber ?? "";
