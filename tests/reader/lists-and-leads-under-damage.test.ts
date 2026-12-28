// What the damage study of 2026-12-28 (eval/damage.ts) showed about the words that tie a roll call to
// its items, tested on made-up words: the list read into a block motion, the item taken up before a
// roll call, the number in the words that introduce it. The council and its agenda are invented; the
// wording follows Denver's chair and clerk. Each rule has the cases it must refuse.

import { describe, expect, it } from "vitest";
import { readMeeting } from "../../convex/reader/index";
import type { AgendaLine, Member, Reading, Word } from "../../convex/reader/index";
import { filesOf } from "./helpers";

const names = ["Abbott", "Brennan", "Castillo", "Dunmore", "Ellison", "Fairbanks", "Greer"];
const roster: Member[] = names.map((name) => ({ id: name.toLowerCase(), name: `Pat ${name}`, lastName: name }));

/** Words with made-up timings: one every 400 ms. */
function say(text: string): Word[] {
  return text
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((w, index) => ({ w, s: index * 400, e: index * 400 + 300 }));
}

const agenda: AgendaLine[] = [
  { id: "h0", order: 0.5, agendaNumber: null, fileNumber: null, title: "COMMUNICATIONS", matterType: null },
  { id: "c1", order: 0.6, agendaNumber: null, fileNumber: "31-0401", title: "A letter dated February 3 from the Manager of Finance advising the council of the intent to issue airport system revenue bonds", matterType: "Communication" },
  { id: "h00", order: 0.7, agendaNumber: null, fileNumber: null, title: "PROCLAMATIONS", matterType: null },
  { id: "p1", order: 0.8, agendaNumber: null, fileNumber: "31-0405", title: "A proclamation honoring the volunteers of the Harbor Library", matterType: "Proclamation" },
  { id: "h1", order: 1, agendaNumber: null, fileNumber: null, title: "RESOLUTIONS", matterType: null },
  { id: "r1", order: 2, agendaNumber: null, fileNumber: "31-0412", title: "A resolution approving a proposed agreement with Harbor Paving for street repairs", matterType: "Resolution" },
  { id: "r2", order: 3, agendaNumber: null, fileNumber: "31-0413", title: "A resolution approving the appointment of Dana Whitlock to the Library Board", matterType: "Resolution" },
  { id: "r3", order: 4, agendaNumber: null, fileNumber: "31-0414", title: "A resolution approving the appointment of Lee Okafor to the Library Board", matterType: "Resolution" },
  { id: "r4", order: 5, agendaNumber: null, fileNumber: "31-0415", title: "A resolution approving the appointment of Ines Varga to the Library Board", matterType: "Resolution" },
  { id: "r5", order: 6, agendaNumber: null, fileNumber: "31-0395", title: "A resolution approving a proposed contract with Tidewater Electric for signal upgrades", matterType: "Resolution" },
  { id: "r6", order: 7, agendaNumber: null, fileNumber: "31-0396", title: "A resolution approving a proposed lease of the old depot to the Rail Museum", matterType: "Resolution" },
  { id: "h2", order: 8, agendaNumber: null, fileNumber: null, title: "BILLS FOR FINAL CONSIDERATION", matterType: null },
  { id: "b1", order: 9, agendaNumber: null, fileNumber: "31-0335", title: "A bill for an ordinance vacating the alley behind Mill Street", matterType: "Bill" },
  { id: "b2", order: 10, agendaNumber: null, fileNumber: "31-0370", title: "A bill for an ordinance amending the zoning map for the Foundry District", matterType: "Bill" },
];
const everything = ["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396", "31-0335", "31-0370"];
const firstFour = everything.slice(0, 4);
const allButTheLast = everything.slice(0, 7);

const welcome = "Good evening and welcome to this meeting of the council. We have a full agenda tonight and I thank everyone for their patience.";
const opening = `${welcome} Madam Secretary, roll call. ${names.map((name, index) => `${index === 0 ? "Council members " : ""}${name}? Here.`).join(" ")} 7 members present. There are 7 members present. Thank you.`;
const calls = names.map((name, index) => `${index === 0 ? "Council members " : ""}${name}? Aye.`).join(" ");
// What the chair says between the motion and the roll call. In the real meetings the list itself is
// long enough to stand clear of the roll call; here it is short, so these words do that.
const reminder =
  "Thank you. Council members, remember that this is a block vote and you will need to vote aye. Otherwise this is your last chance to call something out for a separate vote, and I see nobody in the queue, so we will go ahead. Thank you, Council Member Greer, for reading all of that into the record for us tonight.";
const motion = "I move that the resolutions be adopted and the bills on final consideration do pass in a block for the following items:";
const passed = "7 ayes. 7 ayes. The resolutions have been adopted and the bills do pass.";
const read = (text: string): Reading => readMeeting(say(text), roster, agenda);
/** A block motion with `list` read into it. `before` is said earlier in the meeting, `after` once the block has passed. */
const block = (list: string, before = "", after = "", start = opening): Reading => read(`${start} ${before} ${motion} Series 31, ${list} ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls} ${passed} ${after}`);
const postponed = (file: string) => `Council Resolution ${file} has been called out for a postponement by Council Member Greer. No motion is required. Council Resolution ${file} has been postponed to Monday, March 3rd. Madam Secretary, please put the next item on our screens.`;
// Long enough to stand between what a member moves and the roll call, as the comments on a proclamation do.
const comments =
  "Thank you, Madam President. I want to thank everyone who came out tonight for this. It means a great deal to the people in my district and to the families who have given their time over so many years, and I hope my colleagues will join me in supporting it. I also want to thank the staff who worked on it for months, and the neighbours who wrote to all of us about it. Thank you. Thank you, Council Member. Seeing nobody else in the queue, we will go ahead.";
const notes = (reading: Reading) => reading.rollCalls.flatMap((rollCall) => rollCall.problems);
const tied = (reading: Reading) => reading.decisions.flatMap((decision) => filesOf(decision));
const hows = (reading: Reading) => [...new Set(reading.decisions.flatMap((decision) => decision.items.map((entry) => entry.how)))];

describe("a list the motion announces, with its numbers written as the speech model writes them", () => {
  it("reads two numbers run together as the two, when each is on the agenda", () => {
    // "14041407" for "1404, 1407". On main the whole list was lost with it.
    expect(tied(block("0412, 04130414, 0415, 0395, 0396, 0335 and 0370."))).toEqual(everything);
    expect(tied(block("0412, 310413310414, 0415, 0395, 0396, 0335 and 0370."))).toEqual(everything);
  });

  it("refuses: digits run together that are not two numbers of the agenda end the list", () => {
    // 0999 is on no agenda. Two numbers are no list, so nothing is tied, and the note says why.
    const reading = block("0412, 0413, 04140999, 0415, 0395, 0396, 0335 and 0370.");
    expect(tied(reading)).toEqual([]);
    expect(notes(reading).some((note) => note.includes("The motion announces a list of items"))).toBe(true);
  });

  it("reads a file number with its dashes wherever they were put", () => {
    // "26-14-74" and "2614-74" for 26-1474.
    expect(tied(block("31-04-12, 3104-13, 0414, 0415, 0395, 0396, 0335 and 0370."))).toEqual(everything);
  });

  it("starts over where the series is named again, whatever was made of the number before", () => {
    // "26-685, a series of 26-1685, 1686": the first number lost a digit. On main the whole list went with it.
    const lost = block("0499, a series of 0412, 0413, 0414, 0415, 0395, 0396, 0335 and 0370.");
    expect(tied(lost)).toEqual(everything);
    expect(notes(lost).some((note) => note.includes("0499 was read in the list of items but is not on the agenda"))).toBe(true);
    // "26-1687, a series of 26-1685, 1686": the first number was heard as one that comes later.
    expect(tied(block("0414, a series of 0412, 0413, 0414, 0415, 0395, 0396, 0335 and 0370.")).sort()).toEqual([...everything].sort());
    // Not past a word that says no.
    expect(tied(block("0412, 0413, 0414, 0415, but not the series of 0395, 0396, 0335 or 0370."))).toEqual(firstFour);
  });

  it("goes on past something said aside when a hesitation stands before it", () => {
    // "1741. Uh see back of page. 1728": the sentence before the aside ended at 1741.
    expect(tied(block("0412, 0413, 0414, 0415. Uh see back of page. 0395, 0396, 0335 and 0370."))).toEqual(everything);
  });
});

describe("a list the motion announces, as two Denver meetings of April 2026 read theirs", () => {
  it("goes on where the series is said again before bare numbers", () => {
    // Denver 12667, 0:36:26: "26-0262, 26-0263, the rest series of 26, 0264, 0625, 0266". Until
    // 2026-12-28 the list ended at "the rest", with 27 numbers still to come.
    expect(tied(block("31-0412, 31-0413, 31-0414, the rest series of 31, 0415, 0395, 0396, 0335 and 0370."))).toEqual(everything);
  });

  it("reads any number of its numbers run together, when each is on the agenda", () => {
    // Denver 12667: "0291, 0326047304740493049404950496." Seven numbers in one word.
    expect(tied(block("0412, 0413, 0414, 0415039503960335 and 0370."))).toEqual(everything);
    expect(tied(block("0412, 0413, 0414, 310415310395310396, 0335 and 0370."))).toEqual(everything);
  });

  it("refuses: digits run together of which one part is not on the agenda", () => {
    // 0999 is on no agenda: nothing is made of the word, and the list ends at it.
    const reading = block("0412, 0413, 0414, 0415039509990335 and 0370.");
    expect(tied(reading)).toEqual(["31-0412", "31-0413", "31-0414"]);
  });

  it("reads a series said with a number as that file number", () => {
    // Denver 12639: "0508, 0366, 18— oh, 25, 1861, 25, 2086." in a list of series 26. Here 30-0888 is
    // on the agenda among series 31.
    const withOlder: AgendaLine[] = [...agenda.slice(0, 11), { id: "r7", order: 7.5, agendaNumber: null, fileNumber: "30-0888", title: "A resolution approving a proposed easement for the Harbor Trail", matterType: "Resolution" }, ...agenda.slice(11)];
    const text = `${opening} ${motion} Series 31, 0412, 0413, 0414, 0415, 0395, 0396, 30, 0888, 0335 and 0370. ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls} ${passed}`;
    const reading = readMeeting(say(text), roster, withOlder);
    expect(tied(reading)).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396", "30-0888", "31-0335", "31-0370"]);
    expect(notes(reading).some((note) => note.includes("could not be made out as a file number"))).toBe(false);
  });
});

describe("words of the reader's own between two numbers of a list the motion announces", () => {
  it("goes on to a number that nothing is said about and nothing else in the meeting names", () => {
    // "1729, and hallelujah 1730." The number was read into the motion, last in its sentence.
    expect(tied(block("0412, 0413, 0414, 0415, 0395, 0396, 0335 and hallelujah 0370."))).toEqual(everything);
    // "1576, then 1497, 1531": the list goes straight on after it.
    expect(tied(block("0412, 0413, then 0414, 0415, 0395, 0396, 0335 and 0370."))).toEqual(everything);
    expect(tied(block("0412, 0413, 0414, finally 0415, 0395, 0396, 0335 and 0370."))).toEqual(everything);
  });

  it("goes on past more of them", () => {
    // Denver 12639, 0:56:16: "0398, 0402, getting stuck here, 0403, 0404". Until 2026-12-28 two words
    // were the most, and the three ended the list with 32 numbers still to come.
    expect(tied(block("0412, 0413, 0414, 0415, getting stuck here, 0395, 0396, 0335 and 0370."))).toEqual(everything);
    expect(tied(block("0412, 0413, 0414, 0415, well then finally 0395, 0396, 0335 and 0370."))).toEqual(everything);
    // A number broken off stands with the words after it: "0366, 18— oh, 25, 1861".
    expect(tied(block("0412, 0413, 0414, 0415, 03— oh, 0395, 0396, 0335 and 0370."))).toEqual(everything);
  });

  it("refuses: more words than a list's gap", () => {
    const long = "I am sorry I have lost my place on this page and I need a moment to find it again,";
    expect(tied(block(`0412, 0413, 0414, 0415, ${long} 0395, 0396, 0335 and 0370.`))).toEqual(firstFour);
  });

  it("leaves out a number after them that the meeting names somewhere else, and reads on", () => {
    // An item taken out of a block is named where it is taken out: postponed before the block...
    // The words before its number may be what takes it out, so it is not listed. The numbers after it
    // are judged by themselves: nothing else names them, and they are read. (Until 2026-12-28 the
    // list ended at the words, and the three numbers after went with the one in doubt.)
    const before = block("0412, 0413, 0414, 0415, then 0395, 0396, 0335 and 0370.", postponed("31-0395"));
    expect(tied(before)).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0396", "31-0335", "31-0370"]);
    expect(notes(before)).toContain("31-0395 was read in the list of items after words that are not numbers, and the meeting names it somewhere else as well, where it may have been taken out of this motion; it is not listed.");
    // ...or taken up by itself after it.
    const after = block(
      "0412, 0413, 0414, 0415, 0395, 0396, 0335 and hallelujah 0370.",
      "",
      "Madam Secretary, please put the next item on our screens. Council Bill 31-0370. Council Member Greer, will you please put Council Bill 31-0370 on the floor for final passage?",
    );
    expect(tied(after)).toEqual(allButTheLast);
  });

  it("refuses: a word that takes the number out of the motion", () => {
    expect(tied(block("0412, 0413, 0414, 0415, 0395, 0396, 0335, holding 0370."))).toEqual(allButTheLast);
    expect(tied(block("0412, 0413, 0414, 0415, 0395, 0396, 0335, skip 0370."))).toEqual(allButTheLast);
    // The words that say no end the list as they did.
    expect(tied(block("0412, 0413, 0414, 0415, but not 0395, 0396, 0335 or 0370."))).toEqual(firstFour);
  });

  it("refuses: something is said about the number after them, or the number before them did not end its clause", () => {
    expect(tied(block("0412, 0413, 0414, 0415, then 0395 is for next week, 0396, 0335 and 0370."))).toEqual(firstFour);
    expect(tied(block("0412, 0413, 0414, 0415. We will take 0395 next week. 0396, 0335 and 0370."))).toEqual(firstFour);
    // "0415 goes with 0395": the words carry on what is said of 0415, which is then in doubt itself.
    expect(tied(block("0412, 0413, 0414, 0415 goes with 0395, 0396, 0335 and 0370."))).toEqual(["31-0412", "31-0413", "31-0414"]);
  });

  it("refuses: words that do not hold the meeting from its opening roll call", () => {
    // What the rest of the meeting names cannot be known from a part of it.
    const reading = block("0412, 0413, 0414, 0415, 0395, 0396, 0335 and hallelujah 0370.", "", "", welcome);
    expect(tied(reading)).toEqual(allButTheLast);
    expect(notes(reading).some((note) => note.includes("One more number that is on the agenda follows those words and is not listed"))).toBe(true);
  });
});

describe("a motion that announces a list which could not be read", () => {
  it("is tied to nothing, not to what was read out before it", () => {
    // Three resolutions read for introduction, then a block motion whose list the transcript lost. On
    // main the block vote was stated on the three resolutions.
    const reading = read(
      `${opening} Madam Secretary, will you please read the resolutions for introduction? 31-0412, a resolution approving a proposed agreement with Harbor Paving for street repairs. 31-0413, a resolution approving the appointment of Dana Whitlock to the Library Board. 31-0414, a resolution approving the appointment of Lee Okafor to the Library Board. Thank you, Madam Secretary. ${motion} all of those on the sheet in front of you. ${reminder} It has been moved and seconded. Madam Secretary, roll call. ${calls} ${passed}`,
    );
    expect(tied(reading)).toEqual([]);
    expect(notes(reading)).toContain("The motion announces a list of items (“for the following items”), and the list could not be read. The roll call is not tied to anything named before it.");
  });

  it("still reads a roll call after the same words that announces no list", () => {
    // Three items taken up together and one motion on them: a batch, as before.
    const reading = read(
      `${opening} Madam Secretary, please put the first items on our screens. Council Resolution 31-0412. Council Resolution 31-0413. Council Resolution 31-0414. Council Member Greer, will you please put the resolutions on the floor for adoption? I move that the resolutions be adopted. Second. ${comments} It has been moved and seconded. Madam Secretary, roll call. ${calls} 7 ayes. 7 ayes.`,
    );
    expect(tied(reading)).toEqual(["31-0412", "31-0413", "31-0414"]);
  });
});

describe("a list the motion announces, next to its roll call, and the numbers named one by one before it", () => {
  // Without the chair's reminder the numbers stand close enough to the roll call to be read one by
  // one as numbers named before it as well. Until 2026-12-28 that reading was taken in place of the
  // list whenever it had more items, so a number the list leaves out came back. Making the list the
  // whole reading closed that and cost every number after words the list reader does not read past:
  // thirty decisions on meetings nobody had opened. Now both are tied, less what the list has a
  // reason against.
  const short = (list: string, before = "", after = "") => read(`${opening} ${before} ${motion} Series 31, ${list} ${after} It has been moved and seconded. Madam Secretary, roll call. ${calls} ${passed}`);

  it("leaves out a number that steps out of the agenda's order", () => {
    const reading = short("0412, 0413, 0395, 0414, 0415, 0396, 0335 and 0370.", postponed("31-0395"));
    expect(tied(reading)).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0396", "31-0335", "31-0370"]);
    expect(hows(reading)).toEqual(["block-list"]);
    expect(notes(reading).some((note) => note.includes("31-0395 was read in the list of items out of the agenda's order"))).toBe(true);
  });

  it("leaves out the numbers after words that say no", () => {
    // On main the four numbers after "but not" were stated with the block.
    const reading = short("0412, 0413, 0414, 0415, but not 0395, 0396, 0335 or 0370.");
    expect(tied(reading)).toEqual(firstFour);
    expect(notes(reading).some((note) => note.includes("4 more numbers that are on the agenda follow those words and are not listed"))).toBe(true);
  });

  it("ties the numbers named after words the list does not read past", () => {
    // Denver 12639: the list reader stops, and the numbers after its stop are still numbers named
    // before the roll call. Here the words are more than a list's gap. The list has no reason against
    // what follows them.
    const long = "I am sorry I have lost my place on this page and I need a moment to find it again,";
    const reading = short(`0412, 0413, 0414, 0415, ${long} 0395, 0396, 0335 and 0370.`);
    expect(tied(reading).sort()).toEqual([...everything].sort());
    expect(hows(reading).sort()).toEqual(["block-list", "file-number"]);
  });

  it("refuses: a number said with what it is, as in talk", () => {
    // After the list: "Council Bill 31-0370 is up after this." It is not a number of the list.
    const reading = short("0412, 0413, 0414, 0415, 0395, 0396 and 0335.", "", "Thank you. Council Bill 31-0370 is up after this.");
    expect(tied(reading)).toEqual(allButTheLast);
    expect(hows(reading)).toEqual(["block-list"]);
  });
});

describe("the item taken up before a roll call whose own words name nothing", () => {
  it("is the one taken up last, when the one before it was named twice and dealt with", () => {
    // "Council Resolution 26-1708. ... Council Resolution 26-1708 has been postponed. ... Council
    // Resolution 26-0502. ... roll call." Three headings close together, two items. On main both were
    // stated with the vote.
    const reading = read(
      `${opening} Madam Secretary, please put the first item on our screens. Council Resolution 31-0412. Council Member Greer, go ahead with your comments. Thank you, Madam President. I only wanted to thank the staff. No motion is required. Council Resolution 31-0412 has been postponed to Monday, March 3rd. Madam Secretary, please put the next item on our screens. Council Resolution 31-0413. Council Member Greer, will you please put the resolution on the floor for adoption? I move that the resolution be adopted. Second. ${comments} It has been moved and seconded. Madam Secretary, roll call. ${calls} 7 ayes. 7 ayes.`,
    );
    expect(tied(reading)).toEqual(["31-0413"]);
  });

  it("refuses: another item was named by its number after the one taken up", () => {
    // A letter read out under communications, then a proclamation read and moved by its number, a
    // long round of comments, and a roll call whose result the transcript lost. On main the vote was
    // stated on the letter.
    const reading = read(
      `${opening} Madam Secretary, will you please read the communications? Communication 31-0401, a letter dated February 3 from the Manager of Finance advising the council of the intent to issue airport system revenue bonds. Thank you. Communication 31-0401 has been received and filed. Council Member Greer, will you please read Proclamation 31-0405? Thank you, Madam President. Whereas the volunteers of the library have given their evenings and weekends for thirty years, and whereas the city is better for it, now therefore be it proclaimed that the council thanks them. I move that Proclamation 31-0405 be adopted. Second. ${comments} ${comments} Madam Secretary, roll call. ${calls} 7 ayes. 7 ayes.`,
    );
    expect(tied(reading)).toEqual([]);
    expect(notes(reading)).toContain("Another item was named after the one taken up before this roll call, and the words do not say which the roll call is on.");
  });

  it("still reads the proclamation when the result names it", () => {
    const reading = read(
      `${opening} Madam Secretary, will you please read the communications? Communication 31-0401, a letter dated February 3 from the Manager of Finance advising the council of the intent to issue airport system revenue bonds. Thank you. Communication 31-0401 has been received and filed. Council Member Greer, will you please read Proclamation 31-0405? Thank you, Madam President. Whereas the volunteers of the library have given their evenings and weekends for thirty years, and whereas the city is better for it, now therefore be it proclaimed that the council thanks them. I move that Proclamation 31-0405 be adopted. Second. ${comments} ${comments} Madam Secretary, roll call. ${calls} 7 ayes. 7 ayes. Proclamation 31-0405 has been adopted.`,
    );
    expect(tied(reading)).toEqual(["31-0405"]);
  });
});

describe("a roll call whose own words name items in more than one place", () => {
  const taken = "Council Member Greer, your motion to take a bill out of order. Thank you, Madam President. I move that Council Bill 31-0335 be taken out of order. Second. It has been moved and seconded. Madam Secretary, roll call on the motion to take Council Bill 31-0335 out of order to after the public hearing and vote on Council Bill 31-0370.";

  it("is tied to the item its result names", () => {
    // "The motion to take Council Bill 26-1843 out of order has passed."
    const reading = read(`${opening} ${taken} ${calls} 7 ayes. 7 ayes. The motion to take Council Bill 31-0335 out of order has passed.`);
    expect(tied(reading)).toEqual(["31-0335"]);
  });

  it("refuses: no result names an item, and the words do not say which of the two the motion acts on", () => {
    // On main both bills were stated with this vote.
    const reading = read(`${opening} ${taken} ${calls} 7 ayes. 7 ayes.`);
    expect(tied(reading)).toEqual([]);
    expect(notes(reading)).toContain("The words that say what this roll call is on name items in more than one place, and its result names none of them: the words do not say which the roll call is on.");
  });

  it("still reads items named together", () => {
    const reading = read(`${opening} Council Member Greer, will you please put the bills on the floor for final passage? I move that the bills be placed upon final consideration and do pass. Second. It has been moved and seconded. Madam Secretary, roll call on Council Bills 31-0335 and 31-0370. ${calls} 7 ayes. 7 ayes.`);
    expect(tied(reading)).toEqual(["31-0335", "31-0370"]);
  });
});

describe("numbers of an announced list that are in doubt", () => {
  it("leaves out every number said straight after one in doubt that the meeting names elsewhere too", () => {
    // "setting aside 0395 and 0396": neither word says no as this code knows it. Both items were
    // postponed before the block. Until 2026-12-28 06:40 only the first number after the words was
    // asked, and 31-0396 was stated with the block.
    const reading = block("0412, 0413, 0414, 0415, setting aside 0395 and 0396, 0335 and 0370.", `${postponed("31-0395")} ${postponed("31-0396")}`);
    expect(tied(reading)).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0335", "31-0370"]);
    for (const file of ["31-0395", "31-0396"]) {
      expect(notes(reading)).toContain(`${file} was read in the list of items after words that are not numbers, and the meeting names it somewhere else as well, where it may have been taken out of this motion; it is not listed.`);
    }
  });

  it("reads on from the first number after it that nothing else names", () => {
    // Only 31-0395 was postponed: 0396 is the list again.
    const reading = block("0412, 0413, 0414, 0415, setting aside 0395 and 0396, 0335 and 0370.", postponed("31-0395"));
    expect(tied(reading)).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0396", "31-0335", "31-0370"]);
  });

  it("leaves out a number with words straight after it that carry on its own clause", () => {
    // "0335 is held for now": something is said about 0335. Until 2026-12-28 06:40 it was listed and
    // the list ended after it.
    const held = block("0412, 0413, 0414, 0415, 0395, 0396, 0335 is held for now, 0370.");
    expect(tied(held)).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396"]);
    expect(notes(held)).toContain("31-0335 was read in the list of items with words straight after it that say something about it; it is not listed.");
    // The same after a full stop: "0396. 0335 has a hearing next week."
    const talk = block("0412, 0413, 0414, 0415, 0395 and 0396. 0335 has a hearing next week.");
    expect(tied(talk)).toEqual(["31-0412", "31-0413", "31-0414", "31-0415", "31-0395", "31-0396"]);
  });

  it("still lists a number with a comma, a full stop or \"and\" after it", () => {
    expect(tied(block("0412, 0413, 0414, 0415, 0395, 0396, 0335 and 0370. Oh my gosh, that is it."))).toEqual(everything);
    expect(tied(block("0412, 0413, 0414, 0415, 0395, 0396, 0335, 0370, and that is all of them."))).toEqual(everything);
  });
});

describe("known, not fixed: a number named one by one after the list's stop, out of the agenda's order", () => {
  it("is tied beside the list", () => {
    // The list reads 0412, 0413, 0415 and 0395 and stops at words it does not read past. After them:
    // 0414, 0396, 0335 and 0370, each a number named before the roll call. 31-0414 stands before
    // 31-0395 on the agenda, and a motion does not go back up it, yet 31-0414 is tied with the rest.
    // A guard for this was measured on 2026-12-28: only numbers standing later on the agenda than
    // everything the list reads. It refused six decisions on unseen Denver meetings that are found
    // and right without it, and was left out. It took "where the list stopped" to be the last place
    // the list reads, so it also refused a number standing between two of the list's own. This test
    // states what the reader does until a guard is built that does not cost those; when it fails
    // because 31-0414 is no longer tied, the hole is closed.
    const short = (list: string) => read(`${opening} ${motion} Series 31, ${list} It has been moved and seconded. Madam Secretary, roll call. ${calls} ${passed}`);
    const long = "I am sorry I have lost my place on this page and I need a moment to find it again,";
    const reading = short(`0412, 0413, 0415, 0395, ${long} 0414, 0396, 0335 and 0370.`);
    expect(tied(reading).sort()).toEqual([...everything].sort());
    expect(hows(reading).sort()).toEqual(["block-list", "file-number"]);
  });
});
