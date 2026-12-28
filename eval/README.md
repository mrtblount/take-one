# The locked evaluation

Take One turns a recorded council meeting into flyers: one per decision, with one tear-off tab per
member showing how they voted and playing their own words. This folder is how we find out whether
it gets those votes right.

**This file and the list below were committed before any extraction code existed.** The commit
that adds this file is the proof. The meetings were not looked at beyond the counts printed by the
scan that chose them.

## The answer key

Some city clerks publish, for every item on an agenda, how each member voted. Denver, Pittsburgh
and Oakland do, through the public Legistar Web API. `official/<city>-<eventId>.json` is a
snapshot of that record for each locked meeting (the event, every agenda item, every recorded
vote), saved on 2026-12-24 with `scripts/snapshot-official.py`. Clerks sometimes amend draft
minutes; the snapshot is what we score against, and the fetch time is inside each file.

## The locked meetings

Twelve full-council meetings, four from each city, chosen on 2026-12-24 from a scan of each
council's meetings since September 2026. The only criteria were: the recording can be downloaded,
and the clerk recorded per-member votes.

| City | Date | Legistar event | Items | Items with recorded votes |
|---|---|---|---|---|
| Denver | 2026-11-16 | 13049 | 126 | 46 |
| Denver | 2026-11-23 | 13060 | 120 | 46 |
| Denver | 2026-11-30 | 13077 | 111 | 50 |
| Denver | 2026-12-07 | 13094 | 97 | 33 |
| Pittsburgh | 2026-11-23 | 12160 | 89 | 24 |
| Pittsburgh | 2026-12-01 | 12167 | 90 | 23 |
| Pittsburgh | 2026-12-08 | 12183 | 93 | 24 |
| Pittsburgh | 2026-12-15 | 12192 | 75 | 15 |
| Oakland | 2026-09-15 | 9578 | 49 | 25 |
| Oakland | 2026-10-06 | 9589 | 53 | 35 |
| Oakland | 2026-10-20 | 9597 | 59 | 41 |
| Oakland | 2026-11-10 | 9609 | 61 | 39 |

Three other meetings are used while building and are **not** part of the score: Denver
2026-12-14 (13100), Pittsburgh 2026-12-17 (12187) and Oakland 2026-12-01 (9622). Their records
are in `data/official/`.

## What the test allows the pipeline to see

The evaluation runs **blind**: the pipeline gets the recording, the agenda (item titles and file
numbers) and the roster of seated members. It does not get the clerk's votes, results, movers or
seconders. This measures what Take One can do for a town that publishes only a video, which is
most towns.

In the product, a city whose clerk publishes votes shows the clerk's record on each tab and uses
the recording to find the voices. That mode is not what is scored here.

## What is scored

For every item in the clerk's record that has recorded votes:

1. **Found.** Did Take One produce a decision for this item (its own flyer, or a line in the
   flyer for items passed together)?
2. **Result.** Does the result match the clerk's passed or failed flag?
3. **Member votes.** For each member in the clerk's roll for that item, does the tab's vote match
   after normalising spellings (aye, yes, in favor; no, nay, opposed; absent, excused; abstain,
   recused)?
4. **Blanks.** A tab the pipeline declined to post, because a check failed, is counted as blank.
   Blanks are reported as their own number and are never counted as correct.
5. **Quotes.** Every quote printed on a tab must be found word for word in the transcript of that
   item. This is enforced by code, so the expected figure is 100%; it is reported to check the
   checker.
6. **Voices.** For a fixed random sample of tabs that play a member's remarks (seed 20261224,
   up to 60 tabs), a person listens and marks whether the voice is the named member. If nobody
   has listened yet, the report says so plainly.

Results are published per city and in total, whichever way they fall, with the number of items,
member votes, blanks and failures behind every percentage. If a meeting cannot be processed (the
recording is missing, for example), it stays in the denominator and is reported as not processed.

## What this does not measure

- Whether the plain-words headline on a flyer is a fair description of the item. That is judged
  by reading, not scored.
- Cities that conduct votes differently from these three. Voice votes with no roll call have no
  individual voices to find.
- Anything about live meetings. Everything here is a recording.

## Notes added after the lock

**2026-12-24, about 15:10 Eastern.** While listing candidate development meetings, the builder
(an AI agent) printed the summary of the scan that had been used to choose the meetings. For each
scanned meeting that summary lists the items with a divided vote and how each member voted on
them. So the divided votes of the twelve locked meetings were seen: 23 of the 401 items with
recorded votes. At that point no extraction code existed, and no recording or transcript of a
locked meeting had been opened. Nothing in the code refers to a particular meeting, item or
member's vote. The sentence near the top, that the meetings were not looked at beyond counts, was
true when it was written and is no longer true for those 23 items.

**More development meetings.** Five were added the same day so the reader is not shaped by only
three. None is in the locked set: Denver 2026-12-21 (13112), Pittsburgh 2026-12-21 (12200) and
2026-11-17 (12150), Oakland 2026-12-15 (9632 and 9636). Their records are in `data/official/`.

**2026-12-24, about 15:20 Eastern. How recordings are obtained.** The four development recordings
on hand (Denver 13100 and 13112, Pittsburgh 12187, Oakland 9622) were fetched by a script. Only
afterwards did the builder read the video host's `robots.txt`, which asks every automated client
other than a few named search engines to stay out. The fetching was stopped and the script was
removed. From here on a person downloads each recording from the city's public player and hands
the file to `scripts/bring-recording.mjs`. The twelve locked recordings have not been downloaded,
so the evaluation waits for a person to do that. Of the five extra development meetings named
above, only Denver 13112 has a recording; the other four have the clerk's record only.

**2026-12-24, about 17:00 Eastern. A second and third speech model.** On a development meeting
(Denver 13100) the speech model wrote "Aye" for one member on two roll calls where the clerk
announced seven nays, so the reader could only leave seven tabs blank on each. Two other speech
models were asked to hear those seconds and one of them heard "Nay". The method was changed for
every meeting from here on: each roll call is heard by three speech models, an answer any of them
heard differently is no longer taken as heard, and the count the clerk announces has to settle it.
This changes the method after the lock, so it is written down here. It was prompted by a
development meeting. No recording or transcript of a locked meeting has been opened, and the locked
set has still not been run.

**2026-12-24, about 17:45 Eastern. Two more changes, both prompted by development meetings.** A
disputed answer now has to be disputed again when the roll call is heard once more, because the
speech models do not always return the same words for the same seconds. And the app now takes a
flyer down when the clerk's record says something else was decided than the flyer says (found on
Oakland 9622, item 5.2, where one motion adopted two of four files). The second change cannot move
the score: the score is computed from what the reader produced before any record is consulted, and
a flyer taken down afterwards still counts exactly as it was read.

**2026-12-27, about 23:45 Eastern. The recordings are fetched after all.** The project's owner was
asked how the twelve locked recordings should be brought, and told that fetching them goes against
the video host's `robots.txt` and means saying the program is a browser. He decided that Take One
fetches public council recordings all the same. `scripts/fetch-recording.mjs` then took the sound
of eleven of the locked meetings, and of the development meetings named in the next note, from the
cities' public player, one file at a time. The player refuses the recording of Pittsburgh
2026-11-23 (12160) to everyone ("Permission Denied"), so its sound was taken from the city's own
upload of the same meeting on City Channel Pittsburgh
(https://www.youtube.com/watch?v=SHrNor98_fw). That copy may begin and end at slightly different
moments; nothing in the scoring depends on it. No clerk's record of a locked meeting was opened to
do any of this: the id of each recording is in the public agenda file.

**2026-12-27 and 28. A rehearsal before the locked run.** Before the locked set was run, eight more
development meetings were read for the first time: Pittsburgh 12200, 12150 and 12138, Oakland 9632,
9636 and 9634, Denver 13041 and 13025. Nine more were set aside, to be read and scored but never
studied: Denver 13014, 13009 and 12987, Pittsburgh 12131 and 12124, Oakland 9560, 9559, 9540 and
9538. None of the seventeen is in the locked set; their records are in `data/official/`. The first
reading of the eight, by the reader as it then stood, is kept in `eval/results/first-reading/`:
111 of 188 decisions found, 1,074 of 1,906 member votes right, 7 wrong, 49 blank. So the figure on
the four meetings the reader was built on was indeed its best case. The reader was then changed
where these meetings showed it wanting, and each change is noted here. No recording or transcript
of a locked meeting has been opened, and the locked set has still not been run.

**2026-12-28, about 00:30 Eastern. A note the reader can only half read now costs one item, not
the whole roll call.** On a development meeting (Oakland 9632, first read on 2026-12-27 in a
rehearsal) the reader found 3 of the clerk's 40 rows. The other 37 are the consent calendar, passed
by one roll call, and the clerk stated its motion "noting nos on item 6.33 from Council Member
Ramachandran and no on item 6.34 from Council Members Fife and Wong". The reader does not take a
plural with one name as read, because a name may be missing, and a motion with a note it could not
read was not turned into decisions at all: 37 items were lost to a doubt about one. The doubt was
sound. The clerk's record has two noes on 6.33; on the recording the second is added after the roll
call, in words the reader does not read. The method was changed for every meeting from here on.
When a note names its items and the reader cannot be sure of its members, every member is left
blank on those items, with the note quoted as the reason, and the other items are decided as if the
note were not there. Such an item keeps the result announced for the roll call; when no result was
announced, nothing is stated about it. A note with no item the reader can make out, a list of items
that goes on in words it does not read, or an item that is not part of the motion still stops the
whole roll call, as before. This changes the method after the lock, so it is written down here. It
was prompted by a development meeting. No recording or transcript of a locked meeting has been
read, and the locked set has still not been run. Eight development meetings were read from files
before and after (`npx tsx eval/local.ts`, which leaves out the second and third speech models):
Denver 13100 and 13112, Pittsburgh 12187, 12200 and 12150, Oakland 9622, 9632 and 9636. Seven are
unchanged, vote for vote, and Oakland 9632 goes from 3 rows found to 40 with no wrong vote and
eight blanks, the eight members on 6.33. For that the reader also had to learn one phrase: the
clerk announces "the consent calendar passing with a vote of 7 ayes", and "passing with" is now
read as a result. Without it the consent items of that meeting carry no result and 6.33 is not
found at all.

**2026-12-28, about 01:00 Eastern. A vote noted after the roll call, and a list of names that was
not read whole.** Three more changes to how the reader takes a vote that a clerk notes for a
member, all prompted by the same development meeting (Oakland 9632). First: after that meeting's
consent roll call the clerk says "Noting Council Member 5's no on item 6.33 as well" ("5" is what
the speech model made of a name). The reader looked for notes only in the motion, before the first
name is called, so it never saw this one. The words from the last answer to the end of the
announcement are now read by the same rules. A complete note there is applied like one in the
motion and adds to it; one that names its item and not its member leaves that item blank for
everyone; words that note a vote on nothing the reader can make out stop the whole roll call; and a
note that gives a member another vote than was already stated for them leaves that member blank on
that item. Second: a list of names is no longer read as the names the reader happens to know. "A no
on item 4.3 from Council Members Boone and Quill", where Quill is not on the roster or is how the
speech model wrote a name, was read as Boone alone, and the other member's tab on that item then
showed whatever they answered to the roll call. A plural title with one name, or a list that goes
on to a word the reader does not know, now leaves the item blank for everyone. Third: a fault in
the change noted just above was found and closed. In "a no on item 4.3 from Council Member A and
Council Member B's noes on item 4.4", B was read into the list before it and given a no on 4.3.
Before that change such a roll call was refused whole, so the misreading could not be printed; for
the half hour after it, it could. No development meeting has those words. This changes the method
after the lock, so it is written down here. It was prompted by a development meeting. No recording
or transcript of a locked meeting has been read, and the locked set has still not been run. All
twelve development meetings were read from files before and after (`npx tsx eval/local.ts`, now
with the four added in the rehearsal: Denver 13041 and 13025, Pittsburgh 12138, Oakland 9634).
Every figure is the same before and after, and eleven of the twelve read the same byte for byte.
On Oakland 9632 item 6.33 stays blank for everyone, now with both notes given as the reason.
