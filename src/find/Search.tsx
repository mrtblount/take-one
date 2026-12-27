import { useSearchParams } from "react-router";
import { SHORTEST_SEARCH } from "../data/hooks";
import { Finder } from "./Finder";
import { Found } from "./Found";

/** The board to write on and, once there is something on it, what was found. */
export function Search() {
  // Kept in the address, so that Back from a flyer returns to what was found.
  const [params, setParams] = useSearchParams();
  const text = params.get("find") ?? "";
  const lookFor = (find: string) =>
    setParams(find ? { find } : {}, {
      replace: true,
      preventScrollReset: true,
    });
  return (
    <>
      <Finder text={text} onText={lookFor} />
      {text.trim().length >= SHORTEST_SEARCH && (
        <Found text={text.trim()} onClear={() => lookFor("")} />
      )}
    </>
  );
}
