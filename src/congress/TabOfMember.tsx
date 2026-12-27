import { stubPath, tornLine } from "../paper/edges";
import { seedOf } from "../paper/random";
import { Strip, TEAR_DEPTH } from "../tear/Strip";
import { useTearing } from "../tear/tearing";
import { useTearGesture } from "../tear/useTearGesture";
import { idOf, type MemberTab } from "./tab";
import { markFor, wordFor } from "./words";

type Props = { tab: MemberTab; torn: boolean };

/** One member of Congress's vote, on the end of the flyer. It tears like any other tab, and says nothing aloud. */
export function TabOfMember({ tab, torn }: Props) {
  const { tearSilent, holdSilent } = useTearing();
  const gesture = useTearGesture(torn, (grip) =>
    torn ? holdSilent(tab) : tearSilent(tab, grip),
  );
  const { name, lastName, vote, phone } = tab.ballot;
  const word = wordFor(vote);
  const id = idOf(tab);
  // Starts with exactly what is printed, so that "click Nay Crow" works for people who speak to their browser.
  const label = torn
    ? `${word} again. ${name}'s torn tab.`
    : `${word} ${lastName}. Tear this tab to see ${name}'s vote${phone ? " and how to reach them" : ""}.`;
  return (
    <button {...gesture} type="button" className="tab" aria-label={label}>
      <span aria-hidden className="vote" data-vote={markFor(vote)}>
        <span className="toner" data-long={word.includes(" ") || undefined}>
          {word}
        </span>
      </span>{" "}
      {torn ? (
        <span
          className="stub"
          style={{ clipPath: stubPath(tornLine(seedOf(id), 9), TEAR_DEPTH) }}
        >
          again
        </span>
      ) : (
        <Strip id={id} name={lastName} />
      )}
    </button>
  );
}
