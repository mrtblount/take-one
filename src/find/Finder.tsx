import { useId } from "react";

type Props = { text: string; onText: (text: string) => void };

/**
 * A piece of cardboard nailed to the pole, the way people ask after a lost cat. Whoever is looking for
 * one thing writes it on the slip, and every flyer on every pole is searched as they write.
 */
export function Finder({ text, onText }: Props) {
  const slip = useId();
  const where = useId();
  return (
    <form
      role="search"
      className="finder"
      onSubmit={(event) => {
        event.preventDefault();
        // The answers are up already. On a phone, this puts the keyboard away from in front of them.
        if (document.activeElement instanceof HTMLElement)
          document.activeElement.blur();
      }}
    >
      <div className="finder-board">
        <label htmlFor={slip}>looking for</label>
        <input
          id={slip}
          type="search"
          value={text}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="a park, a street, a fee"
          aria-describedby={where}
          onChange={(event) => onText(event.target.value)}
        />
        <p id={where}>Searches every decision, in every town</p>
      </div>
    </form>
  );
}
