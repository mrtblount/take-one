import type { Paper } from "../../convex/views";
import type { Rulebook } from "../data/types";
import { seedOf } from "../paper/random";
import { Staple } from "../scene/Staple";

type State = Rulebook["states"][number];
type Step = Rulebook["transitions"][number];

const PAPERS: Record<string, Paper> = {
  checked: "green",
  posted: "canary",
  flagged: "pink",
  held: "blue",
};

/**
 * The rules a flyer lives by, drawn on the pole: a slip of paper for each state, and marker arrows
 * between them. Nothing here is written out by hand. The main line runs downward in the order the
 * rules list their states. A state that leads back to the beginning is a detour, and hangs beside it.
 */
export function LifeOfAFlyer({
  rules: { description, states, transitions },
}: {
  rules: Rulebook;
}) {
  const real = states.filter((state) => state.kind !== "start");
  const first = real[0]?.kind;
  const isDetour = ({ kind }: State) =>
    transitions.some((step) => step.from === kind && step.to === first);
  const line = real.filter((state) => !isDetour(state));
  const detours = real.filter(isDetour);

  const between = (a?: State, b?: State) =>
    transitions.filter(
      (step) =>
        a &&
        b &&
        ((step.from === a.kind && step.to === b.kind) ||
          (step.from === b.kind && step.to === a.kind)),
    );
  // A step that joins neither neighbours nor a detour cannot be drawn as a line, so it names where it goes.
  const isDrawn = (step: Step) =>
    detours.some(({ kind }) => kind === step.from || kind === step.to) ||
    line.some((state, i) => between(state, line[i + 1]).includes(step));

  return (
    <div className="life">
      <h2>the life of a flyer</h2>
      <p className="life-rules">{description}</p>
      <div className="life-drawing">
        {line.map((state, i) => (
          <div key={state.kind} className="contents">
            <Slip state={state} />
            <Arrows
              steps={[
                ...between(state, line[i + 1]),
                ...transitions.filter(
                  (step) =>
                    step.from === state.kind && step.to && !isDrawn(step),
                ),
              ]}
              isDown={(step) => step.from === state.kind}
              leadsAway={(step) => !isDrawn(step)}
            />
          </div>
        ))}
        {detours.map((detour) => {
          const joins = line.map((state) => between(state, detour));
          const last = joins.reduce(
            (latest, steps, i) => (steps.length ? i : latest),
            0,
          );
          return (
            <div
              key={detour.kind}
              className="detour"
              style={{ gridRow: `1 / ${last * 2 + 2}` }}
            >
              <Arrows
                steps={joins[0]}
                isDown={(step) => step.to === detour.kind}
                meetsLine="top"
              />
              <Slip state={detour} />
              <Arrows
                steps={joins.slice(1).flat()}
                isDown={(step) => step.from === detour.kind}
                meetsLine="bottom"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Slip({ state: { kind, description, count } }: { state: State }) {
  return (
    <div
      className="life-slip sheet"
      data-paper={PAPERS[kind] ?? "white"}
      style={{
        rotate: `${(((seedOf(kind) % 50) / 50 - 0.5) * 3.4).toFixed(1)}deg`,
      }}
    >
      <Staple
        className="top-[7px] left-[calc(50%-11px)]"
        turn={(seedOf(kind) % 40) - 20}
      />
      <h3>{kind}</h3>
      <p>{description}</p>
      <p className="life-count">{count} right now</p>
    </div>
  );
}

type ArrowsProps = {
  steps: Step[];
  isDown: (step: Step) => boolean;
  /** It goes to a slip that is not next to this one, so its arrow points at that slip's name instead. */
  leadsAway?: (step: Step) => boolean;
  /** For a detour: the end where its arrows bend over to the main line. */
  meetsLine?: "top" | "bottom";
};

const leadsNowhereElse = () => false;

/**
 * The steps between two slips. Those going up come first and those going down last, so that every
 * arrowhead touches the slip it leads to. Between them are the ones that lead somewhere else.
 */
function Arrows({
  steps,
  isDown,
  leadsAway = leadsNowhereElse,
  meetsLine,
}: ArrowsProps) {
  if (!steps.length) return null;
  const between = steps.filter((step) => !leadsAway(step));
  const inOrder = [
    ...between.filter((step) => !isDown(step)),
    ...steps.filter(leadsAway),
    ...between.filter(isDown),
  ];
  const bends =
    meetsLine === "top" ? 0 : meetsLine === "bottom" ? inOrder.length - 1 : -1;
  return (
    <ul className="life-arrows">
      {inOrder.map((step, i) => (
        <li
          key={`${step.from} ${step.event}`}
          data-up={!isDown(step) || undefined}
          data-bends={i === bends ? meetsLine : undefined}
        >
          {leadsAway(step) ? (
            <svg aria-hidden className="life-away" viewBox="0 0 34 34">
              <path d="M9 2C6 13 10 21 30 20" />
              <path d="M21 11C25 14 28 17 31 20C27 22 24 25 22 29" />
            </svg>
          ) : (
            <>
              <svg
                aria-hidden
                className="life-shaft"
                viewBox="0 0 20 100"
                preserveAspectRatio="none"
              >
                <path d="M11 1C5 28 15 62 10 99" />
              </svg>
              <svg aria-hidden className="life-head" viewBox="0 0 26 18">
                <path d="M3 3C8 7 11 11 13.500 16C16 10 19 6 24 2" />
              </svg>
            </>
          )}
          {i === bends && (
            <svg
              aria-hidden
              className="life-bend"
              viewBox="0 0 50 24"
              preserveAspectRatio="none"
            >
              <path
                d={
                  meetsLine === "top"
                    ? "M48 23C47 10 34 6 5 9"
                    : "M48 1C46 13 32 19 3 16"
                }
              />
            </svg>
          )}
          <p>
            <span className="sr-only">
              From {step.from} to {step.to}:{" "}
            </span>
            {leadsAway(step) && <u>{step.to}.</u>} {step.description}
          </p>
          {step.whyNot && (
            <p className="life-refusal">
              <b>The rules say no when:</b> {step.whyNot}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
