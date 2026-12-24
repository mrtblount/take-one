import { WoodType } from "../type/WoodType";

type Props = { children: string; className?: string };

/** A rubber stamp: the word fills its frame, and the ink is never quite even. */
export function Stamp({ children, className = "" }: Props) {
  return (
    <WoodType
      className={`stamp ${className}`}
      height={0.42}
      largest={1}
      maxLines={4}
    >
      {children}
    </WoodType>
  );
}
