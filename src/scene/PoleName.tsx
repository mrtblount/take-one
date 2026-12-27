type Props = {
  /** Which pole it is. One name on a page has each, so that it can be seen to go from page to page. */
  id: string;
  name: string;
  /** Two letters, set small after the name. A state's own body has none. */
  state?: string;
  /** Who votes here: "City Council". */
  body: string;
};

/** The sign on every pole, near or far: the place, and under it the body that votes there. */
export function PoleName({ id, name, state, body }: Props) {
  return (
    <span
      className="blade"
      style={{
        viewTransitionName: `pole-${id}`,
        viewTransitionClass: "travels",
      }}
    >
      {name}
      {state && (
        <>
          &nbsp;<small>{state}</small>
        </>
      )}{" "}
      <span className="blade-body">{body}</span>
    </span>
  );
}
