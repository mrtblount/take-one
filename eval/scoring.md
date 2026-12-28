# How the score is counted

`eval/README.md` says what is scored. This file says how the clerk's rows are paired with Take One's
decisions and how each number is counted. The rule was fixed before any locked meeting was scored.
The code is `matchClerkRows` and `normaliseClerkRecord` in `convex/reader/match.ts` (the app uses the
same two functions when it shows whether the clerk's record agrees) and `eval/score.ts`.

    npx tsx scripts/read-meeting.ts <meetingKey> --out decisions.json
    npx tsx eval/score.ts decisions.json data/official/<meetingKey>.json data/cities.json

## The two sides

**The clerk's rows.** Every item in the clerk's record that has recorded votes is a row. A row has a
file number (sometimes none), a place in the minutes, a pass or fail flag, and one vote per member.

**Take One's decisions.** Each decision lists the file numbers it covers, the time of its roll call,
the kind of motion (the item itself, an amendment, or a procedural step), a result, and one vote per
member. A vote can be blank. A procedural step that puts the item off to another day also says what
it does to the item, in one of five words: continued, scheduled, rescheduled, postponed, referred
(`putOff`). A motion that turns the item down says so in one of two: rejected, denied
(`turnedDown`). For both, the result says whether the motion carried, as the clerk's pass flag
does: a motion to reject that carried is "passed" with the word "rejected", and the clerk's row for
it is "Not Adopted" with the flag "Pass".

## Cleaning the clerk's record

- The roster is the members seated on the day of the meeting, as the clerk's record dates it
  (`rosterOn` in `convex/reader/roster.ts`, from the days in `data/cities.json`). A record with no
  date is scored against today's members.
- A member is matched to the roster by name. Stray spaces are ignored (the clerk writes "Ken Houston "
  and "Kevin  Jenkins"), and so are accents and capitals. If the full name does not match, the
  surname is used when exactly one seated member has it.
- Vote values are read as: Aye, Yes, In favor = aye. No, Nay, Opposed = no. Absent, Excused and Out
  of Room are one kind. Abstain, Abstained and Recused are one kind. ("Out of Room" is Pittsburgh's
  word for a member who was not there for one vote. It was added on 2026-12-28, before the locked
  run, after a development meeting showed it: see the note of that date in `eval/README.md`.)
- A person in the clerk's roll who is not on the roster, or a vote value that is none of the above,
  cannot be scored as right. It is counted as a blank.
- One value is left out of that list on purpose: "NO VOTE". Oakland's clerk wrote it once in the
  meetings studied, for Council Member Unger on the vote to remove item 5.5 (file 26-0059) on 21
  October 2025, where the recording has him answer "Nay". It may be the clerk's way of writing a
  no, or it may say that he cast no vote. The record does not say which, so it is read as neither:
  that one vote is counted as a blank whatever Take One states, never right and never wrong.

## Pairing rows with decisions

1. A row with a file number is paired with a decision that lists that file number. A decision for
   items passed together covers every file number it lists, so one such decision can be paired with
   many rows.
2. Put the rows for one file number in the order of the clerk's minutes
   (`EventItemMinutesSequence`), and the decisions that list that file number in the order of their
   roll calls.
3. A vote that puts the item off to another day is paired first, and only with its own kind of row.
   The decisions are those that say so (`putOff`). The rows are those whose action in the clerk's
   record begins with one of the same five words: "Continued", "Scheduled", "Rescheduled",
   "postponed to a date certain", "Referred". ("Approved On Introduction and Scheduled for Final
   Passage" does not begin with one: it is a passage.) Pair them in order if there are as many of
   the one as of the other, and from the end if not. A decision of this kind is never paired with
   any other row, so a vote to continue an item cannot stand for the item's passage. A row of this
   kind that is left over is paired like any other row, below.

   A vote that turns the item down is paired in the same way, after those: the decisions that say
   so (`turnedDown`), with the rows whose action begins "Not Adopted", "Not Approved", "Denied",
   "Rejected" or "Defeated". Such a decision is never paired with any other row either, so a
   rejection cannot stand for the item's passage. ("adopted" with the flag "Fail", as Denver's clerk
   writes a motion to adopt that lost, is not of this kind: it pairs with a decision that failed.)
4. The rows that are left are paired with the other decisions. Sometimes several rows share a file
   number: a bill that was amended twice and then passed has a row for each vote.
   - If there are as many decisions as rows, pair them in order: first with first, and so on.
   - If not, set aside the decisions on procedural motions. If there are now as many as rows, pair
     them in order.
   - If the counts still differ, pair from the end, using the decisions that are left after setting
     the procedural ones aside: the last row with the last decision, the row before it with the
     decision before that, and so on. Rows left over are not found.
5. A row with votes but no file number ("Block Vote", "Approval of the Consent Agenda") is listed
   in the report and is not part of any number below. The items it stands for have their own rows.
6. Decisions that are paired with no row are counted and reported. They do not change any
   percentage. A decision that lists thirty bills is paired as soon as one of them has a row, so this
   count does not see a bill listed under the wrong roll call; the count of bills stated with no vote
   in the record, below, does.

Step 3 was added on 2026-12-28, after the locked run. Until then a vote to continue an item was one
of two things to the pairing, and both were wrong. Read as the item's own motion, it was stated as
the item passing. Read as a procedural step, it was set aside whenever the counts differed, and the
clerk's row for it ("Continued", with every member's vote) was not found. A decision that carries
no `putOff` is paired exactly as before, so results written before that day are unchanged by it.

File numbers are compared without regard to spaces or capitals.

## The numbers

Everything is out of the rows that have recorded votes and a file number.

- **Found.** Rows that were paired with a decision, out of all rows.
- **Result.** For each row that carries a pass or fail flag (`EventItemPassedFlagName`): correct
  when the decision's result says the same. A decision with no result counts as wrong and is listed.
  A row that was not found has no result to compare and is counted in the denominator, shown apart.
- **Member votes.** For each member in the clerk's roll for a row: correct when the decision's vote
  is the same kind, wrong when it is a different kind, blank when the decision gives no vote for
  that member or does not list them. The denominator is every member vote the clerk recorded,
  including the votes in rows that were not found; those are shown apart.
- **Blanks.** The blank member votes, out of the same denominator. A blank is never counted as
  correct.

The report gives these four lines for each meeting, with the counts behind every percentage, and
then lists every row not found, every result that is wrong or missing, every wrong vote and every
row with blanks, each with its file number, its place in the minutes, the clerk's action and the
time of the roll call, so it can be looked up in the recording.

## What the four numbers cannot see: bills stated that the clerk has no vote for

Every number above is out of the clerk's rows. So none of them moves when Take One states a decision
on a bill the council did not vote on at that meeting. A bill that was only read and referred to a
committee, listed under another committee's roll call, is called "passed" on a flyer, with nine
members' votes on it, and the percentages are the same as if it were not there.

- **Stated, with no vote in the record.** Take the different file numbers in all of Take One's
  decisions for a meeting, of every kind of motion. Take away the file numbers of the clerk's rows
  that have recorded votes. What is left is this count, given as "N of M": N bills with no vote in
  the clerk's record, out of the M bills a decision is stated on. File numbers are compared without
  regard to spaces or capitals and without the century ("2026-1183" and "26-1183" are one bill).

It is the fifth line of the report for each meeting and for each total ("not recorded"), the column
"bills stated, no vote in the record" of the table `eval/local.ts` prints, `stated` and
`statedNotRecorded` in `eval/results`, and the report lists the file numbers. It changes none of the four numbers. It is not always Take One's
error: a clerk may leave a vote out of the record, and the count cannot tell that from a bill listed
under the wrong roll call, so each one has to be looked up. It was added on 2026-12-28, after the
locked run, when two of Pittsburgh's four locked meetings turned out to list sixty bills that were
only read and referred (27 of 50 and 33 of 53 bills stated) while scoring 23 of 23 and 20 of 24 rows
found. `eval/results/locked.json` was written before the count existed and does not have it;
`eval/results/from-files.json` has it for every development meeting, read from files
(`npx tsx eval/local.ts --write`).

## What none of the numbers can see: a row stated as passed that was not adopted

A motion can carry without the item being adopted: it is continued, withdrawn, rejected. The clerk's
row for such a vote has the flag "Pass", because the motion carried, and an action that says what
became of the item. When Take One reads that vote as the item's own motion, the row is found, the
result agrees with the flag and every member's vote is right. All four numbers are perfect, and the
flyer says the item passed when it did not.

- **Stated as passed, not so in the record.** Take the rows that are paired with a decision. Count
  those where the decision says the item passed and the clerk's action says it was not adopted at
  that vote.
  - The decision says the item passed when it is the item's own motion or an amendment, it carries
    no word for something else that became of the item (`putOff`, `turnedDown`), and the motion
    carried. With no result read, it carried when the votes heard have more ayes than noes: that is
    how a flyer is stamped (`saysPassed` in `convex/reader/read.ts`).
  - The clerk's action says the item was not adopted at that vote when it begins with one of the
    words of pairing step 3, or with "No Action Taken", "Withdrawn", "Tabled" or "Held"
    (`notAdoptedThere` in `convex/reader/match.ts`).

It is the sixth line of the report for each meeting and each total ("passed, not"), the column
"stated as passed, not so in the record" of the table `eval/local.ts` prints, and `passedNotSo` in
`eval/results`, with the file numbers and the clerk's action in the report. It changes none of the other numbers. It was added on 2026-12-28,
after the locked run, when nine such rows were found in the meetings studied: a continuance voted
after the roll call was started over, two motions to reject a slate, two withdrawals, a postponement
whose motion was misheard, and three options that a motion did not choose. It sees only what a clerk
recorded with votes. An item stated as passed that the record lists with no vote at all is in the
fifth number, and one in a city with no published record is in none.

## What the sixth number cannot see: a file stated twice, once as passed

The sixth number counts paired rows. A file can be stated more than once in a meeting: the council
votes to continue an item, and hours later the clerk reads the consent calendar out and names it
again. When Take One reads both, the clerk's one row ("Continued") is paired with the statement that
agrees with it, and the other, which says the item passed with the calendar, is paired with nothing.
Every number above is then as good as it can be, the sixth included, and a flyer says the item passed.

- **Stated as passed beside such a row.** For each file that has rows in the clerk's record, take the
  decisions that state it and are paired with none of its rows. Count the file when one of them says
  the item passed (as for the sixth number) and every row the record has for the file says it was
  not adopted at that vote. One count for each file, however many decisions say it. A file that some
  row of the record does adopt is not counted: the item did pass at this meeting.

It is the seventh line of the report for each meeting and each total ("passed beside"), the last
column of the table `eval/local.ts` prints, and `passedBeside` in `eval/results`, with the file
numbers and the clerk's actions in the report. It changes none of the other numbers. It was added on
2026-12-28, when one Oakland meeting showed how it happens: the reader stated a continued item as
passed with the calendar, and once the continuance vote was read as well, the sixth number would have
gone to nought with the false statement still made. That meeting does not show it any more, because a
line an earlier roll call of the meeting decided is left out of the calendar, and none of the
meetings studied does. It is there for the meetings nobody has opened.

## What a difference can mean

A wrong vote means the decision and the clerk's record disagree. Usually that is Take One's error.
Sometimes the record and the recording differ. The score counts every such vote as wrong. The reader
is not adjusted to agree with the record; the places known so far are listed here, and where the
score is reported.

- **Oakland, 2026-12-01 (9622), item 6.14: 2 votes.** The clerk reads out abstentions from Jenkins
  and Ramachandran, and the published record has Houston and Ramachandran.
- **Pittsburgh, 2026-11-09 (12138): 5 votes.** The transcript has "Mr. Coghill? Aye." at 2:45:43, in
  a roll call of eight names and "8 ayes", and the record has him out of the room for every vote of
  the meeting.
- **Pittsburgh, 2026-04-14 (11944): 13 votes, one member.** The record has Charland "Aye" on all
  thirteen bills. Four things in the recording say he was away. He does not answer the opening roll
  call, which ends "6 members present". In each of the three roll calls on bills the clerk calls
  eight names, not his, and announces "8 ayes, 0 nos". The first member she calls in the first of
  them, where Charland's name would have come first, asks "Did you say me?". And the meeting ends
  with a "motion to excuse the absent member". Nothing in the recording has him say aye. The reader
  states him absent, from the clerk's own count of both sides.
- **Pittsburgh, 2026-05-12 (11970), bill 2026-0450: 1 vote.** Bills 2026-0420 and 2026-0450 are read
  together and passed by one roll call, at 1:22:42. In it the clerk calls "Mr. Calkill." and no
  answer follows, and she announces "Aye seven no zero". The record has Coghill "Out of Room" on
  2026-0420 and "Aye" on 2026-0450: two entries for one roll call. The reader states him absent on
  both, and is scored wrong on the second.
