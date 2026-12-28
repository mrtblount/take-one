# The backend

Everything Take One does on a server is in this folder, on Convex. A meeting comes in as audio and
goes out as a pole: flyers, tabs, and a clip for each tab.

## The path a meeting takes

| Step | File | What happens |
|---|---|---|
| Listen | `assemblyai.ts` | AssemblyAI transcribes the recording with the millisecond every word starts and ends. With a key, its own API adds speaker labels; without one, the same model family is reached through the Convex AI Gateway. |
| Read | `reader/` | Plain code finds every roll call, matches each name to the roster, reads each answer and the count the clerk announces, and ties the vote to an agenda item. No model is asked. |
| Hear again | `hearing.ts`, `pieces.ts` | Two other speech models hear every roll call, cut from the stored recording. Code compares the three hearings member by member. An answer heard two ways is no longer taken as heard: the clerk's count settles it, or the tab stays blank. A second hearing never adds a vote, and a dispute has to come back when the roll call is heard once more. |
| Write | `extract.ts`, `firecrawl.ts` | A model writes a plain-words headline and picks out one passage of each member's own words. Firecrawl is asked for the document a clerk attaches to the item, for background: once per item, kept in the action cache. It needs a key; without one it reads nothing and the run says so. |
| Check | `checks.ts`, `flyers.ts` | Code checks everything the model returned. A flyer's life is a state machine and the checks are its guards. |
| Cut | `cutter.ts`, `mp3.ts`, `pieces.ts` | Each tab's clip is cut out of the stored recording inside Convex, by copying whole MP3 frames. No audio library and no machine outside Convex. |
| Post | `billposter.ts` | The durable workflow that runs all of the above for one meeting. Each flyer is stapled up as its last clip arrives. |
| Hear the quotes again | `assemblyai.ts`, `quotes.ts`, `tabs.ts` | Once a meeting is posted, one other speech model hears the seconds of each quote: the start of the tab's own clip, up to where the words end. Code compares the two hearings word by word and keeps on the tab where they differ. A difference has to come back when the quote is heard once more. The printed words never change, and no flyer comes down. |

## Where a model is used, and where it is not

A model never decides how anyone voted. Votes come from the roll call, read by code in `reader/`.
Speech models turn sound into words, and three of them hear every roll call; when they disagree
about an answer, code withdraws it instead of picking one.

A model proposes two things in `extract.ts`: a headline with one sentence of explanation, and a
quote for each member who spoke. `billposter.ts` keeps a quote only if `checks.ts` finds it in the
transcript word for word, inside a turn that code (not the model) gave to that member. It refuses a
headline that contains a number nobody said, or a word about how the vote went. Then the guards in
`flyers.ts` run the same checks again before the flyer can move to the pole.

When a check fails, the tab is printed blank with the time to listen at.

The words on a tab are the first speech model's. A second one hears each quote, and `quotes.ts`
compares the two hearings word by word. Where they differ the tab shows both and picks neither.
The top of `quotes.ts` lists exactly what it takes as the same words: letter case and punctuation,
where the spaces fall, a number in digits or in words, "I'm" and "I am", a filler one model leaves
out. Everything else is a difference, two words that sound alike included.

Where a clerk publishes a record, `meetings.ts` compares every tab with it after the meeting has
been read, and shows any difference on the tab. If the record says something else was decided (the
motion passed but an item is recorded as "Not Adopted"), the rules in `flyers.ts` take the flyer
down, and the pole lists it with what the record says.

## What reads and writes for the pages

| File | What it is |
|---|---|
| `poles.ts` | The street, one pole, one tab, the life of a flyer as the rules describe it, and the meetings still waiting for a recording. Each returns exactly a shape in `views.ts`. |
| `counts.ts` | Tearing a tab, and live counts of tabs torn. |
| `tabs.ts` | Saying a tab or a flyer is wrong; which stretches of the recording make each tab's clip; what a second speech model made of each quote. |
| `corrections.ts` | Files a reader's "this is wrong" with Sentry as feedback. |
| `towns.ts` | Ask for your town. |
| `presence.ts` | Who is standing at a pole right now. |
| `http.ts` | A share page for each tab, AssemblyAI's callback, the record for agents, and the site itself. |
| `mcp.ts`, `mcp/` | The record for agents: an open, read-only MCP server at `POST /mcp` with nine tools, limited per caller address. Written by hand, because Convex's own MCP component is for apps where people sign in. |
| `legistar.ts`, `crons.ts` | New meetings on each clerk's public calendar are listed as waiting for a recording. It ran every night until 2026-12-28; both scheduled jobs are switched off in `crons.ts`. |
| `uscongress.ts`, `rollcall/` | Congress: every roll call of the House and the Senate, copied from the chambers' own files and counted against their totals. It looked every hour until 2026-12-28. No recording and no model. On the site it hangs on the Washington pole at the end of every state's street. |
| `schema.ts`, `states.ts`, `views.ts` | The tables, the states a flyer can be in, and the shapes the pages receive. |

## Components, each with a job

Registered in `convex.config.ts`:

| Component | Job |
|---|---|
| `@convex-dev/state-machines` | The life of a flyer: drafted, checked, posted, held, flagged, withdrawn. The checks are its guards, two timers are its deadlines, and each move keeps a running total. |
| `@convex-dev/workflow` | One durable run per meeting, with retries, parallel steps and a wait for an outside event. |
| `@convex-dev/aggregate` | Tabs torn per tab, per flyer and per pole, without reading rows. |
| `@convex-dev/rate-limiter` | Tearing, flagging and asking are open to everyone, so each is limited per visitor. |
| `@convex-dev/presence` | Who is at a pole. |
| `@convex-dev/static-hosting` | The site, served from the same deployment. |

Also used: file storage (the recording in ten-minute pieces, and every clip), scheduled functions, a
cron, HTTP actions, a search index on flyers, typed environment variables, and the AI Gateway.

## How long it takes

The Denver City Council meeting of December 21, 2026 ran 57 minutes. From its audio being uploaded
to its flyers being up: heard in 8 seconds, read in 2, eight flyers written in 14, 93 clips cut in
under 6. Each meeting's own times are at the foot of its page.

## Recordings

The deployed app does not fetch recordings: a script on a laptop does (`scripts/fetch-recording.mjs`),
and hands the sound to `scripts/bring-recording.mjs` and `scripts/ingest-audio.mjs`. The video host
these cities use publishes a `robots.txt` that asks automated clients to stay out; by the owner's
decision of 2026-12-27 the script fetches these public recordings all the same. `legistar.ts` reads
only the clerk's public records API.

## Making a pole

```sh
python3 scripts/snapshot-official.py data/official denver:13100      # the clerk's record
python3 scripts/agenda-only.py data/official/denver-13100.json data/agenda/denver-13100.json
node scripts/bring-recording.mjs denver 13100 ~/Downloads/meeting.mp4   # a file a person downloaded
node scripts/ingest-audio.mjs denver-13100 data/media/denver-13100.mp3  # upload it in ten-minute pieces
node scripts/bring-meeting.mjs denver-13100                             # the council, the meeting, its agenda
npx convex run billposter:begin '{"key":"denver-13100"}'                # listen, read, write, check, cut, post
npx tsx scripts/bring-clerk-record.ts denver-13100                      # afterwards: compare every tab with the clerk's record
```

`scripts/cut-clips.mjs` cuts clips on a laptop with ffmpeg instead. It is only needed for a
recording that was not uploaded with frames that stand alone; the run waits for it.

## Hearing the quotes again

A meeting's run sets this going by itself when the meeting is posted. For quotes that were up
before it existed, or that a listener could not be reached for, run it by hand. It hears only the
quotes that have no second hearing yet, three at a time with a second between, so it is safe to
run again. It goes through the meetings one after another and schedules itself for the next, so
the command returns after the first meeting.

```sh
npx convex run assemblyai:listenAgainToQuotes '{"limit": 3}'   # try it on three quotes first
npx convex run tabs:secondHearings '{}'                         # where it stands, and every difference found, marked or not
npx convex run assemblyai:listenAgainToQuotes '{}'              # every meeting that is up
```

Add `--prod` for the live deployment. Two more, for afterwards:

```sh
npx convex run tabs:compareAgain '{"meetingKey":"denver-13100"}'          # the rules in quotes.ts changed: compare again, no listening
npx convex run tabs:forgetSecondHearings '{"meetingKey":"denver-13100"}'  # have a meeting's quotes heard afresh
```

Every difference is kept, and each says whether a tab marks it (`marked`): only a different word of
substance is marked. `differ` counts the quotes with any difference and `marked` the quotes with
something a tab marks. A hearing kept before marks were weighed has no `marked` on its differences,
and a page takes every one of them as marked until `tabs:compareAgain` has been run for its
meeting. It works from what the second model wrote, which is on the tab, and brings the meeting's
public log in step: run it once for each meeting that has second hearings.

`listenAgainToQuotes` also takes `meetingKeys` (which meetings, in order), `pauseMs` (the wait
between one few quotes and the next) and `listener` (the other of the two other speech models).
