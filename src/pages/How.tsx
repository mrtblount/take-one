import type { ReactNode } from "react";
import type { Paper } from "../../convex/views";
import { useRulebook, useScore } from "../data/hooks";
import { LifeOfAFlyer } from "../how/LifeOfAFlyer";
import { ScoreTable } from "../how/ScoreTable";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { Strip } from "../tear/Strip";
import { WoodType } from "../type/WoodType";

const STEPS = [
  [
    "Fetch the recording.",
    "Take One takes the sound from the city's own player. The video host asks robots to stay out. These are public meetings, so Take One fetches them all the same, one copy of each.",
  ],
  [
    "Listen.",
    "The official recording is transcribed with the moment each word is spoken.",
  ],
  [
    "Find the roll calls.",
    "A roll call is a run of names, each followed by an answer. Plain code finds them.",
  ],
  [
    "Find what each member said.",
    "The chair names each member before they speak.",
  ],
  [
    "Write the flyer.",
    "A model writes the headline in plain words. It is not allowed to say how anyone voted.",
  ],
  ["Check everything.", "Then cut the audio and post."],
  [
    "Hear each quote again.",
    "A second speech model listens to the same seconds. Where it heard a different word of substance, the tab says so.",
  ],
];

const FAST =
  "All of it happens inside Convex. A 57-minute meeting went from uploaded audio to a posted pole in about 40 seconds. A four-hour meeting that had already been transcribed took about a minute.";

const CHECKS = [
  [
    "The words are there.",
    "Every quote is found word for word in the transcript, inside that member's turn.",
  ],
  [
    "A second speech model hears every quote.",
    "Code compares the two hearings word by word. Where the second model heard a different word of substance, the word stays as printed, with a mark and what the second model heard. Smaller differences (a repeated word, a filler, “a” for “an”) are kept in the record and not marked. Take One does not pick one.",
  ],
  ["The name is on the roster."],
  [
    "The count adds up.",
    "Ayes, noes and absences equal the seats, and they agree with the number the clerk announces out loud.",
  ],
  [
    "Three speech models listen to every roll call.",
    "An answer they hear two ways is not taken as heard: the clerk's count has to settle it, or the tab is left blank. A second hearing can take a vote away. It never adds one.",
  ],
  [
    "The headline invents nothing.",
    "Any number in it appears in the agenda, the item's own documents or the transcript. It says nothing about how the vote went.",
  ],
  [
    "The clerk agrees.",
    "Where a clerk publishes votes, every tab is compared with the record. A difference is shown, not hidden. If the record says something else was decided, the flyer comes down.",
  ],
];

const LIMITS = [
  "It misses whole blocks of decisions too often. In the real test, five of twelve meetings each lost twenty to forty decisions, and in two more it listed bills as passed that were only read and referred. Since then it finds 92 in 100 decisions on 46 meetings nobody has studied; Oakland is where it still loses most.",
  "Three times since the test, meetings it had never met came back with a fault the studied ones did not show: a block of 45 wrong votes, a block of 56, and 19 bills listed as decided that were only read. All three causes are fixed. Nothing says there is not a fourth: where a clerk publishes a record the poles are checked against it; where there is none, such a fault could stand until somebody says so.",
  "It works only on recordings, not live meetings.",
  "It needs a roll call. A voice vote has no individual voices to find.",
  "Three cities so far: Denver, Pittsburgh and Oakland. Thirty-seven meetings are up.",
  "A second speech model hearing a quote shows a doubt. It does not settle it. The printed words stay the first model's, the tab marks a word of substance the second heard differently, and Take One never says which is right. A smaller difference is kept and not marked, and a word both mishear the same way is not marked. The voice is the record.",
  "No flyer has been written with its item's staff report yet. Firecrawl is wired in to read it and needs a key this site does not have, so the line under a headline comes from the agenda and from what was said.",
  "Outside Denver most tabs play only the roll call. A member's reasons are quoted only when code can tell whose turn it was.",
  "A motion that adopts only some of the items put to it sounds the same as one that adopts them all, unless it names its choice by the agenda's own mark. Where a clerk publishes a record, that flyer comes down.",
  "It fetches recordings although the cities' video host asks robots to stay out. Someone still has to start each meeting: nothing watches a council's calendar yet.",
  "Nobody outside the project has checked the voices by ear yet.",
];

/** What happens between a public recording and a flyer on a pole, and how far to trust it. */
export function How() {
  const rules = useRulebook();
  const score = useScore();
  return (
    <Scene
      beside={
        <nav aria-label="On this pole" className="contents-list">
          <a href="#steps">How a meeting goes up</a>
          {rules && <a href="#life">The life of a flyer</a>}
          <a href="#checks">A model proposes. Code checks.</a>
          <a href="#fails">When a check fails</a>
          <a href="#results">How well it works</a>
          <a href="#limits">What it cannot do yet</a>
        </nav>
      }
    >
      <title>How a meeting goes up | Take One</title>
      <div className="stack how">
        <Sheet name="steps" paper="white" as="h1" title="How a meeting goes up">
          <p>
            The recording is public. So, in some cities, is the clerk&rsquo;s
            record of every vote. Take One listens to the recording. The
            clerk&rsquo;s record is the answer key.
          </p>
          <ol className="steps">
            {STEPS.map(([title, text]) => (
              <li key={title}>
                <p>
                  <strong>{title}</strong> {text}
                </p>
              </li>
            ))}
          </ol>
          <p>{FAST}</p>
        </Sheet>

        {rules && (
          <section id="life">
            <LifeOfAFlyer rules={rules} />
          </section>
        )}

        <Sheet
          name="checks"
          paper="green"
          title="A model proposes. Code checks."
        >
          <ul className="punched">
            {CHECKS.map(([title, text]) => (
              <li key={title} data-passed="true">
                <strong>{title}</strong> {text}
              </li>
            ))}
          </ul>
        </Sheet>

        <Sheet name="fails" paper="white" title="When a check fails">
          <div className="fails">
            <p>
              The tab is printed blank, with the time to listen at. Take One
              does not guess.
            </p>
            <div aria-hidden className="blank-tab" data-paper="canary">
              <span className="vote" data-vote="blank">
                <span className="toner" />
              </span>
              <Strip id="an empty tab" name="" note="listen 1:02:03" />
            </div>
          </div>
        </Sheet>

        <Sheet name="results" paper="canary" title="How well it works">
          <p>
            {score?.note ??
              "Measured on twelve meetings chosen before the code was written. Results go here."}
          </p>
          {score && <ScoreTable rows={score.rows} />}
        </Sheet>

        <Sheet name="limits" paper="pink" title="What it cannot do yet">
          <ul className="ruled">
            {LIMITS.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </Sheet>
      </div>
    </Scene>
  );
}

type SheetProps = {
  name: string;
  paper: Paper;
  title: string;
  as?: "h1" | "h2";
  children: ReactNode;
};

function Sheet({ name, paper, title, as = "h2", children }: SheetProps) {
  return (
    <section id={name}>
      <Notice name={name} paper={paper}>
        <WoodType as={as} className="toner" height={as === "h1" ? 0.42 : 0.3}>
          {title}
        </WoodType>
        {children}
      </Notice>
    </section>
  );
}
