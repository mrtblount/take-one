import { useMemo } from "react";
import type { FlyerView } from "../../convex/views";
import { hasWords, useSought } from "../find/sought";
import { shortTitles, type ShortTitle } from "./titles";

/** How many show before the rest are folded away, and how few are not worth a fold. */
const LISTED = 8;
const NOT_WORTH_FOLDING = 3;

type Line = ShortTitle & {
  key: string;
  file: string;
  /** It has the words the reader came here looking for. */
  sought: boolean;
};

/**
 * Everything that passed on the same roll call, as a list to run an eye down: a file number, and what
 * the item does. The words are the clerk's, cut short; pressing a line gives the title in full.
 */
export function Together({
  items,
}: {
  items: NonNullable<FlyerView["together"]>;
}) {
  const sought = useSought();
  const lines = useMemo(() => {
    const titles = shortTitles(items.map(({ title }) => title));
    return items.map(({ fileNumber, title }, i): Line => ({
      ...titles[i],
      key: `${fileNumber} ${i}`,
      file: fileNumber ?? "",
      sought: hasWords(`${fileNumber} ${title}`, sought),
    }));
  }, [items, sought]);

  const listed =
    lines.length <= LISTED + NOT_WORTH_FOLDING ? lines.length : LISTED;
  const folded = lines.slice(listed);
  const widest = Math.max(...lines.map(({ file }) => file.length));
  return (
    <div className="together toner" style={{ "--file": `${widest}ch` }}>
      <ul>
        {lines.slice(0, listed).map((line) => (
          <Item key={line.key} line={line} />
        ))}
      </ul>
      {folded.length > 0 && (
        <details open={folded.some((line) => line.sought)}>
          <summary>and {folded.length} more</summary>
          <ul>
            {folded.map((line) => (
              <Item key={line.key} line={line} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Item({ line: { file, short, full, sought } }: { line: Line }) {
  const words = (
    <>
      <span className="together-file">{file}</span>{" "}
      <span className="together-short">{short}</span>
    </>
  );
  return (
    <li data-sought={sought || undefined}>
      {full ? (
        <details>
          <summary>{words}</summary>
          <p>{full}</p>
        </details>
      ) : (
        <p>{words}</p>
      )}
    </li>
  );
}
