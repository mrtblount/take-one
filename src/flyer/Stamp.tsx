import { WoodType } from "../type/WoodType";

type Props = {
  children: string;
  className?: string;
  /** The largest its letters may be, as a share of its width. */
  largest?: number;
};

/** A rubber stamp: the word fills its frame, and the ink is never quite even. */
export function Stamp({ children, className = "", largest = 1 }: Props) {
  return (
    <WoodType
      className={`stamp ${className}`}
      height={0.42}
      largest={largest}
      maxLines={4}
    >
      {children}
    </WoodType>
  );
}
