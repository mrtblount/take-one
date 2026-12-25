import type { FlyerView, PoleView, TabView } from "../../convex/views";
import { usePole } from "../data/hooks";
import type { Score } from "../data/types";
import { ScoreTable } from "../how/ScoreTable";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { Waiting } from "../pages/Ask";
import { Flyers } from "../pages/PolePage";

// Development only. Repeats the one fixture flyer to test how a full pole stacks, with made-up
// headlines and faults. Nothing here is a record of anything.
const VARIANTS: Partial<FlyerView>[] = [
  {},
  { headline: "Layout test two", paper: "pink", stage: null },
  {
    headline: "A longer headline that has to break over several lines to fit",
    paper: "green",
  },
  { headline: "Layout test four", paper: "white" },
  {
    headline: "11 items passed together",
    paper: "blue",
    kind: "together",
    fileNumber: null,
    together: Array.from({ length: 11 }, (_, i) => ({
      fileNumber: `00-${1000 + i}`,
      title: `Placeholder item ${i + 1}, about as long as an agenda title usually is before it is cut`,
    })),
  },
  { headline: "Short", paper: "pink" },
  {
    headline: "Passed finally, as amended, to test the stamp",
    paper: "canary",
  },
  { headline: "A flagged flyer", paper: "green", state: "flagged" },
];
const WORDS = [
  "ADOPTED",
  "PASSED FINALLY, AS AMENDED",
  "FAILED",
  "ORDERED PUBLISHED",
  "ADOPTED",
  "FAILED",
];

function spoil(tab: TabView, flyer: number, i: number): TabView {
  const id = `${tab.id}-test-${flyer}`;
  if (flyer === 1 && i === 3) {
    return {
      ...tab,
      id,
      state: "blank",
      vote: null,
      settledBy: null,
      clipUrl: null,
      answer: null,
      remark: null,
      blankReason: "The answer was not clear in the recording.",
    };
  }
  if (flyer === 1 && i === 8) {
    return {
      ...tab,
      id,
      vote: "absent",
      settledBy: "not-called",
      clipUrl: null,
      answer: null,
      remark: null,
    };
  }
  return { ...tab, id };
}

const NOBODY: ReadonlySet<string> = new Set();

const crowd = (pole: PoleView): PoleView => ({
  ...pole,
  flyers: VARIANTS.map((variant, n) => {
    const [real] = pole.flyers;
    return {
      ...real,
      ...variant,
      id: `test-${n}`,
      order: n,
      outcome: {
        ...real.outcome,
        word: WORDS[n % WORDS.length],
        passed: n !== 2,
      },
      tabs: real.tabs
        .slice(0, n === 3 ? 9 : n === 6 ? 8 : 13)
        .map((tab, i) => spoil(tab, n, i)),
    };
  }),
  takeFirst: pole.takeFirst && `${pole.takeFirst}-test-0`,
  held: [
    {
      id: "held-1",
      fileNumber: "00-2001",
      title: "Placeholder decision",
      reasons: ["The ayes did not match the number announced."],
    },
    {
      id: "held-2",
      fileNumber: null,
      title: "Another placeholder decision",
      reasons: [
        "Two members gave no clear answer.",
        "The headline had a number that is not in the agenda.",
      ],
    },
  ],
});

const NUMBERS: Score["rows"] = ["First", "Second", "Third"].map((city, i) => ({
  city,
  meetings: 4,
  decisions: 175 - i * 60,
  found: 171 - i * 60,
  votes: 2275 - i * 900,
  right: 2261 - i * 900,
  wrong: i,
  blank: 12 - i * 3,
  missed: 2 - i,
}));

function Crowd({ pole }: { pole: PoleView }) {
  return (
    <Flyers
      pole={pole}
      up={{ flyers: pole.flyers, arrived: NOBODY, busy: false }}
    />
  );
}

export function Component() {
  const pole = usePole("denver-13100");
  return (
    <Scene
      beside={
        <p>
          Layout test. The same flyer, repeated and altered. Not real records.
        </p>
      }
    >
      <title>Layout test | Take One</title>
      {pole && <Crowd pole={crowd(pole)} />}
      <Notice name="test score" paper="canary">
        <p>Layout test. These numbers are invented.</p>
        <ScoreTable rows={NUMBERS} />
      </Notice>
      <Waiting
        meetings={[
          {
            city: "Placeholder",
            date: "2026-01-01",
            title: "Layout test",
            playerUrl: "/dev/many",
          },
        ]}
      />
    </Scene>
  );
}
