import type { TabPage, TabView } from "../../convex/views";
import { useTab } from "../data/hooks";
import { Scene } from "../scene/Scene";
import { TabSheets } from "../pages/TabPage";

// Development only. The states a tab can be in that the fixture has no example of, made by altering
// real tabs. Nothing here is a record of anything.
const heard = (tab: TabView, answer: Partial<NonNullable<TabView["answer"]>>) =>
  tab.answer && { ...tab.answer, ...answer };

const VARIANTS: [string, (tab: TabView) => Partial<TabView>][] = [
  [
    "Read out by the clerk",
    (tab) => ({
      vote: "no",
      settledBy: "exception",
      remark: null,
      answer: heard(tab, { saidBy: "clerk", heard: "no" }),
    }),
  ],
  ["Settled by the count", () => ({ settledBy: "count" })],
  [
    "The records differ",
    (tab) => ({
      clerkVote: "no",
      checks: { ...tab.checks, matchesClerk: false },
    }),
  ],
  [
    "No clerk record",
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
      answer: null,
      remark: null,
      blankReason: "The answer was not clear in the recording.",
    }),
  ],
  ["Clip will not load", () => ({ clipUrl: "/fixture/clips/missing.mp3" })],
];

export function Component() {
  const page = useTab("fx-1762-flynn");
  return (
    <Scene beside={<p>Layout test. One tab, altered. Not real records.</p>}>
      {page &&
        VARIANTS.map(([name, change], i) => {
          const altered: TabPage = {
            ...page,
            tab: { ...page.tab, ...change(page.tab), id: `test-${i}` },
          };
          return (
            <section key={name} aria-label={name} className="mb-24">
              <TabSheets page={altered} />
            </section>
          );
        })}
      <title>Layout test | Take One</title>
    </Scene>
  );
}
