import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

type Props = {
  /** What the button names in its popoverTarget. */
  id: string;
  /** Beside the button instead of under it, for one low down at the edge of the window. */
  beside?: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
};

/** Room kept between a list and the edge of the window. */
const EDGE = 8;

/** What a sign with a list opens: every other thing it could say, let down from it. */
export function SignList({ id, beside, onOpen, children }: Props) {
  const sheet = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // It hangs from its own button, moved over if it would leave the window.
  const hang = () => {
    const button = document.querySelector(`[popovertarget="${id}"]`);
    if (!button || !sheet.current) return;
    const { style } = sheet.current;
    const { left, bottom } = button.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    style.setProperty("--from", `${Math.max(EDGE, left)}px`);
    style.setProperty("--under", `${bottom}px`);
    // Clear of every other blade on the post, not only of its own.
    const post = button.closest("ul")?.getBoundingClientRect().left ?? left;
    style.setProperty("--beside", `${clientWidth - post}px`);
    style.setProperty("--foot", `${Math.max(EDGE, clientHeight - bottom)}px`);
  };
  const choose = ({ target }: MouseEvent) => {
    if ((target as HTMLElement).closest("a")) sheet.current?.hidePopover();
  };
  // The street moves when the page does, and would leave the list behind.
  useEffect(() => {
    if (!open || !beside) return;
    const close = () => sheet.current?.hidePopover();
    window.addEventListener("scroll", close, { passive: true });
    return () => window.removeEventListener("scroll", close);
  }, [open, beside]);

  // Pressing Enter on a link in here arrives as a click too.
  return (
    <div
      ref={sheet}
      id={id}
      popover="auto"
      className="sign-list"
      data-beside={beside || undefined}
      onBeforeToggle={hang}
      onToggle={({ newState }) => {
        setOpen(newState === "open");
        onOpen(newState === "open");
      }}
      onClick={choose}
    >
      {children}
    </div>
  );
}
