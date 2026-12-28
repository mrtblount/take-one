// A roll call whose result is announced as the consent calendar's is the calendar's vote.
//
// In one council meeting the clerk broke off her own motion: "So on the consent calendar moved by
// Councilmember— I forgot her. Too many pages. Councilmember Fife, seconded by Councilmember Brown,
// noting … and the amendment read for item 5.15." The words taken as the roll call's own begin at the
// nearest sentence that states a motion, and that sentence has no "consent calendar" in it. The roll
// call was tied to the one item it still names, and eighteen of the calendar's nineteen decisions
// were lost. Its result was "Consent calendar passes with a vote of 7 ayes, 1 no."
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { Reading } from "../../convex/reader/index";
import { filesOf, votersOf } from "./helpers";
import { agenda, allAye, consentRead, everyone, roster, say } from "./made-up";

const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
const calendar = ["41-0201", "41-0202", "41-0203", "41-0204", "41-0205"];
// The motion begins, breaks off, and is taken up again with the member's name.
const brokenOff = "So on the consent calendar moved by Councilmember— I forgot her. Too many pages. Councilmember Abel, seconded by Councilmember Boone,";
const castroNo = allAye.replace("Councilmember Castro? Aye.", "Councilmember Castro? No.");
const onTheCalendar = (reading: Reading) => reading.decisions.filter((decision) => filesOf(decision).some((file) => calendar.includes(file)));

describe("a motion on the consent calendar that the clerk breaks off and takes up again", () => {
  it("is the calendar's vote when the result is announced as the calendar's", () => {
    const reading = read(`${consentRead} ${brokenOff} noting the amendment read for item 4.5. ${castroNo} Consent calendar passes with a vote of 5 ayes, 1 no, Castro.`);
    // It was tied to item 4.5 alone, the one number its words still name.
    expect(onTheCalendar(reading).map(filesOf)).toEqual([calendar]);
    const decision = onTheCalendar(reading)[0];
    expect(decision).toMatchObject({ kind: "together", motion: "passage", result: "passed", announcedAyes: 5, announcedNoes: 1 });
    expect(votersOf(decision, "no")).toEqual(["castro"]);
    expect(votersOf(decision, "aye")).toEqual(everyone.filter((id) => id !== "castro"));
  });

  it("carries the votes the motion notes on single items", () => {
    const reading = read(`${consentRead} ${brokenOff} noting Councilmember Dunn's no on item 4.2, and the amendment read for item 4.5. ${allAye} The consent calendar is approved with 6 ayes.`);
    const launch = reading.decisions.find((decision) => filesOf(decision).includes("41-0202"));
    expect(launch ? votersOf(launch, "no") : []).toEqual(["dunn"]);
    expect(onTheCalendar(reading).flatMap(filesOf).sort()).toEqual(calendar);
  });

  it("is not, when the result names no calendar", () => {
    // "Motion passes": nothing says what passed, and the roll call's own words name one item.
    const reading = read(`${consentRead} ${brokenOff} noting the amendment read for item 4.5. ${allAye} Motion passes with a vote of 6 ayes.`);
    expect(onTheCalendar(reading).map(filesOf)).toEqual([["41-0205"]]);
  });

  it("is not, when the calendar is only where something is taken from", () => {
    // The result is said of a motion to pull an item, and the calendar is not what passed.
    const reading = read(`${consentRead} There was a motion by Councilmember Abel, seconded by Councilmember Boone, on item 4.5. ${allAye} The motion to pull it from the consent calendar passes with 6 ayes.`);
    expect(onTheCalendar(reading).map(filesOf)).toEqual([["41-0205"]]);
  });
});
