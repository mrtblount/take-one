import type { TimedWord } from "../../convex/views";
import { useClip, useMoment } from "../audio/usePlayer";
import { Stamp } from "../flyer/Stamp";
import { voteWord, type VoicedTab } from "../flyer/votes";
import { Roll } from "./Roll";

const NO_WORDS: TimedWord[] = [];
/** After the last word there is a short gap, and then the clerk calls the member's name. */
const GAP_MS = 220;

const said = (words: TimedWord[], ms: number) =>
  words.reduce((n, word) => (word.s <= ms ? n + 1 : n), 0);

/**
 * What a member said, printed so that it can be followed by ear or read in silence. Each word goes
 * from faint to black as it is spoken; then the clerk calls the name, the member answers, and the
 * vote lands. With no remark, the roll call is all there is, so it is set as large as a remark.
 * When it was the clerk who read the vote out, nobody is quoted: only whose voice it is, and for whom.
 */
export function Said({ tab }: { tab: VoicedTab }) {
  const { id, remark, answer, lastName, note } = tab;
  const words = remark?.words ?? NO_WORDS;
  const callAt = remark ? words[words.length - 1].e + GAP_MS : 0;

  const status = useClip(id);
  const spoken = useMoment(id, (ms) => said(words, ms));
  const called = useMoment(id, (ms) => ms >= callAt);
  const answered = useMoment(id, (ms) => ms >= answer.clipOffsetMs);
  const live =
    status === "loading" || status === "playing" || status === "paused";

  return (
    <div className="said" data-live={live || undefined}>
      {remark ? (
        <Roll id={id} says={`What ${lastName} said. Scroll for the rest.`}>
          <blockquote className="said-words">
            {words.map((word, i) => (
              <Spoken
                key={i}
                toCome={i >= spoken}
                now={live && !called && i === spoken - 1}
              >
                {`${word.w} `}
              </Spoken>
            ))}
          </blockquote>
        </Roll>
      ) : (
        answer.saidBy === "member" && (
          <p className="said-none">
            No remark on this tab. This is the roll call.
          </p>
        )
      )}
      <div className="said-vote">
        {answer.saidBy === "clerk" ? (
          <p className="said-clerk">
            The voice is the clerk&rsquo;s, reading out how {lastName} votes on
            this item.
          </p>
        ) : (
          <dl className="said-call" data-large={!remark || undefined}>
            <div>
              <dt>The clerk</dt>
              <dd>
                <Spoken toCome={!called} now={live && called && !answered}>
                  {lastName}
                </Spoken>
              </dd>
            </div>
            <div>
              <dt>{lastName}</dt>
              <dd>
                {note ? (
                  // The speech models wrote different words here. No one of them is printed as hers.
                  <i>heard two ways</i>
                ) : answer.heard ? (
                  <Spoken toCome={!answered} now={live && answered}>
                    {answer.heard}
                  </Spoken>
                ) : (
                  <i>not made out</i>
                )}
              </dd>
            </div>
          </dl>
        )}
        <div className="said-box">
          {answered && <Stamp className="said-stamp">{voteWord(tab)}</Stamp>}
        </div>
      </div>
    </div>
  );
}

type SpokenProps = { children: string; toCome: boolean; now: boolean };

/** Faint until it is spoken, reversed out of a black block while it is, and black afterwards. */
function Spoken({ children, toCome, now }: SpokenProps) {
  return (
    <span
      className="spoken"
      data-to-come={toCome || undefined}
      data-now={now || undefined}
    >
      {children}
    </span>
  );
}
