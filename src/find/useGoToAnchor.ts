import { useEffect } from "react";
import { useLocation } from "react-router";

/** Links that have been followed to their flyer already. */
const followed = new Set<string>();

/**
 * Goes to the flyer a link points at. The link arrives before the flyer does, so this is called where
 * the flyers are, once they are up. It goes there once: somebody who comes back to this page with the
 * Back button is returned to the place they left, which the router remembers.
 */
export function useGoToAnchor(): void {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (!hash || followed.has(key)) return;
    followed.add(key);
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);
}
