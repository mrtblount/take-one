// A vote that puts an item off to another day.
//
// "There is a motion by …, seconded by …, to continue this item to the January 5th council meeting",
// and the motion passes 6 to 1. That is a vote on the item, and the clerk records it as one, with the
// action "Continued". It was once stated as the item passing 6 to 1, which is false. Read as a plain
// procedural step it was true and could lose its row in the clerk's record, because the pairing sets
// procedural steps aside. So the decision says what the motion did to the item (`putOff`), whatever
// shows it says that word and never "passed" (`outcomeWord`), and the pairing gives it the clerk's row
// of that kind and no other (match.test.ts).
//
// The council, its members, its agenda and every sentence here are made up.

import { describe, expect, it } from "vitest";
import { outcomeWord, readMeeting, toExport } from "../../convex/reader/index";
import { putOffBy } from "../../convex/reader/link";
import type { Reading } from "../../convex/reader/index";
import { votersOf } from "./helpers";
import { agenda, allAye, everyone, roster, say } from "./made-up";

const takenUp = "We are now on item 7.1, an ordinance adopting a tree protection plan. Are there any speakers on this item? Seeing none.";
const oneNo = allAye.replace("Councilmember Frost? Aye.", "Councilmember Frost? No.");
const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
const trees = (reading: Reading) => reading.decisions.filter((decision) => decision.items.some((item) => item.fileNumber === "41-0260"));

describe("a motion to continue, schedule, postpone or refer the item", () => {
  it("is a vote on the item, stated as what it did and never as the item passing", () => {
    const reading = read(`${takenUp} There is a motion by Councilmember Abel, seconded by Councilmember Boone, to continue this item to the January 5th council meeting. ${oneNo} Motion passes with a vote of 5 ayes, 1 no.`);
    expect(reading.unlinked).toEqual([]);
    const [decision] = trees(reading);
    expect(trees(reading)).toHaveLength(1);
    expect(decision).toMatchObject({ kind: "decision", motion: "procedural", putOff: "continued", result: "passed", announcedAyes: 5, announcedNoes: 1 });
    expect(outcomeWord(decision)).toBe("continued");
    // The members' votes on that motion.
    expect(votersOf(decision, "no")).toEqual(["frost"]);
    expect(votersOf(decision, "aye")).toEqual(everyone.filter((id) => id !== "frost"));
    // The word goes out with the decision, for the pairing with the clerk's record.
    expect(toExport("made-up", reading).decisions[0]).toMatchObject({ motion: "procedural", putOff: "continued", result: "passed", fileNumbers: ["41-0260"] });
  });

  it("takes its word from the motion's own verb, or from the words that announce the result", () => {
    const moved = (verb: string) => read(`${takenUp} There is a motion by Councilmember Abel, seconded by Councilmember Boone, to ${verb} this item to the next council meeting. ${allAye} Motion passes with a vote of 6 ayes.`);
    expect(trees(moved("schedule"))[0]).toMatchObject({ motion: "procedural", putOff: "scheduled" });
    expect(trees(moved("reschedule"))[0]).toMatchObject({ motion: "procedural", putOff: "rescheduled" });
    expect(trees(moved("postpone"))[0]).toMatchObject({ motion: "procedural", putOff: "postponed" });
    expect(trees(moved("refer"))[0]).toMatchObject({ motion: "procedural", putOff: "referred" });
    // The motion is not stated before the roll call, and the clerk says what passed afterwards.
    const announced = read(`${takenUp} I will just vote no. ${oneNo} The motion passes with 5 ayes to schedule this item to the next agenda on non-consent, and there was 1 no.`);
    expect(trees(announced)[0]).toMatchObject({ motion: "procedural", putOff: "scheduled", result: "passed" });
    expect(outcomeWord(trees(announced)[0])).toBe("scheduled");
  });

  it("says “not continued” when the motion lost", () => {
    const noes = allAye.replace(/Aye\./g, "No.").replace("Councilmember Abel? No.", "Councilmember Abel? Aye.");
    const reading = read(`${takenUp} There is a motion by Councilmember Abel, seconded by Councilmember Boone, to continue this item to the January 5th council meeting. ${noes} Motion fails with a vote of 1 aye, 5 noes.`);
    const [decision] = trees(reading);
    expect(decision).toMatchObject({ motion: "procedural", putOff: "continued", result: "failed" });
    expect(outcomeWord(decision)).toBe("not continued");
  });

  it("has no word of that kind when the item is adopted, amended, or no result was read", () => {
    const adopted = read(`${takenUp} There is a motion by Councilmember Abel, seconded by Councilmember Boone, to adopt the ordinance. ${allAye} Motion passes with a vote of 6 ayes.`);
    expect(trees(adopted)[0]).toMatchObject({ motion: "passage", result: "passed" });
    expect(trees(adopted)[0].putOff).toBeUndefined();
    expect(outcomeWord(trees(adopted)[0])).toBe("passed");
    expect(toExport("made-up", adopted).decisions[0]).not.toHaveProperty("putOff");
    expect(outcomeWord({ result: null, putOff: "continued" })).toBeNull();
  });
});

describe("the words that say a motion puts the item off", () => {
  it("need the item to be what the verb acts on", () => {
    expect(putOffBy("There is a motion by Councilmember Abel, seconded by Councilmember Boone, to continue this item to the January 5th council meeting on non-consent.", "")).toBe("continued");
    expect(putOffBy("I'll just vote no.", "The motion passes with 5 ayes to schedule this item to the 12/16 agenda on non-consent.")).toBe("scheduled");
    expect(putOffBy("Seeing no other council members in the queue, Madam Secretary, roll call on the postponement of Council Bill 31-1540.", "")).toBe("postponed");
    expect(putOffBy("A motion to refer the matter to the rules committee.", "")).toBe("referred");
    // "A motion to continue", with nothing after it: it could be the discussion that is continued.
    expect(putOffBy("There is a motion to continue. Madam Clerk, please call the roll.", "Motion passes.")).toBeNull();
    // An item described as continued is not a motion to continue it.
    expect(putOffBy("Item 5.4, declaring a continued homeless emergency. On roll.", "Motion passes.")).toBeNull();
    expect(putOffBy("There was a motion to adopt the ordinance.", "The ordinance has been adopted.")).toBeNull();
  });
});
