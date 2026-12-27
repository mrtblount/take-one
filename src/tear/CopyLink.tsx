import { useEffect, useState } from "react";

type Props = {
  /** The page to link to, without the site's own address: "/t/<tab>". */
  address: string;
  className?: string;
};

/**
 * Copies a link to one tab. For a council's tab it is the short address the backend answers with a small
 * page that link previews can read, before it sends the reader on to /tab. If the browser will not copy,
 * the address is shown instead.
 */
export function CopyLink({ address, className }: Props) {
  const [state, setState] = useState<"ready" | "copied" | "refused">("ready");
  const url = `${window.location.origin}${address}`;

  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("ready"), 2200);
    return () => clearTimeout(timer);
  }, [state]);

  if (state === "refused") {
    return (
      <input
        readOnly
        aria-label="Link to this tab"
        value={url}
        onFocus={(event) => event.target.select()}
      />
    );
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("refused");
    }
  };
  return (
    <button type="button" className={className} onClick={() => void copy()}>
      <span aria-live="polite">
        {state === "copied" ? "Link copied" : "Copy link"}
      </span>
    </button>
  );
}
