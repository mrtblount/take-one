import { use } from "react";
import { InHandContext, useTearing } from "../tear/tearing";
import { tornFrom } from "./back";
import { putBack, useTornIds } from "./torn";

/**
 * Says why a flyer has stubs where its tabs were, to whoever tore them, and puts them back. It has a place
 * of its own at the foot of the sheet, so that nothing moves under a hand that is tearing.
 */
export function TornHere({ tabs }: { tabs: string[] }) {
  const mine = tornFrom(tabs, useTornIds());
  const inHand = use(InHandContext);
  const { letGo } = useTearing();
  if (!mine.length) return null;
  return (
    <p className="flyer-yours">
      You tore {mine.length} of these.{" "}
      <button
        type="button"
        onClick={() => {
          if (inHand !== null && mine.includes(inHand)) letGo();
          putBack(mine);
        }}
      >
        Put {mine.length === 1 ? "it" : "them"} back
      </button>
      .
    </p>
  );
}
