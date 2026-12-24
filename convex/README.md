# The backend

Everything Take One does on a server is in this folder, on Convex. A meeting comes in as audio and
goes out as a pole: flyers, tabs, and a clip for each tab.

## The path a meeting takes

| Step | File | What happens |
|---|---|---|
| Listen | `assemblyai.ts` | AssemblyAI transcribes the recording with the millisecond every word starts and ends. With a key, its own API adds speaker labels; without one, the same model family is reached through the Convex AI Gateway. |
| Read | `reader/` | Plain code finds every roll call, matches each name to the roster, reads each answer and the count the clerk announces, and ties the vote to an agenda item. No model is asked. |
| Write | `extract.ts`, `firecrawl.ts` | A model writes a plain-words headline and picks out one passage of each member's own words. Firecrawl reads the item's own page for background. |
| Check | `checks.ts`, `flyers.ts` | Code checks everything the model returned. A flyer's life is a state machine and the checks are its guards. |
| Cut | `tabs.ts` | The app works out which stretches of the recording make each tab's clip. Someone with the recording cuts them (`scripts/cut-clips.mjs`). |
| Post | `billposter.ts` | The durable workflow that runs all of the above for one meeting, waits for the audio for as long as it takes, and staples the flyers up. |

## Where a model is used, and where it is not

A model never decides how anyone voted. Votes come from the roll call, read by code in `reader/`.

A model proposes two things in `extract.ts`: a headline with one sentence of explanation, and a
quote for each member who spoke. `billposter.ts` keeps a quote only if `checks.ts` finds it in the
transcript word for word, inside a turn that code (not the model) gave to that member. It refuses a
headline that contains a number nobody said, or a word about how the vote went. Then the guards in
`flyers.ts` run the same checks again before the flyer can move to the pole.

When a check fails, the tab is printed blank with the time to listen at.

## What reads and writes for the pages

| File | What it is |
|---|---|
| `poles.ts` | The street, one pole, one tab, the life of a flyer as the rules describe it, and the meetings still waiting for a recording. Each returns exactly a shape in `views.ts`. |
| `counts.ts` | Tearing a tab, and live counts of tabs torn. |
| `tabs.ts` | Saying a tab or a flyer is wrong; the plan for each tab's audio. |
| `corrections.ts` | Files a reader's "this is wrong" with Sentry as feedback. |
| `towns.ts` | Ask for your town. |
| `presence.ts` | Who is standing at a pole right now. |
| `http.ts` | A share page for each tab, AssemblyAI's callback, and the site itself. |
| `legistar.ts`, `crons.ts` | Every night, new meetings on each clerk's public calendar are listed as waiting for a recording. |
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

Also used: file storage (clips), scheduled functions, a cron, HTTP actions, a search index on
flyers, typed environment variables, and the AI Gateway.

## Recordings

The app does not fetch recordings. The video host these cities use publishes a `robots.txt` that
asks automated clients to stay out, so a person downloads each recording from the city's public
player and brings it in. `legistar.ts` reads only the clerk's public records API.

## Making a pole

```sh
python3 scripts/snapshot-official.py data/official denver:13100      # the clerk's record
python3 scripts/agenda-only.py data/official/denver-13100.json data/agenda/denver-13100.json
node scripts/bring-recording.mjs denver 13100 ~/Downloads/meeting.mp4   # a file a person downloaded
node scripts/ingest-audio.mjs denver-13100 data/media/denver-13100.mp3  # upload it in ten-minute pieces
node scripts/bring-meeting.mjs denver-13100                             # the council, the meeting, its agenda
npx convex run billposter:begin '{"key":"denver-13100"}'                # listen, read, write, check
node scripts/cut-clips.mjs denver-13100                                 # cut the audio; the run then posts
```
