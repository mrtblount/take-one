import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { FoundFlyer } from "../../convex/views";
import { useSearch } from "../data/hooks";
import { count, shortDate } from "../lib/format";
import { Notice } from "../scene/Notice";
import { WoodType } from "../type/WoodType";
import type { Sought } from "./sought";

type Props = { text: string; onClear: () => void };

/** What was found: the words that were looked for, set like a headline, and the flyers that have them. */
export function Found({ text, onClear }: Props) {
  const answer = useSearch(text);
  // While the next answer is on its way, the last one stays up. Nothing flickers as somebody types.
  const [found, setFound] = useState(answer);
  if (answer && answer !== found) setFound(answer);

  // Somebody who opened an address with a search in it is still at the top of the page, a flyer away.
  const isIn = found !== undefined;
  useEffect(() => {
    if (isIn && window.scrollY === 0)
      document
        .querySelector(".finder")
        ?.scrollIntoView({ behavior: "instant" });
  }, [isIn]);

  return (
    <Notice name="found" className="found">
      <p>Looking for</p>
      <WoodType as="h2" height={0.24} largest={0.3} maxLines={3}>
        {text}
      </WoodType>
      <p role="status">
        {!found
          ? "Looking in every town."
          : found.length
            ? `It is in ${count(found.length, "decision")}.`
            : "No decision in any town has these words."}
      </p>
      {found && found.length > 0 && (
        <>
          <ul className="ruled">
            {found.map((flyer) => (
              <FoundLine key={flyer.id} flyer={flyer} sought={text} />
            ))}
          </ul>
          <p className="found-foot">
            The counts are the votes that could be made out. A flyer says so
            when some are missing.
          </p>
        </>
      )}
      {found?.length === 0 && (
        <p>
          It looks through the headlines, what each decision does, and the
          clerks&rsquo; own titles.
        </p>
      )}
      <button type="button" onClick={onClear}>
        Stop looking
      </button>
    </Notice>
  );
}

function FoundLine({ flyer, sought }: { flyer: FoundFlyer } & Sought) {
  const { id, key, city, date, headline, outcomeWord, ayes, noes } = flyer;
  return (
    <li>
      <Link
        to={{ pathname: `/pole/${key}`, hash: id }}
        state={{ sought } satisfies Sought}
      >
        <span className="found-headline">{headline}</span>{" "}
        <span className="found-where">
          {city}, {shortDate(date)}
        </span>{" "}
        <span className="found-result">
          {outcomeWord}{" "}
          <span className="whitespace-nowrap">
            {ayes} <small>to</small> {noes}
          </span>
        </span>
      </Link>
    </li>
  );
}
