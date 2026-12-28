# Hackathon log

- **Project:** Take One
- **Event:** Build Break
- **What it does:** Turns a city council meeting's recording into flyers on a telephone pole: one flyer per decision, one tear-off tab per member, and tearing a tab plays that member's own roll-call answer and words from the recording. Each state's street ends at a pole for its members of Congress, with every 2026 roll call, and an open MCP server lets an AI agent read the same record.
- **Live app:** https://tacit-marlin-861.convex.site
- **Repo:** https://github.com/mrtblount/take-one
- **Frontend:** Convex static hosting
- **Convex deployment:** https://tacit-marlin-861.convex.cloud
- **Components:** @convex-dev/state-machines, @convex-dev/workflow, @convex-dev/aggregate, @convex-dev/presence, @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, firecrawl, assemblyai, sentry
- **Convex features:** schema, tables, indexes, full-text search, queries, mutations, actions, HTTP actions, crons, scheduled functions, file storage, realtime queries, registered components, typed environment variables, AI Gateway
- **Auth:** none
- **AI models:** anthropic/claude-sonnet-5.6 (Convex AI Gateway, writes headlines and picks quotes); assemblyai/universal-3-6-pro, elevenlabs/scribe-v2 and openai/whisper-large-v3-turbo (speech to text, Convex AI Gateway); assemblyai-stt-3-7 (AssemblyAI's own API, behind `ASSEMBLYAI_API_KEY`: whole-recording runs with speaker labels)
- **Started:** 2026-12-24T19:21:34Z
- **Last updated:** 2026-12-28T12:45:00Z

## Partner evidence

- **Convex:** the whole backend: schema, a state machine for each flyer, one durable workflow per meeting, file storage for recordings and clips, live queries, a cron, HTTP actions, the AI Gateway, and the site itself (`convex/schema.ts`, `convex/convex.config.ts`, `convex/flyers.ts`, `convex/billposter.ts`, `convex/http.ts`)
- **Firecrawl:** reads the document a clerk attaches to an agenda item, so a flyer can say what the item does; calls `api.firecrawl.dev` without a key at low volume, and reads `FIRECRAWL_API_KEY` when one is set (`convex/firecrawl.ts`, `convex/extract.ts`)
- **AssemblyAI:** hears every recording: its Universal model, reached through the Convex AI Gateway, gives each word with the millisecond it starts and ends. The second route, AssemblyAI's own API with speaker labels, key terms and a webhook, runs when `ASSEMBLYAI_API_KEY` is set and a meeting is brought with `scripts/ingest-audio.mjs --whole`; it has heard three whole meetings on the development deployment, and the poles are still made from the Gateway route (`convex/assemblyai.ts`, `convex/http.ts`)
- **Sentry:** one trace per meeting across the run's steps, a reader's "this is wrong" filed as user feedback, and a check-in from the nightly cron. It runs when `SENTRY_DSN` is set, and nothing is sent without it (`convex/sentry.ts`, `convex/corrections.ts`)

## Log

### 2026-12-24 - d813c50
Started from the Convex React and Vite starter. Before choosing what to build, proved two things on
the dev deployment: the Convex AI Gateway returns a timing for every word it transcribes, and rules
can run as data on the state-machines component (the probes were removed later). Then fixed the
test before writing any code that could pass it: twelve council meetings from Denver, Pittsburgh
and Oakland, to be read blind and scored against the clerks' own vote records (`eval/README.md`).
Convex features: schema, actions, AI Gateway, registered component (`convex/convex.config.ts`).

### 2026-12-24 - 8f19c44
Built Take One. A meeting's decisions become flyers and each member's vote a tear-off tab that plays
the roll-call moment. A flyer's life is a state machine whose guards are the checks: the count adds
up, each quote is in the transcript word for word, the headline invents no number (`convex/flyers.ts`,
`convex/checks.ts`). One durable workflow per meeting listens, reads, writes, checks and posts
(`convex/billposter.ts`). Speech to text runs through the Convex AI Gateway, with AssemblyAI's own
API behind a key (`convex/assemblyai.ts`); Firecrawl reads the document attached to an agenda item
(`convex/firecrawl.ts`); Sentry tracing and feedback wait for a DSN (`convex/sentry.ts`). Tears are
counted with the aggregate component and limited per visitor (`convex/counts.ts`), and a nightly
cron lists new meetings from each clerk's public calendar (`convex/crons.ts`, `convex/legistar.ts`).
The interface reads live queries and is served by the static-hosting component (`src/`,
`convex/poles.ts`, `convex/http.ts`). Stopped fetching recordings by script when the video host's
robots.txt turned out to disallow it; a person now brings each recording (`scripts/bring-recording.mjs`).

### 2026-12-24 - b5e5c2b
Each tab's clip is now cut inside Convex by copying whole MP3 frames out of the stored recording
(`convex/mp3.ts`, `convex/pieces.ts`, `convex/cutter.ts`). A 57-minute meeting went from uploaded
audio to a posted pole in about 40 seconds. Every roll call is heard by two more speech models, and
an answer they hear differently, twice, is no longer taken as heard: the count the clerk announces
has to settle it, or the tab is blank (`convex/hearing.ts`). For half an hour a second model could
also fill in an answer the first had missed. On its first real run it gave one member the next
member's aye; the comparison with the clerk's record caught it and the rule was removed. A flyer
now comes down when the clerk's record says something else was decided, through a new move in the
state machine (`convex/flyers.ts`, `convex/meetings.ts`). Committed the reader, plain code that
finds roll calls and ties each vote to an agenda item (`convex/reader/`), the scorer (`eval/run.ts`,
`eval/score.ts`), and a second interface pass built against the real poles (`src/`). Four real
poles are up. On the four development meetings the app matches the clerks' records on 1,463 of
1,480 member votes; 2 differ, 7 are blank and 8 are in a decision it did not find
(`eval/results/development.json`). The twelve locked meetings have not been run: they wait for a
person to bring the recordings. Nobody has listened yet, so a speech model heard each of the 360
clips back: all 31 quotes are in their clips, and 329 of 347 one-word answers came back as a word
of the right kind.

### 2026-12-25 - e3d265a
Moved the live site to a production deployment, so later development cannot change what a judge
sees. Production was loaded from a snapshot of the dev deployment: the four poles and the records
behind them, with nothing made while testing, and every component starting fresh. All 360 voice
clips are byte for byte the same there, and the live tear count started again from zero. The site
build now takes its own address from the backend it is built for (`vite.config.ts`), and
`npm run deploy` lints, tests, pushes the backend and uploads the site (`package.json`). The pull
request was merged with its history intact and the repository made public. The whole-meeting
transcripts that the tests and the scorecard run on stay in it (`data/transcripts/`).

### 2026-12-25 - 0953141
A city now has one pole. Until today a pole was one meeting, so Denver stood on the street twice
and a fourth meeting was only named on a board hung on another city's pole. The owner read the
street as cities and asked what a pole was. Now the street is cities, newest meeting first. A
city's pole carries its latest meeting, and the earlier ones are days on the same pole to move
between. Cities out of sight are named on a signpost of their own at the end of the wires
(`src/data/towns.ts`, `src/scene/Distance.tsx`, `src/scene/Days.tsx`, `src/scene/Signpost.tsx`).
People are counted at a city's pole, whichever of its meetings they are reading
(`src/pages/PolePage.tsx`, `convex/presence.ts`). The grouping is one pure function with tests
(`tests/street.test.ts`); the backend's queries did not change.

### 2026-12-27 - e0f9d02
The owner asked for Congress the same way. This is the record only: nothing on the site shows it
yet. Every roll call of the House and the Senate in 2026 (383 and 340, about 199,000 member votes)
is in the database, copied from the chambers' own published files, with the bill each was about
and the Congressional Research Service's summary where one is published (302 bills). No model is
involved. A vote is the word printed beside a member's name, and each roll call is counted against
the totals in its own file: all 723 add up. An hourly cron starts a look unless one is under way.
One action fetches what is missing, keeps a roll call and its votes in one transaction, and
schedules itself again while more remains, so the first run filled the year in 13 runs and five
and a half minutes (`convex/uscongress.ts`, `convex/crons.ts`). The readers are plain code tested
on real files (`convex/rollcall/`, `tests/rollcall/`). It has no voices: the House votes by card,
so there is no spoken answer to cut. On production the first fill took about six minutes, and a
recount there gives the same numbers. Who is sitting now comes from each chamber's own member list,
read once a day (`convex/rollcall/rosters.ts`, `convex/rollcall/seating.ts`). The volunteers' list
first used for that left out a representative who had voted that week.

### 2026-12-27 - 2da05c7
The owner loved the poles and could not tell what he was looking at or how to get around, and
said a judge looking fast would not either. A newcomer could not tell four things: the home page
showed one decision of eight; nothing said that a pole is a council, a flyer one decision and a
tab one member's vote; nothing said where you were; and there was no view of everything a council
voted on. Claude described three ways to fix it. He said the explanation did not make sense
either, and to build the first so he could judge it by looking. He looked on the dev site and
said to go with it. Now a sign across the top of every page gives the address in plain words
(town, who votes, meeting, decisions), and each part opens a list (`src/signs/`). On a first visit
a few handwritten notes name the parts and leave at the first tear (`src/notes/`). The home page
lists the meeting's decisions. `/votes/<city>` is one sheet per council, every decision down the
side and every member across the top, and a name narrows it to one member (`src/pages/Votes.tsx`,
`src/votes/`). The sheet is put together by one pure function with tests (`src/votes/sheet.ts`,
`tests/votes.test.ts`). A flyer reached by a link is pointed out. Front end only: the queries did
not change.

### 2026-12-27 - 2e99359
The record can now be read by an agent. `POST /mcp` on the app's own HTTP router is an open,
read-only MCP server with nine tools: five for the councils and four for Congress
(`convex/mcp.ts`, `convex/mcp/`, `convex/http.ts`). Convex's own MCP component was the first
choice and did not fit: it is for apps where people sign in and approve an agent to see their
private data, and this record is public with no accounts. So the endpoint is written by hand and
limited to 120 calls a minute per caller address by the rate-limiter component
(`convex/counts.ts`). The tools read through the views the pages use, so an agent is told nothing
a page would not show: a blank vote stays blank, and a flyer that was taken down cannot be found.
The official MCP client lists the tools and calls each one against the live address
(`scripts/try-mcp.ts`), and Claude Code connects to it. Not yet tried from inside claude.ai or
ChatGPT.

### 2026-12-27 - 1dbe57e
The owner read a map of the site and said towns from unrelated states side by side made no sense:
"a street should almost be like a state." Now `/` is a landing page with a flyer to tear, and each
state is a street: its councils' poles, then Washington, where the state's senators and
representatives hang a flyer per roll call with their printed votes (`src/street/`,
`src/congress/`). Pointing at a thing says what it is, moving between poles is animated, and torn
tabs go back (`src/tip/`, `src/styles/going.css`). Front end only: the queries did not change.

### 2026-12-28 - b702f41
The real test was run, once. Twelve meetings chosen before the reader was written were read blind
by the deployed pipeline and scored against the clerks' own records: 236 of 393 decisions found,
2,358 of 3,995 member votes right, 5 wrong (`eval/results/locked.json`). It is published as it
fell, with its causes and with sixty bills the score does not count (`README.md`, the how-it-works
page). Thirty-nine other meetings were read first, and the eighteen of them that nobody had studied
had said 93 in 100; `eval/README.md` dates every step. The reader was revised nine times on the way
(`convex/reader/consent.ts`, `unnamed.ts`, `count.ts`), and the recordings are fetched by the
app's own script (`scripts/fetch-recording.mjs`). Also live: a torn tab's card fits any window and
a long quote scrolls inside it, following the voice (`src/tear/Roll.tsx`, `src/tear/follow.ts`);
a second speech model hears every printed quote and the tab marks a different word of substance
(`convex/quotes.ts`); Sentry receives the nightly check-in and errors from both deployments
(`convex/sentry.ts`).

### 2026-12-28 - cce6d21
After the test the reader was revised on what it showed, and every rule that can state or refuse a
vote was measured, alone, on meetings nobody has opened before it merged (`eval/README.md` dates
each step). On 46 such meetings it now finds 1,081 of 1,170 decisions with 8 wrong votes. New in the
reader: who sat on the council on the meeting's own day (`convex/reader/roster.ts`), a consent
calendar that loses one item instead of the whole vote (`convex/reader/consent.ts`), block lists
read past ordinary speech and committee papers kept apart from the bills voted on
(`convex/reader/link.ts`, `convex/reader/rollcalls.ts`). The scorer counts two more things: bills
stated with no vote in the clerk's record, and decisions stated as passed that the record says
were not (`eval/score.ts`). A vote to reject an item or to put it off now hangs as its own flyer,
stamped REJECTED, CONTINUED or POSTPONED (`convex/billposter.ts`, `convex/checks.ts`,
`src/flyer/votes.ts`). Thirty-seven meetings are on the live site, each scored against the clerk's
record as the site itself read it (`scripts/bring-clerk-record.ts`).
