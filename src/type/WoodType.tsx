import { useMemo, type ElementType } from "react";
import { fitLines } from "./fit";

type Props = {
  children: string;
  as?: ElementType;
  id?: string;
  className?: string;
  height?: number;
  largest?: number;
  maxLines?: number;
};

/** Typewriters have one straight quote. A type shop has proper ones. */
const setQuotes = (text: string) =>
  text
    .replace(/'/g, "’")
    .replace(/(^|\s)"/g, "$1“")
    .replace(/"/g, "”");

/** Capitals set line by line to fill the width they are given. Read aloud, it is one plain sentence. */
export function WoodType({
  children,
  as: Tag = "p",
  id,
  className = "",
  height,
  largest,
  maxLines,
}: Props) {
  const lines = useMemo(
    () => fitLines(setQuotes(children), { height, largest, maxLines }),
    [children, height, largest, maxLines],
  );
  return (
    <Tag id={id} className={`wood-type ${className}`}>
      {lines.map((line, i) => (
        <span
          key={i}
          className="wood-line"
          style={{ "--size": (line.size * 100).toFixed(2) }}
        >
          {line.text}{" "}
        </span>
      ))}
    </Tag>
  );
}
