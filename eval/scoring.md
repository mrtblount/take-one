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
member. A vote can be blank.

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

## Pairing rows with decisions

1. A row with a file number is paired with a decision that lists that file number. A decision for
   items passed together covers every file number it lists, so one such decision can be paired with
   many rows.
2. Sometimes several rows share a file number: a bill that was amended twice and then passed has a
   row for each vote. Put those rows in the order of the clerk's minutes
   (`EventItemMinutesSequence`), and put the decisions that list that file number in the order of
   their roll calls.
   - If there are as many decisions as rows, pair them in order: first with first, and so on.
   - If not, set aside the decisions on procedural motions. If there are now as many as rows, pair
     them in order.
   - If the counts still differ, pair from the end, using the decisions that are left after setting
     the procedural ones aside: the last row with the last decision, the row before it with the
     decision before that, and so on. Rows left over are not found.
3. A row with votes but no file number ("Block Vote", "Approval of the Consent Agenda") is listed
   in the report and is not part of any number below. The items it stands for have their own rows.
4. Decisions that are paired with no row are counted and reported. They do not change any
   percentage. A decision that lists thirty bills is paired as soon as one of them has a row, so this
   count does not see a bill listed under the wrong roll call; the count of bills stated with no vote
   in the record, below, does.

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

It is the fifth line of the report for each meeting and for each total ("not recorded"), the last
column of the table `eval/local.ts` prints, `stated` and `statedNotRecorded` in `eval/results`, and
the report lists the file numbers. It changes none of the four numbers. It is not always Take One's
error: a clerk may leave a vote out of the record, and the count cannot tell that from a bill listed
under the wrong roll call, so each one has to be looked up. It was added on 2026-12-28, after the
locked run, when two of Pittsburgh's four locked meetings turned out to list sixty bills that were
only read and referred (27 of 50 and 33 of 53 bills stated) while scoring 23 of 23 and 20 of 24 rows
found. `eval/results/locked.json` was written before the count existed and does not have it;
`eval/results/from-files.json` has it for every development meeting, read from files
(`npx tsx eval/local.ts --write`).

## What a difference can mean

A wrong vote means the decision and the clerk's record disagree. Usually that is Take One's error.
Sometimes the record and the recording differ: at Oakland's meeting of 2026-12-01 the clerk reads
out abstentions on item 6.14 from Jenkins and Ramachandran, and the published record has Houston
and Ramachandran. The score counts both members as wrong. The reader is not adjusted to agree with
the record; differences like this are listed where the score is reported.
