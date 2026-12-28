# Take One

**Your city council's last meeting as flyers on a telephone pole. Each flyer is one decision and
each tear-off tab is one member's vote. Tear a tab and hear that member say it, and why, in their
own voice from the recording.**

![A pink flyer stapled to a telephone pole: "Services for residents of Park Avenue supportive housing, FAILED 0 to 12". One tab has been torn off, and beside the flyer is the member's own explanation, with the word being spoken marked. A black sign across the top reads: Colorado, Denver City Council, Mon Dec 21, 2026, 8 decisions.](docs/take-one.jpg)

Denver City Council, December 21, 2026. The council voted a contract down 0 to 12. Tear Amanda
Sandoval's tab and she says why: "it has nothing to do with the merits of the contract".

A council meeting runs three or four hours. What was decided is in a video and a PDF. The next
morning a resident who cares about one thing wants three answers: what was decided, how did my
council member vote, and what reason did they give. Take One answers with the recording itself.

- Live: https://tacit-marlin-861.convex.site
- Measured against the clerks' own vote records: the one real test, run blind, found 236 of 393
  decisions. Revised since, it finds 1,081 of 1,170 on 46 meetings nobody has studied, with 8
  wrong votes in 11,181 stated. [How well it works](#how-well-it-works)
- Build log: [hackathon.md](hackathon.md)
- How it is scored, written before any code: [eval/README.md](eval/README.md)
- The backend, file by file: [convex/README.md](convex/README.md)

Built for [Build Break](https://buildbreak.sh), December 2026.

## Getting around

A state is a street. Each body that votes there has a pole on it, and Congress has the last one.

![The first page. On the left, "Hear how they voted", a few lines on what a flyer and a tab are, "Where do you live?" with a list to pick a state from, and links to Denver, Oakland and Pittsburgh. In the middle, a pink flyer from Denver on a telephone pole, with handwritten notes: "try this one", "one tab, one member's vote", and "take one" pointing at a tab. On the right, a signpost to California, Colorado, Pennsylvania and every state.](docs/first-visit.jpg)

The first page (`/`) says what this is, puts up one real flyer with tabs to tear, and asks where you
live. On a first visit a few handwritten notes name the parts. They leave at the first tear.

![Colorado's street: three telephone poles in a row, signed "Denver CO, City Council", "Colorado, State legislature, Not up yet" and "Washington DC, Congress". The pointer is on a small green flyer on Denver's pole, and a scrap of paper beside it reads "Celebrating 100 years of Denver's flag, adopted, 12 to 0, Go to this flyer".](docs/street.jpg)

- **A state's street** (`/state/co`) has its towns' poles from A to Z, then a place kept for the
  state legislature, marked "Not up yet", and Washington at the far end. A state with no town up yet
  still has Washington.
- **A pole** is one body that votes. Denver City Council's shows one meeting at a time.
- **A flyer** is one decision.
- **A tab** is one member's vote. Tear it to hear them. A torn tab goes in your pocket, and it can be
  put back.
- **Washington** (`/congress/co`) shows one day in Congress. Each flyer is one roll call, and each
  tab is one of that state's own senators or representatives. These tabs have no voice: they give
  the vote and link to the chamber's own file.
- **The sign** across the top of every page says where you are: the state, who votes, the meeting (in
  Congress, the day), and how many decisions are on the pole. Each part opens a list.
- **Rest the pointer on something** on a far pole, or reach it with the keyboard, and it says what it
  is: which decision and how it came out, what a meeting decided, or who votes there. A pointer that
  is only passing over it is not asked anything.
- **Every vote** (`/votes/denver`) is one sheet per council: every decision down the side, every
  member across the top, and how each voted. A name narrows it to one member. A state's members of
  Congress have a sheet too (`/congress/co/votes`).

![Washington's pole on Colorado's street. A yellow flyer reads "Haiti Economic Lift Program Extension Act, FAILED 182 to 150", and its eight tabs are Colorado's representatives, each printed YEA, NAY or NOT VOTING. Denver's pole stands further along, and a signpost points to Colorado's street and to other states.](docs/washington.jpg)

## Ask it from an agent

Take One is also an MCP server, so an AI agent can read how city councils and Congress voted
without opening the site. Point Claude, ChatGPT, Cursor or any other MCP client at:

    https://tacit-marlin-861.convex.site/mcp

It only reads, and it needs no sign-in and no key. Open the address in a browser for a plain-text
guide. In Claude Code: `claude mcp add --transport http take-one https://tacit-marlin-861.convex.site/mcp`.

Nine tools. For city councils: `list_poles`, `get_meeting`, `find_decisions`, `get_member_votes`
and `get_tab` (one vote, with the member's words, the audio clip and a share link). For Congress:
`congress_votes` (the newest roll calls with a state's members on each, or the votes on a
subject), `congress_roll_call`, `congress_member_votes` and `congress_members`.

- An agent is told only what is stored. A blank vote stays blank with its reason, and where the
  recording and the clerk's record differ it gets both. Where a second speech model heard a quoted
  word differently, it gets both hearings, and whether the site marks the difference. Every answer
  carries the links to check it.
- The Congress record is every roll call of the House and the Senate in 2026, copied from the
  chambers' own published files, last on 2026-12-28. No model is involved, and there are no voices for it:
  the House votes by card. On the site it hangs on the Washington pole, at the end of every
  state's street.
- Checked with the official MCP client, which lists the tools and calls each one
  (`npx tsx scripts/try-mcp.ts https://tacit-marlin-861.convex.site/mcp CO`), and Claude Code
  connects to it. Not yet tried from inside claude.ai, ChatGPT or Cursor.
- One address may make 120 calls a minute.

## How a meeting goes up

1. **Fetch the recording.** A script takes the meeting's sound from the city's public player
   (`scripts/fetch-recording.mjs`). The video host's `robots.txt` asks programs to stay out, and its
   media server turns away anything that does not say it is a browser. These are public meetings of
   public bodies, and on 2026-12-27 the project's owner decided that Take One fetches them all the
   same: saying it is a browser, one file at a time, one copy of each.
2. **Listen.** AssemblyAI transcribes it with the millisecond each word starts and ends.
3. **Find the roll calls.** Plain code. A roll call is a run of names, each followed by an answer.
   The code matches each name to the roster, reads each answer and the count the clerk announces,
   and ties the vote to an agenda item.
4. **Hear each roll call again.** "Aye" and "nay" are one syllable each. Two more speech models
   listen to the same seconds, and code compares the three hearings member by member. An answer
   heard two ways is no longer taken as heard: the clerk's count has to settle it, or the tab stays
   blank.
5. **Find what each member said.** The chair names each member before they speak. Code splits the
   debate into turns; a model picks one passage from each member's turn.
6. **Write the flyer.** A model writes a headline in plain words. It is not asked how anyone voted.
7. **Check everything**, then cut each tab's audio out of the recording and post. The cutting is
   done inside Convex by copying whole MP3 frames out of the stored recording.
8. **Hear each quote again.** Once the flyers are up, a second speech model listens to the seconds
   of every quote, and code compares the two hearings word by word. Where the second model heard a
   different word of substance, the tab keeps the printed word, marks it, and says what the second
   model heard. Smaller differences (a repeated word, a filler, "a" for "an") are kept in the
   record and not marked.

All of it happens inside Convex. A 57-minute meeting went from uploaded audio to a posted pole in
about 40 seconds (measured twice: 40.7 and 39.6). A four-hour meeting that had already been
transcribed took about a minute.

## A model proposes. Code checks.

| Check | What it means |
|---|---|
| The words are there | Every quote is found word for word in the transcript, inside a turn that code gave to that member. |
| Two models hear each quote | A second speech model hears the same seconds as every quote, and code compares the two hearings word by word. A word of substance heard two ways stays as printed, with a mark and what the second model heard. A smaller difference (a repeated word, a filler, "a" for "an") is kept in the record and not marked. Neither hearing is picked, and no flyer comes down for it. |
| The name is on the roster | Every tab belongs to a member seated on the day of the meeting, and every member seated that day has a tab. |
| The count adds up | The votes heard agree with the number the clerk announces out loud. |
| The speech models agree | Three models hear every roll call. An answer they hear two ways is not taken as heard. A second hearing can take a vote away; it never adds one. |
| The headline invents nothing | Any number in it appears in the agenda, the item's own documents, or the debate. It says nothing about how the vote went. |
| The clerk agrees | Where a clerk publishes votes, every tab is compared with the record. A difference is shown, not hidden. If the record says something else was decided, the flyer comes down. |

The checks are plain functions in [`convex/checks.ts`](convex/checks.ts). A flyer's life is a state
machine ([`convex/flyers.ts`](convex/flyers.ts)) and the checks are its guards, so a flyer that
fails one cannot reach the pole by any path. When a check fails for one member, that tab is printed
blank with the time to listen at. Take One does not guess.

The second hearing of a quote is the one check that is not a guard. It is made once a flyer is up
([`convex/quotes.ts`](convex/quotes.ts) lists exactly what it takes as the same words), and all it
can do is add a mark.

## How well it works

**The real test was run once, on 2026-12-28. The reader found 60 in 100 decisions.** The test was
fixed before the reader was written: twelve meetings from Denver, Pittsburgh and Oakland, read
blind (the recording, the public agenda and the roster) and scored against the clerks' own records
of every vote ([eval/results/locked.json](eval/results/locked.json), `npx tsx eval/run.ts locked`):

| | Denver | Pittsburgh | Oakland | All |
|---|---|---|---|---|
| Meetings | 4 | 4 | 4 | 12 |
| Decisions found | 100 of 171 | 82 of 86 | 54 of 136 | 236 of 393 (60.1%) |
| Member votes right | 1,238 of 2,133 | 703 of 774 | 417 of 1,088 | 2,358 of 3,995 (59.0%) |
| Member votes wrong | 0 | 0 | 5 | 5 |
| Left blank | 38 | 35 | 10 | 83 |
| In a decision that was not found | 857 | 36 | 656 | 1,549 |

- **When it states a vote it is nearly always right:** 2,358 right and 5 wrong, four of the five in
  one Oakland meeting. A blank is never counted as right.
- **Five meetings hold almost all of the loss.** Denver 13049 and 13060 and Oakland 9578, 9589 and
  9597 account for 147 of the 157 decisions not found, twenty to forty in each. In the other seven
  meetings the reader found 195 of 205.
- **It is lower than the rehearsals said.** The reader failed a first rehearsal (145 of 330
  decisions on nine meetings nobody had studied), was revised, and then had to clear a mark written
  down beforehand on eighteen more unseen meetings before the locked twelve were run. It cleared it
  with 369 of 398 decisions found and one wrong vote. The locked twelve then came in at 236 of 393.
  Unseen meetings differ that much from one another, and two sets of nine were too few to say so.
- **Why, found when the twelve were opened afterwards.** Three causes, none of them a vote misheard:
  - *Oakland, 77 decisions.* In three meetings the reader found the consent calendar and then threw
    the whole vote away, each time because one member's "no" on one item could not be read in full
    (in two of them the speech model wrote her name as "5"). The rule that refuses a roll call it
    cannot read whole was there to prevent a wrong vote. It was far too blunt.
  - *Denver, 70 decisions.* In three meetings the member reading out the block of bills broke the
    list with ordinary speech (a false start, a number begun again, "see back of page"), and the
    reader stopped taking the list there. Every number is in the transcript.
  - *Pittsburgh, 4 decisions.* One roll call was not seen because every "aye" was written "I", and
    two bill numbers were lost where the clerk corrected herself.
- **One thing the score does not show.** In two Pittsburgh meetings (12167 and 12183) the reader
  listed 60 bills under a vote that the clerk has no vote for: bills that were only read and
  referred that day. The score counts the clerk's rows, so these do not lower it, and a flyer would
  have said they passed. In the 21 meetings the reader was built on it happens for 2 bills in 641.
  The scorer is being changed to count it.
- **What happened next** is below. None of it replaces this figure.

### After the test

The twelve were opened, since they can no longer be a blind test, and the three causes were fixed.
The reader also learned who sat on each council on the day of a meeting, so a member not yet seated
no longer gets a tab, and the scorer now counts two things it could not see: bills stated with no
vote in the clerk's record, and decisions stated as passed where the record says the item was not
adopted at that vote.
What is fixed is measured on meetings that nobody has opened: they are scored in totals only
(`eval/README.md` says which they are and how often their totals were looked at).

| | Denver | Pittsburgh | Oakland | All |
|---|---|---|---|---|
| The twelve test meetings, read again by the revised reader | 169 of 171 | 86 of 86 | 134 of 136 | 389 of 393 |
| 46 meetings nobody has studied: decisions found | 542 of 559 | 298 of 334 | 241 of 277 | 1,081 of 1,170 (92.4%) |
| Member votes right | 6,662 of 7,037 | 2,642 of 3,006 | 1,869 of 2,216 | 11,173 of 12,259 (91.1%) |
| Member votes wrong | 3 | 4 | 1 | 8 |
| Bills stated with no vote in the record | 0 of 531 | 1 of 297 | 6 of 247 | 7 of 1,075 |
| Stated as passed where the record says not adopted | 0 | 1 | 1 | 2 |

- **The first row means little.** The reader was changed until it read those twelve.
- **The 46 are kinder than they should be**, and this is the part to read. Five more meetings were
  fetched to stay unseen and were opened instead. Two of them because their totals alone showed a
  block of wrong votes: in an Oakland meeting a vote on taking one item off the consent calendar was
  read as the vote on the whole calendar (45 wrong votes, from a rule added before the test), and in
  a Denver meeting two members were exchanged on a block of 28 bills, where one name was garbled and
  the clerk's count was one short (56 wrong votes). Three more because Oakland's total was the
  weakest. Both faults are fixed, and each fix was measured on the unseen meetings before it went
  in. Nothing says there is not a third. Every meeting on the live site was scored against the
  clerk's record after it was read there, and none has such a block; a meeting with no record yet
  could. And a rule is now kept or dropped by what it does to these totals, so they have been
  chosen on even where nobody has looked inside.
- **Most of the 46 are older than the test meetings were** (late 2025 to October 2026). That is the
  mistake that made the rehearsals mislead. The Denver and Pittsburgh meetings fetched last were
  taken in pairs by date, one to study and one to keep unseen. Every meeting these councils hold
  from now on is a blind test of its own.
- **Oakland is still the weak one:** 241 of 277 on unseen meetings. Its consent calendars used to
  be found and then lost whole over one clause the reader could not read; a doubt now costs the one
  item or the one member it names. What is left there is not yet understood, because nobody has
  opened those meetings.
- **Pittsburgh's fault from the test came back, and was fixed without opening the meetings it was
  in.** Sixteen more Pittsburgh meetings (February to June 2026) were fetched in pairs by date:
  eight to study, eight to stay unseen. The unseen eight came back with 19 bills listed under a
  vote that the clerk has no vote for: the fault of the two test meetings, in a form the first fix
  did not catch and the eight opened to study did not hold. The fix was reasoned out from the
  reader's own code, built with no example to study, and kept because the unseen totals moved: 19
  became 1, seven more decisions were found, and no other unseen set changed in any figure.
- **A flyer no longer says "passed" when the vote was to reject the item or to put it off.** The
  score could not see this until a count was added for it. On the 54 studied meetings nine
  decisions said passed where the clerk's record says the item was not adopted at that vote; now
  none do, and such a vote hangs as its own flyer, stamped REJECTED, CONTINUED or POSTPONED. On
  the unseen meetings two such decisions are left that the fix does not reach.
- **A change that looked safe was merged and taken out again within a quarter of an hour.** It had
  gained on four unseen sets; a fifth, not yet transcribed when it merged, lost thirty decisions to
  it. Since then every change that can refuse a vote or state a new one is built behind a switch
  and measured, switch by switch, on every unseen set before it is fixed in code.

[eval/README.md](eval/README.md) has the list, the scoring, and a dated note for every step,
including the ones that did not go to plan.

On the 54 meetings the reader has been built and revised on (the 21 it began with, the twelve of
the test, and 21 opened since), read from files, it finds 1,623 of 1,643 decisions and states
16,296 of 16,993 member votes rightly, with 23 wrong (`npx tsx eval/local.ts`). That is its best
case, and the test above shows how little it says about a meeting it has not met. Twenty-one of
the 23 are in four places where the clerk's record and the recording themselves differ
([eval/scoring.md](eval/scoring.md) lists them). In one Pittsburgh meeting the record has a member
voting aye on thirteen bills; on the recording he does not answer the opening roll call, the clerk
never calls his name, and the meeting ends with a motion to excuse the absent member. On one
Oakland item the chair says "my 6.14 abstention", and the record gives that abstention to another
member. The reader is not bent to agree with the record, and where such a vote is on a pole the
tab shows both.

Nobody has listened to the clips yet, so a speech model did: each of the 360 clips on the four
poles was cut, fetched from the live site and heard back on its own. All 31 quotes are in their
clips. Of 347 one-word answers, 329 came back as a word of the right kind. The other 18 are a clip
that runs a second into the next name, or the same confusion between "aye" and "nay" that the
clerk's count is there to settle.

## What it is built on

**Convex** is the whole backend: database, file storage for the recordings and the clips, scheduled
work, HTTP, and the site itself.

| Convex piece | Job |
|---|---|
| `@convex-dev/workflow` | One durable run per meeting: listen, read, write, check, cut the clips, post. |
| `@convex-dev/state-machines` | The life of a flyer. The checks are its guards. The diagram on the "how it works" page is drawn from the same rules. |
| `@convex-dev/aggregate` | Tabs torn per tab, flyer and pole, live, without reading rows. |
| `@convex-dev/rate-limiter` | Tearing, flagging and asking need no sign-in, so each is limited per visitor. |
| `@convex-dev/action-cache` | What Firecrawl read of an item's document, kept so that a meeting read again does not ask for it twice. |
| `@convex-dev/presence` | Who is standing at a pole right now. |
| `@convex-dev/static-hosting` | The site. |
| AI Gateway | Every model call, with no provider keys. |

**Partners**

| Partner | Job | Where |
|---|---|---|
| AssemblyAI | Hears the recording: every word with its timing, from its Universal model through the Convex AI Gateway. Its own API, with speaker labels and the members' names as key terms, has had its key since 2026-12-28 and has heard three whole meetings, to test whether its labels can say who is speaking. Not well enough to print a name yet: see "What it cannot do yet". | [`convex/assemblyai.ts`](convex/assemblyai.ts) |
| Firecrawl | Wired in to read the document a clerk attaches to an item (a staff report, a presentation), so a flyer can say what the item does: the clerk's API names the attachments, Firecrawl turns one into text, and the text is kept so a meeting read again does not ask twice. **It has not read one on the live site yet.** It needs a key the deployment does not have: Firecrawl answers a call without one from a laptop, and refuses it (429) from Convex's addresses. See "What it cannot do yet". | [`convex/firecrawl.ts`](convex/firecrawl.ts) |
| Sentry | One trace per meeting across every step. A reader's "this is wrong" is filed as feedback beside it. The nightly job checked in while it ran. On for both deployments since 2026-12-28: every meeting read since then is a trace there. | [`convex/sentry.ts`](convex/sentry.ts), [`convex/corrections.ts`](convex/corrections.ts) |

## What it cannot do yet

- It misses whole blocks of decisions too often. In the real test, five of twelve meetings each lost
  twenty to forty decisions, and in two more it listed bills as passed that were only read and
  referred. Since then it finds 92 in 100 decisions on 46 meetings nobody has studied, and
  Oakland's consent calendars are still where it loses most (see "How well it works").
- Three times since the test, meetings it had never met came back with a fault the studied ones
  did not show: a block of 45 wrong votes, a block of 56, and 19 bills listed as decided that were
  only read. All three causes are fixed, each measured on the unseen meetings. Nothing says there
  is not a fourth: where a clerk publishes a record the poles are checked against it; where there
  is none, such a fault could stand until somebody says so.
- It works on recordings, not live meetings.
- It needs a roll call. A voice vote has no individual voices to find.
- When a motion names its choice by the agenda's own mark ("Option B", "item two"), the reader
  states that piece and nothing about the alternatives. A motion that adopts only some of the
  items put to it in any other words still sounds the same as one that adopts them all. Where the
  clerk publishes a record the flyer is taken down; where there is no record it would stay up.
- Three cities so far: Denver, Pittsburgh and Oakland. Thirty-seven meetings are up, each scored
  against the clerk's record as the live site itself read it. The first four have not been read
  again with the revised reader: as they stand, 136 of their 137 decisions are found with no
  wrong vote but the two where record and recording differ, and a re-read would throw away the
  tabs visitors have torn from them.
- A second speech model hearing a quote shows a doubt. It does not settle it. The printed words
  stay the first model's, and a word can still be wrong: one tab prints "department" where the
  member says "debarment". Where the second model wrote another word of substance, the tab marks
  the word and says what it heard, and Take One never says which is right. A word both models
  mishear the same way is not marked, and a name they spell two ways is. The clip is the record.
- Which differences are marked is a rule, and a rule can be wrong. The first model tidies speech
  as it writes it down, so a word said twice, a false start, a difference of small words only
  ("a" for "an", a dropped "in") and a quote's opening "And" are kept and not marked. A different
  number is always marked, and so is a "not" that only one model heard. The rule and its short
  word lists are at the top of `convex/quotes.ts`, and `get_tab` gives every difference, marked or
  not.
- No flyer has yet been written with its item's document. The line under a headline comes from the
  agenda's own words and from what was said in the room. Firecrawl is wired in to read the staff
  report a clerk attaches, and until 2026-12-28 the code's own comment said that worked without a
  key. It does from a laptop. From Convex's addresses Firecrawl answers 429, the reader returned
  nothing without saying so, and nobody had checked whether a single flyer had its document: none
  had. Every run now counts how many flyers got theirs and says why the rest did not. It needs a
  key.
- Outside Denver most tabs play only the roll-call moment. A member's reasons are quoted only when
  code can tell whose turn it was, and that is harder where the chair does not name each speaker.
  AssemblyAI's speaker labels were tried on three whole meetings for this. Given the roster, the
  service put a name on 27 of 36 Denver turns and 25 of those were right; in Pittsburgh it named
  four of the nine members; a 4.7-hour Oakland meeting came back as seven voices. A name from it
  is a proposal, and nothing is printed from it.
- It fetches recordings against the wishes of the cities' video host, whose `robots.txt` asks
  programs to stay out (see "How a meeting goes up"). That is the owner's decision, made knowingly,
  and it is said here so that nobody has to find it out. Someone still has to start each meeting:
  nothing watches a council's calendar yet.
- Nobody outside the project has checked the voices by ear yet.

## How it was built

The first version was built in one day, 2026-12-24, by AI agents working from one brief while its
owner was away: Claude Fable 5.2 chose the product, wrote the backend and ran the build; Claude
Opus 5.6 built the interface in two passes; a third agent wrote the reader. In the three days
since, the owner has looked at it and said what he could not follow, and the agents rebuilt those
parts: one pole per council, the Congress record, the address for agents, and the way to get
around, twice. The commit history is theirs, in order, including the wrong turns. Two are worth reading: the commit that stopped fetching recordings by
script, and the one that took a rule back out half an hour after adding it.

## Run it

```sh
npm install
npx convex dev            # creates a development deployment and pushes the backend
npm run dev               # the site, with hot reload
npm test                  # the checks, the backend's rules and the reader, on real excerpts
npm run deploy:dev        # the backend and the built site, onto the development deployment
npm run deploy            # lint, test, then the backend and the built site onto production
```

Bringing a meeting in is described in [convex/README.md](convex/README.md).

## Before this

[Council Data Project](https://councildataproject.org) indexed and transcribed council meetings for
search. [citymeetings.nyc](https://citymeetings.nyc) breaks New York City meetings into chapters
with summaries. [MeetingBank](https://meetingbank.github.io) is a research dataset of meetings and
summaries. Take One does one narrower thing: for each vote, each member's own answer and own words,
checked by code against the recording and, where there is one, against the clerk's record.
