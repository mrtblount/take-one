import { secondHearing } from "../../convex/quotes";
import type { PoleView, TabPage, TabView } from "../../convex/views";
import live from "../../tests/fixtures/second-hearings-live.json";
import { usePole } from "../data/hooks";
import { pageOf } from "../data/pages";
import { hasVoice } from "../flyer/votes";
import { TabSheets } from "../pages/TabPage";
import { Scene } from "../scene/Scene";
import { useTearing } from "../tear/tearing";

// Development only. Every state a tab can be in, made by altering one real tab, so that none of them
// has to be waited for. Before them, nine real quotes with what a second speech model really wrote,
// marked on this page by the rules as they stand. Nothing here is a record of anything.
const heard = (tab: TabView, answer: Partial<NonNullable<TabView["answer"]>>) =>
  tab.answer && { ...tab.answer, ...answer };
const TWO_WAYS = "One speech model wrote “Aye” for this answer. Another wrote “Nay”.";

type Second = NonNullable<NonNullable<TabView["remark"]>["heardAgain"]>;
/** The tab's words with what a second speech model made of them. `at` picks a word by how far through the words it is. */
const heardAgain =
  (make: (at: (share: number) => number) => Second) =>
  (tab: TabView): Partial<TabView> => {
    const count = tab.remark?.words.length ?? 0;
    const at = (share: number) =>
      Math.min(count - 1, Math.floor(count * share));
    return { remark: tab.remark && { ...tab.remark, heardAgain: make(at) } };
  };

const VARIANTS: [string, (tab: TabView) => Partial<TabView>][] = [
  [
    "Read out by the clerk",
    (tab) => ({
      vote: "no",
      settledBy: "exception",
      remark: null,
      answer: heard(tab, { saidBy: "clerk", heard: "aye." }),
    }),
  ],
  [
    "Their own exception",
    (tab) => ({
      vote: "no",
      settledBy: "exception",
      answer: heard(tab, {
        heard: "No on 1123 and 1124. Aye on all other bills.",
      }),
    }),
  ],
  [
    "Settled by the count",
    (tab) => ({
      settledBy: "count",
      remark: null,
      answer: heard(tab, { heard: "May" }),
    }),
  ],
  [
    "Heard two ways, settled by the count",
    () => ({ settledBy: "count", note: TWO_WAYS }),
  ],
  [
    "Not made out at all, settled by the count",
    (tab) => ({
      settledBy: "count",
      remark: null,
      answer: heard(tab, { heard: "" }),
    }),
  ],
  [
    "The records differ",
    (tab) => ({
      clerkVote: "abstain",
      checks: { ...tab.checks, matchesClerk: false },
    }),
  ],
  [
    "Not compared",
    (tab) => ({
      clerkVote: null,
      checks: { ...tab.checks, matchesClerk: null },
    }),
  ],
  [
    "Not called",
    () => ({
      vote: "absent",
      settledBy: "not-called",
      clipUrl: null,
      answer: null,
      remark: null,
    }),
  ],
  [
    "Blank",
    () => ({
      state: "blank",
      vote: null,
      settledBy: null,
      clipUrl: null,
      remark: null,
      blankReason:
        "The transcript has “Aye”, but the clerk announced 12 noes and only 11 can be accounted for, so at least one answer was misheard. Listen at 0:49:43.",
    }),
  ],
  [
    "Blank, heard two ways",
    () => ({
      state: "blank",
      vote: null,
      settledBy: null,
      clipUrl: null,
      remark: null,
      note: TWO_WAYS,
      blankReason:
        "The clerk announced 11 ayes and 10 were heard; more than one member could be the missing aye. Listen at 0:45:02.",
    }),
  ],
  ["Clip will not load", () => ({ clipUrl: "/missing.mp3" })],
  [
    "A second speech model heard the same words",
    heardAgain(() => ({ differences: [], apart: false })),
  ],
  [
    "A second speech model heard one word differently",
    heardAgain((at) => ({
      differences: [
        { at: at(0.25), words: 1, heard: "debarment", marked: true },
      ],
      apart: false,
    })),
  ],
  [
    "A second speech model heard the same word differently in two places",
    heardAgain((at) => ({
      differences: [
        { at: at(0.25), words: 1, heard: "debarment", marked: true },
        { at: at(0.7), words: 1, heard: "debarment", marked: true },
      ],
      apart: false,
    })),
  ],
  [
    "A second speech model heard four places differently",
    heardAgain((at) => ({
      differences: [
        { at: at(0.1), words: 2, heard: "15 million dollars", marked: true },
        { at: at(0.35), words: 1, heard: "", marked: true },
        { at: at(0.6), words: 0, heard: "really", marked: true },
        { at: at(0.85), words: 1, heard: "counsel", marked: true },
      ],
      apart: false,
    })),
  ],
  [
    "A second speech model heard only smaller differences",
    heardAgain((at) => ({
      differences: [
        { at: at(0.1), words: 1, heard: "a", marked: false },
        { at: at(0.5), words: 0, heard: "what these", marked: false },
        { at: at(0.8), words: 1, heard: "", marked: false },
      ],
      apart: false,
    })),
  ],
  [
    "A second speech model heard one word of substance and two smaller differences",
    heardAgain((at) => ({
      differences: [
        { at: at(0.1), words: 1, heard: "a", marked: false },
        { at: at(0.25), words: 1, heard: "debarment", marked: true },
        { at: at(0.8), words: 0, heard: "in, you know", marked: false },
      ],
      apart: false,
    })),
  ],
  [
    "A second speech model heard the passage differently",
    heardAgain(() => ({ differences: [], apart: true })),
  ],
];

/**
 * Nine quotes a second speech model really heard differently, with what it wrote each time it
 * listened (tests/fixtures/second-hearings-live.json), compared here by the rules as they now stand.
 * The tab and its printed words are the real ones. What is marked is worked out on this page, not
 * read from what is stored.
 */
function asHeard(poles: (PoleView | null | undefined)[]): [string, TabPage][] {
  return live.flatMap((one, i): [string, TabPage][] => {
    for (const pole of poles) {
      if (pole?.meeting.key !== one.meeting) continue;
      for (const flyer of pole.flyers) {
        for (const tab of flyer.tabs) {
          const printed = tab.remark?.words.map((word) => word.w) ?? [];
          if (!tab.remark || printed.join(" ") !== one.printed) continue;
          const remark = {
            ...tab.remark,
            heardAgain: secondHearing(printed, one.wrote),
          };
          return [
            [
              `Really heard ${i + 1}: ${one.member}`,
              pageOf(pole, flyer, { ...tab, id: `heard-${i}`, remark }),
            ],
          ];
        }
      }
    }
    return [];
  });
}

export function Component() {
  const pole = usePole("denver-13112");
  const others = [
    usePole("denver-13100"),
    usePole("pittsburgh-12187"),
    usePole("oakland-9622"),
  ];
  const { hold } = useTearing();
  const [flyer] = pole?.flyers ?? [];
  const tab = flyer?.tabs.find((candidate) => candidate.remark);
  return (
    <Scene
      beside={
        <p>
          Layout test. Nine quotes as a second speech model really heard them,
          then one tab, altered. Not real records.
        </p>
      }
    >
      {asHeard([pole, ...others]).map(([name, page]) => (
        <section
          key={name}
          id={page.tab.id}
          aria-label={name}
          className="mb-24"
        >
          {hasVoice(page) && (
            <button
              type="button"
              className="mx-auto mb-2 block bg-toner p-2 text-chalk"
              onClick={() => hold(page)}
            >
              Hold: {name}
            </button>
          )}
          <TabSheets page={page} />
        </section>
      ))}
      {pole &&
        tab &&
        VARIANTS.map(([name, change], i) => {
          const page: TabPage = pageOf(pole, flyer, {
            ...tab,
            ...change(tab),
            id: `test-${i}`,
          });
          return (
            <section
              key={name}
              id={`state-${i}`}
              aria-label={name}
              className="mb-24"
            >
              {hasVoice(page) && (
                <button
                  type="button"
                  className="mx-auto mb-2 block bg-toner p-2 text-chalk"
                  onClick={() => hold(page)}
                >
                  Hold: {name}
                </button>
              )}
              <TabSheets page={page} />
            </section>
          );
        })}
      <title>Layout test | Take One</title>
    </Scene>
  );
}
