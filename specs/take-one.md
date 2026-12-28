# Take One

**Your city council's last meeting as flyers on a telephone pole. Each flyer is one decision and
each tear-off tab is one member's vote. Tear a tab and hear that member say it, and why, in their
own voice from the recording.**

An entry for Build Break (buildbreak.sh), week 2. Started 2026-12-24. Tracked in Linear team CVX.

## Who it is for

A resident who cares about one thing (a bike lane, a rezoning, a pay raise) and could not sit
through Tuesday's four-hour council meeting. On Wednesday morning they want three answers: what
was decided, how did my council member vote, and what reason did they give. Today the answer is a
four-hour video and a PDF of minutes.

## What a visitor sees

Every page answers the same address, and any part of it can be changed: where (the state), who votes
(a town's council, or Congress), when (the meeting, or the day in Washington), what (one decision),
and whose vote (one member). A state legislature would use the same line.

1. **The sign.** A black street sign across the top of every page gives that address in plain
   words: State, Who votes, Meeting (or Day), and how many decisions are on the pole. Each part opens
   a list. Who votes lists the poles on this state's street, so from Pittsburgh's pole Congress opens
   Pennsylvania's members without asking. On a tab's page the sign runs down to the decision and the
   member.
2. **The first page** (`/`). What Take One is in a few lines, and one real flyer from the council
   meeting that is newest on the site. On a first visit a few handwritten notes name the parts and
   leave at the first tear. One tab is asking to be torn. Tear it: the tab comes off, the member's
   voice plays with the words lighting up as they are spoken, and the tab drops into the visitor's
   pocket. No sign-up, nothing to upload, and nothing is generated while they wait. Beside the flyer:
   "Where do you live?", and links straight to each council's pole. Below it: a search, and every
   state, D.C. and the territories on one sheet.
3. **A state's street** (`/state/<state>`). Every pole in that state, seen from far enough back to
   take them all in: its towns from A to Z, a place kept for the state legislature ("Not up yet"),
   and Washington at the far end. A state with no town up yet still has Washington.
4. **A council's pole** (`/pole/<meeting>`), showing one of its meetings. A name plate says who votes
   there ("Denver, City Council"). The latest meeting is on top and the earlier ones are days on the
   same pole. From seven meetings on, the days fold under their years and months. No pole has that
   many yet. The meeting's decisions are listed beside the pole with their results. Each decision is
   a flyer: a headline in plain words, a stamped result with the count (ORDERED PUBLISHED 8 TO 5), and
   a fringe of tabs, one per member, printed with the name and AYE, NAY or ABSENT. Items passed
   together on a consent agenda share one flyer. A vote that put an item off or turned it down is
   stamped with what became of the item (CONTINUED 5 TO 3, REJECTED 7 TO 0), never PASSED, and a line
   under the gist says what the vote was ("A vote to reject it"), because an aye there is an aye
   for that motion and not for the item. A flyer reached by a link is pointed out ("this
   one"). At the foot of the pole there is a search. The other poles in sight are the ones on the
   same street, and a signpost points to the whole street and to other states. On a wide screen it
   always ends above the pocket. In a low window it moves up, and signs there is still no room for
   are folded into one ("And 3 more") that opens the list of every state. A pole with no room under
   it for the signpost has a sign on it instead.
5. **Washington's pole** (`/congress/<state>`, and `/congress/<state>/<day>`). One day in Congress.
   Each flyer is one roll call, and each tab is one of that state's own senators or representatives,
   printed YEA, NAY, NOT VOTING or PRESENT. Votes on procedure wait behind a button. A torn tab has no
   voice and says so. It gives the member, the vote, the chamber's own file, and the office's phone
   number where the record has one. No model writes any of it.
6. **Pointing at a thing.** A pointer resting on something along the street, or the keyboard reaching
   it, brings up a scrap of paper that says what it is: a small flyer on a far pole gives its
   decision and how it came out, a date gives what that meeting decided, and a pole's name gives who
   votes there. Resting is lying still on it for a quarter of a second. A pointer on its way across
   brings up nothing, and neither does a page that changes or scrolls under a pointer that is not
   moving. The keyboard gets the paper at once, and Escape puts it down.
7. **Moving.** The pole's name travels to the pole in front of the visitor and the street goes by.
   Going on comes from the right, Back returns the way they came, and a newer or older meeting slides
   the paper while the pole stands still. A move to a pole waits for what hangs on it, for 0.6 of a
   second at most, so that the paper is there to be seen arriving. On a slower line the pole comes
   bare and its paper slides on when it gets here. None of it moves for anyone who asks for reduced
   motion.
8. **Every vote** (`/votes/<city>`). One sheet per council: every decision down the side, grouped
   by meeting, every member across the top, and how each voted. A blank answer stays blank and
   says why. A name narrows the sheet to one member. On a phone each decision lists the names by
   vote. A state's members of Congress have a sheet of their own (`/congress/<state>/votes`).
9. **A tab** (`/tab/<id>`). The shareable page for one torn tab: the member, the vote, the words,
   the clip, a link to that moment in the official recording, the clerk's record, all of that
   member's votes, and what was checked. A word of substance a second speech model heard
   differently has a dotted line under it and a note that says what was heard. Pressing the word
   plays the voice from just before it. A smaller difference is not marked, and what was checked
   says how many of those are kept.
10. **The pocket.** The tabs this visitor has torn, kept in the browser. They can be put back one at a
    time or all at once, and a flyer with tabs missing says "You tore 3 of these. Put them back."
11. **How it works** (`/how`). The checks, the measured result against the clerks' records, what it
    cannot do yet, and the life of a flyer drawn from the rules that run it.
12. **Ask for your town** (`/ask`). A short form. Requests are counted publicly.
13. **For an agent** (`POST /mcp`). The same record through the Model Context Protocol: open,
    read-only, no sign-in. Nine tools, five for the councils and four for Congress. An agent is
    told only what a page would show.

## How a meeting goes up

The recording is public and so, in some cities, is the clerk's record of every vote. Take One reads
the recording; the clerk's record is the answer key.

0. **Fetch the recording.** A script takes the meeting's sound from the city's public player
   (`scripts/fetch-recording.mjs`). The video host these cities use asks robots to stay out
   (`robots.txt` disallows every automated client but a few search engines) and its media server
   turns away anything that does not say it is a browser. Since 2026-12-27, by the owner's decision,
   Take One fetches these public recordings all the same: saying it is a browser, one file at a
   time, one copy of each. Before that a person downloaded each file.
1. **Listen.** The official recording's audio is transcribed with the millisecond each word starts
   and ends (AssemblyAI). With AssemblyAI's own API the transcript also carries speaker labels and
   is primed with the members' names.
2. **Find the roll calls.** Plain code. A roll call is a run of names each followed by an answer
   (aye, no, here). The opening attendance call teaches the order of names and how the transcript
   spells them; every later call is matched to the roster by that order.
   **Then hear each one again.** "Aye" and "nay" are one syllable each, and a speech model can hear
   one as the other. Every roll call is cut out of the stored recording and heard by two other speech
   models. Code compares the three hearings member by member. An answer any of them heard
   differently is no longer taken as heard: the count the clerk announces has to settle it, or the
   tab is printed blank. The tab says what each model heard. A second hearing only ever withdraws
   confidence. It never adds a vote, and a dispute has to come back when the roll call is heard once
   more.
3. **Tie each roll call to an item.** The clerk reads the file number before the call and the
   chair announces the result after it. Both are matched to the agenda.
4. **Find each member's remarks.** Between an item reaching the floor and its roll call, the chair
   names each member before they speak. Code splits the debate into turns; a model picks, for each
   member who spoke, one short passage that states their position, and must quote it exactly.
5. **Write the flyer.** A model writes a plain-words headline and one sentence on what the item
   does, from the agenda text and the debate.
6. **Check everything.** See below. What fails is not guessed: the tab is printed blank with the
   time to listen at.
7. **Cut the clips and post.** Each tab's audio is cut from the official recording, inside Convex,
   by copying whole MP3 frames out of the stored audio. Each flyer goes up as its last clip arrives.
8. **Hear each quote again.** Once a meeting is posted, a second speech model hears the seconds of
   every quote: the start of the tab's own clip, up to where the words end. Code compares the two
   hearings word by word. Where the second model heard a different word of substance, the tab
   keeps the printed word, marks it, and says what the second model heard. Smaller differences (a
   repeated word, a filler, "a" for "an") are kept in the record and not marked. A difference has
   to come back when the quote is heard once more. Nothing is replaced and no flyer comes down: the
   clip is the record.

### The checks (code, not a model)

- **The words are there.** Every quote on a tab is found word for word in the transcript, inside
  that member's turn.
- **The name is on the roster.** Every tab belongs to a seated member.
- **The count adds up.** Ayes, noes and absences equal the seats, and the ayes equal the number the
  clerk announces out loud ("8 ayes").
- **The headline invents nothing.** Any number in a headline or summary appears in the agenda text
  or the transcript of that item.
- **The speech models agree.** Three models hear every roll call. An answer they hear two ways is
  not taken as heard.
- **Two models hear each quote.** A second model hears every quote, and a word of substance the
  two hear differently is marked on the tab with both hearings. Every difference is kept, marked
  or not. This one is not a guard: it is made after the flyer is up, and it only adds a mark.
- **The clerk agrees.** Where the clerk publishes votes, each tab is compared with the record. A
  difference is shown, not hidden. Where the record says something else was decided (a motion that
  passed without adopting every item put to it), the flyer comes down, with what the record says.

### The measured claim

`eval/README.md`, committed before any extraction code: twelve locked meetings from Denver,
Pittsburgh and Oakland, run blind (recording, agenda and roster only), scored against the clerks'
records. Other meetings are used for development: the clerks' records for eight, the recordings
for four of them. Their result is published too, marked as the reader's best case.

## How it is built

React 19 and Vite, served from Convex static hosting. Everything else is Convex.

### Tables

| Table | What it holds |
|---|---|
| `cities` | A council: slug, name, state, seats, where its records and recordings live. |
| `members` | A seated member, and every spelling the transcripts have used for the name. |
| `meetings` | One meeting: date, links to the clerk's page and the official recording, length, where it is in its life. |
| `transcriptChunks` | Ten minutes of words with their timings. |
| `flyers` | One decision: file number, headline, what it does, result and counts, when the roll call happened, the checks, its state. |
| `tabs` | One member's vote on one flyer: the vote, the roll-call moment, the remark and its word timings, what a second speech model heard of it, the clip, the checks. |
| `tears` | One visitor tearing one tab (for the pocket and the live counts). |
| `corrections` | A visitor saying a tab or flyer is wrong. |
| `asks` | A request for a town. |
| `runs` | Each step of turning a meeting into a pole, with its timing and cost. |
| `rollCalls`, `ballots` | Congress: one roll call of the House or the Senate as the chamber printed it, and one member's vote in it. |
| `legislators`, `bills` | Congress: a member with their office and phone, and a bill with its official summary and subjects. |
| `congressWatch` | One row: when Congress's files were last looked at, and whether a look is under way. |

### Convex features and components, each with a job

- **State machines** (`@convex-dev/state-machines`): the life of a flyer. Drafted, checked, posted;
  or held with the reasons; flagged by a visitor; corrected or withdrawn. The checks are the
  guards, so a flyer cannot reach the pole unless they pass, and the diagram on `/how` is drawn
  from the same rules.
- **Workflow** (`@convex-dev/workflow`): one durable run per meeting (listen, read, write, check,
  post), with retries and a live step list.
- **Workpool** (`@convex-dev/workpool`): bounded parallel work across chunks and items.
- **Aggregate** (`@convex-dev/aggregate`): tabs torn per tab, flyer and pole, without counting rows.
- **Presence** (`@convex-dev/presence`): who is standing at a pole right now.
- **Rate limiter** (`@convex-dev/rate-limiter`): tears, corrections and asks.
- **Static hosting** (`@convex-dev/static-hosting`): the site, from convex.site.
- File storage (clips), HTTP actions (share pages with preview cards, webhooks), scheduler, crons
  (a nightly look at each council's calendar through the clerk's public API; new meetings are listed as waiting for a recording), full-text search over flyers, AI Gateway (models).

### Partners, each with a job

| Partner | Job | Works before its key arrives? |
|---|---|---|
| AssemblyAI | Hears the recording: words and timings for hours of many voices, speaker labels, member names as key terms. | Words and timings, yes, through the Convex AI Gateway. Speaker labels and key terms need the key. |
| Firecrawl | Reads the document a clerk attaches to an item, so a flyer can say what the item does in plain words. | Not without a key: Firecrawl refuses unkeyed calls from Convex's addresses (429). Found on 2026-12-28, when no live flyer turned out to have its document. |
| Sentry | One trace per meeting across every step and model call; "this tab is wrong" is filed as feedback tied to the trace that made the tab; a monitor on the nightly job. | No. |

No other partner is claimed unless it is doing real work in the app by submission.

### Where things live

`convex/` is laid out so that the files worth reading first sort first.

| Path | What it is |
|---|---|
| `convex/schema.ts`, `convex/convex.config.ts` | Tables; components and typed environment. |
| `convex/assemblyai.ts` | Speech to text (Node). |
| `convex/checks.ts` | The checks. Pure functions, no Convex imports. |
| `convex/corrections.ts` | "This is wrong": stored, and filed with Sentry. |
| `convex/crons.ts` | The nightly calendar look. |
| `convex/extract.ts` | The model steps (headline, remark choice), traced (Node). |
| `convex/firecrawl.ts` | The document attached to an item, read once and kept. |
| `convex/flyers.ts` | The flyer's rules (state machine) and its functions. |
| `convex/http.ts` | Share pages, webhooks, the static site. |
| `convex/legistar.ts` | The clerk's record. |
| `convex/pipeline.ts` | The workflow. |
| `convex/poles.ts`, `convex/tabs.ts` | What the pages read; tearing a tab. |
| `convex/reader/` | Pure code that reads a transcript: roll calls, names, turns, items. |
| `src/` | The site. |
| `scripts/` | Take the audio out of a recording a person downloaded, cut it, upload, cut clips; snapshot a clerk's record. |
| `tests/` | Vitest. Reader tests run on real transcript excerpts in `tests/fixtures/`. |
| `eval/`, `data/official/` | The locked evaluation; development records. |

## Look and voice

A telephone pole with photocopied flyers. Fluorescent copy paper (pink, canary, green), heavy
condensed wood-type headlines, photocopier grain, rusted staples, the corners of older flyers
underneath, hand-cut tab fringes that curl and tear. No cards, no rounded corners, no gradients, no
emoji. The result is carried by a stamped word and the paper colour together, never colour alone.
An item that was rejected is on pink, like one that failed. One that was put off is on plain white:
it neither passed nor failed.
Motion honours reduced-motion settings.

Copy is plain and short and says what something does for the reader. No hype. It never guesses:
when Take One does not know, it says so and gives the time to listen at.

## Rules that do not bend

- A tab never plays a voice the checks did not pass. A failed check prints a blank tab.
- Nothing about how someone voted is written by a model. Votes come from the roll call.
- The locked evaluation meetings are never used to develop or tune anything.
- No secrets in the repository. Keys live in the Convex deployment's environment.
- The headline describes; it does not take a side.

## Week 2 scope

In: three cities' poles carrying four meetings (Denver 2026-12-14 and 2026-12-21, Pittsburgh
2026-12-17, Oakland 2026-12-01),
tearing, clips, word-timed captions, pocket, share pages, `/how` with the measured result, asking
for a town, live counts, search across every flyer, the durable pipeline, the flyer state machine.

Also in: every roll call of the House and the Senate in 2026, copied from the chambers' own files each
hour (`convex/uscongress.ts`), on the Washington pole at the end of every state's street. Votes only.
The House votes by card, so there are no spoken answers to cut.

Later: live meetings as they happen; a corrections desk with organisations, roles and an audit log;
a member's year of votes; cities that do not use Legistar or Granicus.

## Decisions to review (made by Claude on 2026-12-24 while Tony was away)

On 2026-12-25 Tony settled items 6, 9, 14 and 16, and said merges and deploys no longer wait for him.

1. **The product.** Take One, chosen from 19 concepts by a panel of six simulated judges. Claude's
   own first idea, a live referee for meetings, ranked 18th and was dropped.
2. **The stack.** Vite and Convex static hosting rather than Next.js and Vercel, because last
   week's winner and the organisers' own apps are served this way, and it keeps all server code
   in `convex/`, which is what the automated reviewer reads.
3. **Partners.** AssemblyAI, Firecrawl and Sentry. Hedra, WorkOS and the rest are left out for
   week 2 rather than added thinly. A talking Hedra presenter was considered and rejected: real
   voices are the point.
4. **The look.** A telephone pole with photocopied flyers.
5. **The cities.** Denver, Pittsburgh and Oakland, because their clerks publish each member's vote
   and their recordings can be downloaded.
6. **Repository.** Public at `github.com/mrtblount/take-one` since 2026-12-25, on Tony's word. Pull
   request 1 was merged with a merge commit, not a squash, so the commit hashes `hackathon.md` cites
   are on `main`, which is the branch judges read.
7. **Convex project** `build-break` in Tony's personal team: a production deployment that serves the
   live site, and the dev deployment the work is done on.
8. **Spend so far.** Convex AI Gateway transcription, about $0.30 per hour of meeting, plus the
   second listens and the writing model on every run. Each meeting was run several times today.
   Claude's rough estimate for the day is $15 to $25 in all, most of it the writing model on about
   thirty runs. It is an estimate: the Convex dashboard has the real figure.
9. **Recordings and robots.txt.** On the first afternoon a script fetched four recordings from the
   cities' video host (Granicus). Its `robots.txt` asks automated clients to stay out, which Claude
   read only afterwards. Claude stopped, removed the script, and changed the design so a person
   brings each recording. Tony decided on 2026-12-25 that the four recordings are used for the
   public poles as they are. On 2026-12-27 he decided the rest: asked how the twelve recordings of
   the locked evaluation should be brought, knowing that fetching them goes against the host's
   `robots.txt` and means saying the program is a browser, he answered "just grab them... it's on me".
   The script came back as `scripts/fetch-recording.mjs`, and every public sentence that said Take
   One does not fetch recordings was changed to say that it does.
10. **Three speech models on every roll call.** Found on the Denver meeting of 2026-12-14: the first
    model wrote "Torres? Aye." on two amendments the clerk announced as failing with seven nays;
    two other models hear "Nay." The second listen costs a few cents a meeting through the Convex AI
    Gateway and adds some seconds to the read. It can only withdraw confidence, never add a vote.
11. **One model writes; none decides.** Claude Sonnet 5.6 writes headlines and picks quotes. A
    second, faster model was planned for tying a roll call to an agenda line when code could not.
    The development meetings never needed it, so it was left out rather than shipped unused.
12. **A second hearing never adds a vote.** For half an hour it could: an answer only another model
    made out counted once the clerk's count confirmed it. On its first real run it gave one member
    the next member's aye, because that model had dropped a name, and the count was the same either
    way. The comparison with the clerk's record caught it and the rule was removed. Those tabs are
    blank.
13. **The clerk's record can take a flyer down.** One Oakland motion put four files to one roll call
    and adopted two. The recording gives all four the same vote; the record says "No Action Taken"
    and "Not Adopted" for the other two. The flyer is withdrawn with what the record says, and
    listed under the pole with the reason. In a city with no published record it would stay up,
    which is a limit of reading a recording alone. With item 26 that motion is read from its own
    words ("…and to adopt Option B") and its flyer carries the two files it adopted. The rule stands
    for every case the words do not settle.
14. **The live URL is the production deployment** since 2026-12-25, so later development cannot
    change what judges see. Production was loaded from a snapshot of the dev deployment: the four
    poles and the records behind them, with every voice clip byte for byte the same, and nothing
    made while testing. Each Convex component started fresh there. Its tear count started at zero;
    two tears on Pittsburgh tabs were made while checking (2026-12-25 and 2026-12-27). The dev
    deployment stays up, and its tear counts still include the tears made while testing.
15. **A demo video and a screenshot were rendered by code** (a headless browser driving the live
    site, with each voice clip laid in at the moment the page played it). They are on the laptop,
    not in the repository, for Tony to upload if he wants them.
16. **Whole-meeting transcripts stay in the repository** (`data/transcripts/`). They include
    residents who spoke at public comment, by name. Claude first leaned toward taking them out.
    Tony decided on 2026-12-25 to keep them: the meetings are public and already published by the
    cities, and the tests and the scorecard cannot be re-run without them. The live app shows only
    council members' words.
17. **One pole per city.** Until 2026-12-25 a pole was one meeting. Tony read the street as cities,
    saw Denver twice and Oakland named on a board on a Denver pole, and asked what a pole was.
    Claude asked him to choose between one pole per city, clearer labels on one pole per meeting,
    or no change yet. He did not answer within five minutes, so Claude went ahead with one pole per
    city, which is how he had read it and what "ask for your town" already implied. The interface
    work was done by Opus 5.6 at full effort, as Tony asked for all design work. To undo: revert
    the pull request for CVX-14 and run `npm run deploy`.
    **Replaced in part by item 22:** each council still has one pole, but a pole is now any one body
    that votes, and only the poles of one state stand on a street together.
18. **The Congress record.** On 2026-12-25 and 12-26 Tony asked whether all of Congress could be
    pulled in and kept current. Claude checked the sources (both chambers publish every roll call
    as a file a program may read) and asked him what to build before the week closed. He did not
    choose, and said to keep running what was already being built. So the record was built and
    nothing else: 383 House and 340 Senate roll calls for 2026, each counted against its own
    file's totals, refreshed hourly. Who is sitting, and each member's name, district, office and
    phone, come from the House Clerk's and the Senate's own member lists, read once a day; a
    volunteers' public list fills in what those do not carry. How Congress and states should
    appear on the street is his to decide and is not built. To undo: revert the pull request for CVX-18, run
    `npm run deploy`, and the five Congress tables can be cleared.
    **"Not built" is replaced by items 21 and 22:** Congress is on the street since 2026-12-27.
19. **A sign, notes, and one sheet of every vote.** On 2026-12-27 Tony said he loved the poles and
    wanted their look kept, but could not tell what he was looking at or how to get around, and
    that a judge looking fast would not either. He wanted that settled before anything else,
    including how someone would go through everything a town voted on over months. Claude
    described three directions. Tony said the explanation did not make sense to him, and to build
    the first so he could judge it by looking. Opus 5.6 built it: the sign that gives the address
    on every page, handwritten notes on a first visit, the meeting's decisions on the home page,
    plain words in every label (meeting, decision, vote), and the sheet of every vote. Two things
    changed in the look: on a laptop the pole and its first flyer are drawn a little smaller so the
    tabs fit under the sign, and the search box moved from the left column to under the flyer. It
    went to the dev site first. Tony looked and said "we'll go with it", and it went live the same
    day. To undo: revert the pull request for CVX-21 and run `npm run deploy`.
    **Replaced in part by item 22:** the sign now begins with the state and not the town, and the home
    page is a first page with one flyer on it. The meeting's decisions are listed on the pole's own
    page. The notes, the plain words and the sheet of every vote stay.
20. **An open MCP server, written by hand.** Tony's idea of 2026-12-25: "We'll make an MCP out of
    it." Convex's own MCP component was the first choice and did not fit: it is for apps where
    people sign in and approve an agent to see their private data, and this record is public with
    no accounts. So `POST /mcp` is a small open endpoint, read-only, limited to 120 calls a minute
    per caller address. The address is hashed before it is used to count, with no secret in the
    hash, so that is a light cover and not anonymity. A `.mcp.json` at the root offers the server
    to anyone who opens the repository with a coding agent. To undo: revert the pull request for
    CVX-19 and run `npm run deploy`.
21. **Congress on the street.** Tony asked how someone would get around state and federal votes.
    Claude built the most likely answer on the dev site so that he could judge it by looking: one
    pole for Washington, with a tab for each of a state's own senators and representatives. He looked
    on 2026-12-27 and asked for it to be merged. A pole shows one day, the way a council's shows one
    meeting. Decisions hang first and votes on procedure wait behind a button. Headlines are the
    chamber's own short line, since no model writes here, so some still read like legal text. D.C. and
    the territories open on the last day their member had a vote. Its separate page for picking a
    state (`/congress`) was replaced by item 22. To undo: revert the pull request for CVX-22 and run
    `npm run deploy`, after undoing item 22, which is built on it.
22. **A state is a street, with a first page before it.** On 2026-12-27 Tony read a map of the site's
    navigation and said what did not work: towns from unrelated states stood side by side, nothing
    showed that you had moved to another pole, the small things on a far pole said nothing when
    pointed at, dates would not scale, and the site opened inside the app with no landing page. He
    looked at this on the dev site and asked for it to be merged. It went live the same day. To undo:
    revert the pull request for CVX-25 and run `npm run deploy`. The smaller decisions in it:
    - **The order on a street** is towns A to Z, then the state legislature's place, then Washington.
      Every state's street ends in Washington.
    - **The empty legislature pole** is listed under Who votes as "Not up yet" but is never one of the
      poles in sight from a pole, so the nearest pole always has something on it. D.C. and the
      territories have no legislature place.
    - **The state remembered for a visitor** is the last street they visited.
    - **"City Council" is a fixed word** for a town's pole. The street's query does not carry each
      body's own name yet.
    - **`/congress` goes to "Where do you live?"** on the first page. The separate picker is gone.
    - **Dates fold from seven meetings on** (`MANY` in `src/time/years.ts`).
    - **Movement uses the browser's view transitions**, through React Router's `viewTransition`. In a
      browser that has none, pages simply change.
    - **The bare wood of a far pole is no longer a link.** The things on it are.
    - **On a phone** some lines are hidden and the sign shortens ("On pole 8").
    - **Every flyer is 6 to 12 px taller**, to keep room for the "You tore" line without the page
      jumping.
    - **The first page's example** is a flyer that still has a voice for this visitor to tear, for as
      long as there is one on that pole.
    - **"Take another" points at any voice still left on the flyer.**
23. **A second hearing of every quote** (CVX-11, 2026-12-28). Tony's word on the list of what the
    app cannot do: "Not working is not acceptable." The design was given; these are the calls made
    inside it. To undo: revert the pull request for CVX-11 and run `npm run deploy`. The field on
    old tabs is optional and can stay.
    - **Which model.** ElevenLabs Scribe, the first of the two other listeners. On a roll call
      already heard by all three, the third model wrote one sentence dozens of times over
      (`tests/fixtures/denver-13100-late-second-listens.json`). It can still be asked for by name.
    - **Which audio.** The start of the tab's own clip, up to the end of the words. The clip goes on
      to the roll call, so it is cut short before it is sent. The same works for the tabs already up.
    - **When.** Right after a meeting is posted, scheduled by the posting itself and not as a step
      of the run. A listener that cannot be reached then holds nothing up and fails nothing, and the
      run's steps do not change under a run that is in flight. A flyer can be up for a few seconds
      before its marks arrive.
    - **A difference has to come back.** A quote heard differently is heard once more, and only a
      difference at the same place both times is kept, as with a roll call.
    - **What is the same.** Listed at the top of `convex/quotes.ts` and tested one by one. Two
      words that sound alike are a difference. So is a name spelled two ways.
    - **Which differences are marked** (CVX-38, 2026-12-28). On the first 31 quotes heard twice,
      nine differed and only two had a different word: the other seven were the first model
      tidying speech. Nine marks in 31 quotes would teach a reader to ignore the mark. So every
      difference is still kept, and each says whether a tab marks it: only one with a word of
      substance on either side. Kept and not marked:
      - words only one model wrote that repeat or restart what is printed next to them: a word or
        phrase said twice, a false start of two to four words that ends in the same word with at
        least half of its words said again, a word begun before the whole word, with "you know"
        or "I mean" between or not;
      - a difference of small words only: a, an, the, and, or, but, so, that, to, in, of, on, at,
        by, for, as;
      - a quote's first word when it is only "And", "So" or "But".

      A number is never a small word, and neither is a word that turns a sentence round (no, not,
      never, none, nor, neither, nothing, nobody, nowhere, cannot, without, and every contraction
      of "not"): "can" for "can't" is marked, and a restart is marked when it has a number or a
      "not" that the words after it do not. Where a place has a word of substance, the mark is on
      that word and a small word beside it is kept as a difference of its own. The nine are in
      `tests/fixtures/second-hearings-live.json` and come out as Lewis's two "department" marked,
      Hinds's "us" marked and his restart not, and the other six unmarked. Far apart counts marked
      differences only, and a word of substance has to come back as one. What the second model
      wrote at a place is kept without its fillers and stumbles ("debarment" for "deb-debarment"),
      and everything it wrote is kept as it was. A hearing kept before this takes its marks from
      `tabs:compareAgain`. `get_tab` gives every difference with `marked`, and the record's version
      goes to 1.3.0. To undo: revert the pull request; the extra field on a kept difference is
      optional and can stay.
    - **More than a third of the words, or more than four places,** and no word is marked: the tab
      says once that the passage was heard differently.
    - **"A second speech model"**, not "a second listener", on the tab. A listener could be read as
      a person, and nobody has checked the voices by ear yet.
    - **The marked word is a button** that plays the voice from a second and a half before it. The
      note is always printed, not shown on hover.
    - **The record for agents** gives the same in `get_tab` (`quoteHeardAgain`), and its version
      went to 1.2.0.
24. **The card of a torn tab always fits in the window** (CVX-33). A long remark used to push the
    card's name or its buttons off the screen. Now it has the room between the sign and the pocket.
    When that is not enough, the member's words move under a torn edge, with any notes about them,
    and the name, the vote and the buttons stay where they are. The words keep up with the voice
    until somebody moves them by hand, and again from the next play. To undo: revert the pull
    request for CVX-33 and run `npm run deploy`. The smaller decisions in it:
    - **On a phone or a tablet the card opens below the sign.** It used to cover it.
    - **In a window under 560 px high** (a phone on its side, a page at 200%) the name, the vote and
      its stamp are set smaller, and from 480 px of width the card stands beside the pocket, not
      above it.
    - **If the words would be left with less than about two lines**, as with a long note under the
      vote in a very low window, everything between the name and the buttons moves together.
25. **When a tip comes up, and what a move waits for.** On 2026-12-27, while the film of the new
    streets was being shot, Tony saw four things go wrong and said that not working is not acceptable:
    a tip opened for whatever a changing page put under a pointer that nobody had moved, tips flashed
    as the pointer crossed the signs, between two meetings the new paper appeared instead of sliding,
    and the pole went pale for a moment on the way. Claude fixed them the same night (CVX-30) and
    measured each fix in Chromium and WebKit, at desk and phone widths. Tony has not looked yet. To
    undo: revert the pull request for CVX-30 and run `npm run deploy`. The decisions in it:
    - **A tip comes up when the pointer has lain still on the thing for 250 ms** (`REST` in
      `src/tip/rest.ts`). The wait begins again while the pointer goes on by more than 4 px, so
      crossing a sign, however slowly, opens nothing. It was 90 ms after arriving.
    - **Beside a tip that is up, or came down in the last 0.3 s, the next comes after 90 ms** of
      lying still. A tip stays 180 ms after the pointer leaves, as before.
    - **A pointer has moved only when it is somewhere it was not the last time it was seen.** What the
      browser reports when a page changes, scrolls or grows under it is not a move. The first time a
      pointer is seen on a freshly opened page, it only tells the page where it is.
    - **Escape, or a press, puts a tip down until the pointer has been away** from the thing.
    - **A move to a pole waits at most 600 ms for the meeting** (`WAIT` in `src/data/ahead.ts`),
      whichever way it is asked for: a press, the sign's lists, a day typed in, Back or Forward. A
      press on a link asks at once, so the wait is usually over before the press is. The page the
      site opens on never waits. Nothing shows that a press is waiting.
    - **Between two meetings the words beside the pole change at once**, as the paper starts to move.
      The pole and the street beyond it are not faded at all.
    - **An old page's picture is drawn only through its animation.** At the end of every move, Chrome
      draws one more frame after the animations are over, and in that frame the page being left used
      to stand back in place at full strength.
    - **A move is shown from its beginning.** Safari starts the clock of a move as the move is made,
      before it has drawn the first frame of the new page, and a pole takes a while to draw: in about
      half of the moves measured there, the move was well along or all but over before anything was
      seen. In Safari, and in every browser on an iPhone or an iPad, which are Safari underneath, a
      move is held at its first frame until the browser is drawing again (two frames in a row, each
      within 50 ms of the one before), for 0.6 of a second at most (`src/street/held.ts`). Those
      browsers are told by the vendor they give, `Apple Computer, Inc.`.
      Chrome starts the clock with the frame, and is left alone. Paper that comes after the move is
      over, because the meeting took longer than the 600 ms, is held at its start in the same way, in
      every browser.
26. **A flyer says what became of the item, not only whether the motion carried** (CVX-9, written
    by Claude on 2026-12-28). Nine decisions in the meetings studied were on a flyer as passed when
    the motion that carried had done something else: continued the item, withdrawn it, rejected
    it, or adopted another of its options. No measured figure showed it, because the motion did
    carry and every vote was right. This was built from the reader's side and checked by the
    backend's tests. Claude did not open the pages or run a deployment for it, so how it looks on a
    pole has not been seen by its author. To undo: revert the pull request and run `npm run deploy`.
    The decisions in it:
    - **A vote to reject or deny an item gets a flyer stamped REJECTED or DENIED**, on pink, with
      the members' votes on that motion. When the motion lost, the stamp is NOT REJECTED.
    - **A vote to continue, schedule, postpone or refer an item gets a flyer stamped with that word**
      (CONTINUED 5 TO 3), on plain white, when the roll call was itself the vote to put the item
      off. An item that a consent motion continues in passing gets none, and every other vote on
      procedure stays off the pole as before.
    - **The line under the gist says what the vote was** ("A vote to continue it"). It stands where
      a flyer says what stage its item is at, and code writes it, not a model.
    - **Everything that words a member's vote says the same**: a tab's own page and its share page
      ("AYE on the vote to reject …"), and the agent's tools, whose result carries `motion` ("to
      reject it") beside the stamp.
    - **The comparison with the clerk's record goes by the stamp.** REJECTED agrees with "Not
      Adopted" and CONTINUED with "Continued" or "postponed to a date certain"; either is taken down
      by a record that says the item was adopted.
    - **When a motion names the option it adopts, the flyer carries that option alone.** Nothing is
      said of the item's other options: no member voted on them.
27. **A phone shows something to tear before it is scrolled, and takes a finger** (CVX-35, built by
    Claude on 2026-12-28). A test sweep found no tab in the first screen on most phones, and most
    of what can be pressed under 40 by 40 pixels. All of it is in `src/styles/phone.css`, and none
    of it applies at 900 px or wider. Emulated phones only: no real one has been held. Tony has not
    looked yet. To undo: revert the pull request. The decisions in it:
    - **The list of meetings and the list of decisions are left out over the first flyer.** The sign
      that stays at the top has both, under "Meeting" (or "Day") and "On pole". The first page
      leaves out "Where do you live?" for the same reason: the sign says "Pick your state".
    - **The first flyer is set closer than the ones under it**: its headline in fewer lines, its
      result smaller. The others keep their size.
    - **A phone on its side**, from 740 px wide, has the sign on one line and the words beside the
      paper. The votes are then about 50 px below the screen, where they were 550 to 680.
    - **What grows is the area that takes the press**, where there is room for that. Lists of names and
      states, and the flyers on the poles further along, are set further apart instead.
