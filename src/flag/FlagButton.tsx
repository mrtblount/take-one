import { useEffect, useRef, useState, type FormEvent } from "react";
import { useFlag } from "../data/hooks";
import type { FlagAbout } from "../data/types";
import { typed } from "../lib/form";

type Props = { flyerId: string; tabId?: string };

/** The quiet way to say so when a flyer or a tab is wrong. */
export function FlagButton(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="flag-button"
        onClick={() => setOpen(true)}
      >
        Something here is wrong
      </button>
      {open && <FlagSlip {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

const CHOICES: [FlagAbout, string][] = [
  ["vote", "the vote"],
  ["voice", "the voice"],
  ["words", "the words"],
  ["headline", "the headline"],
  ["other", "something else"],
];

const NOT_SENT = "That did not go through. Try once more.";

/** A slip to fill in: circle what is wrong, say a little more, send it. */
function FlagSlip({
  flyerId,
  tabId,
  onClose,
}: Props & { onClose: () => void }) {
  const send = useFlag();
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<{
    step: "writing" | "sending" | "sent";
    problem?: string;
  }>({ step: "writing" });

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState({ step: "sending" });
    try {
      const { ok, why } = await send({
        flyerId,
        tabId,
        about: typed(form, "about") as FlagAbout,
        note: typed(form, "note"),
      });
      setState(
        ok ? { step: "sent" } : { step: "writing", problem: why ?? NOT_SENT },
      );
    } catch {
      setState({ step: "writing", problem: NOT_SENT });
    }
  }

  return (
    <dialog
      ref={dialog}
      className="flag-slip"
      data-paper="white"
      aria-label="Say what is wrong"
      onClose={onClose}
      onClick={(event) =>
        event.target === dialog.current && dialog.current.close()
      }
    >
      <div className="sheet flag-paper">
        {state.step === "sent" ? (
          <>
            <p role="status">
              Thank you. The checks are running again, and a person will look.
            </p>
            <button
              type="button"
              className="block-button"
              onClick={() => dialog.current?.close()}
            >
              Close
            </button>
          </>
        ) : (
          <form onSubmit={(event) => void submit(event)}>
            <fieldset>
              <legend>Circle what is wrong</legend>
              {CHOICES.map(([value, words]) => (
                <label key={value} className="circled">
                  <input type="radio" name="about" value={value} required />
                  {words}
                </label>
              ))}
            </fieldset>
            <label className="flag-note">
              What did you see or hear?
              <textarea name="note" rows={3} maxLength={500} />
            </label>
            {state.problem && <p role="alert">{state.problem}</p>}
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="submit"
                className="block-button"
                disabled={state.step === "sending"}
              >
                Send
              </button>
              <button
                type="button"
                className="min-h-11 underline"
                onClick={() => dialog.current?.close()}
              >
                Never mind
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
