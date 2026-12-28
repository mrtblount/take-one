import { useMemo } from "react";
import type { TimedWord } from "../../convex/views";
import { player } from "../audio/player";
import { useClip, useMoment } from "../audio/usePlayer";
import { Stamp } from "../flyer/Stamp";
import { voteWord, type VoicedTab } from "../flyer/votes";
import { inPassing, marked, type Run } from "./heardAgain";
import { Roll } from "./Roll";

const NO_WORDS: TimedWord[] = [];
/** After the last word there is a short gap, and then the clerk calls the member's name. */
const GAP_MS = 220;
/** A marked word is played with what led up to it, so that it is heard in its sentence. */
const RUN_UP_MS = 1500;

const said = (words: TimedWord[], ms: number) =>
  words.reduce((n, word) => (word.s <= ms ? n + 1 : n), 0);

/**
 * What a member said, printed so that it can be followed by ear or read in silence. Each word goes
 * from faint to black as it is spoken; then the clerk calls the name, the member answers, and the
 * vote lands. With no remark, the roll call is all there is, so it is set as large as a remark.
 * When it was the clerk who read the vote out, nobody is quoted: only whose voice it is, and for whom.
 *
 * The words are one speech model's hearing. Where a second model heard another word, the word stays
 * as printed, with a dotted line under it and a note below that says what the second one heard.
 * Pressing the word plays the voice from just before it: the recording is the record.
 */
export function Said({ tab }: { tab: VoicedTab }) {
  const { id, remark, answer, lastName, note, clipUrl } = tab;
  const words = remark?.words ?? NO_WORDS;
  const callAt = remark ? words[words.length - 1].e + GAP_MS : 0;
  const second = remark?.heardAgain;
  const { runs, notes, closing } = useMemo(
    () => marked(words.length, second),
    [words.length, second],
  );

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
            {runs.map((run) => (
              <Printed
                key={run.at}
                run={run}
                words={words}
                spoken={spoken}
                now={live && !called ? spoken - 1 : -1}
                onHear={() =>
                  player.play({ id, url: clipUrl }, words[run.at].s - RUN_UP_MS)
                }
              />
            ))}
          </blockquote>
          {closing && (
            <p className="heard-notes" data-notes={notes.length}>
              {/* Each note is said in passing at its mark, for someone who is read the words aloud. */}
              {notes.map(({ mark, says }) => (
                <span key={mark} aria-hidden className="heard-note">
                  <span className="heard-mark">{mark}</span> {says}{" "}
                </span>
              ))}
              {closing}
            </p>
          )}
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

type PrintedProps = {
  run: Run;
  words: TimedWord[];
  /** How many words have been spoken, and which one is being spoken now. */
  spoken: number;
  now: number;
  onHear: () => void;
};

/**
 * One run of the printed words. A place a second speech model heard differently is a button, which
 * plays the voice from just before it, and the mark for its note follows it.
 */
function Printed({ run, words, spoken, now, onHear }: PrintedProps) {
  const last = run.at + run.words - 1;
  const notes = run.note ? [run.note, ...run.after] : run.after;
  const marks = [...new Set(notes.map(({ mark }) => mark))];
  // A mark sits against the word it follows, so the space comes after the mark.
  const printed = words.slice(run.at, last + 1).map((word, k) => (
    <Spoken
      key={run.at + k}
      toCome={run.at + k >= spoken}
      now={run.at + k === now}
    >
      {run.at + k === last && marks.length > 0 ? word.w : `${word.w} `}
    </Spoken>
  ));
  if (marks.length === 0) return printed;
  return (
    <>
      {run.note ? (
        <button
          type="button"
          className="heard-other"
          title="Hear this again"
          onClick={onHear}
        >
          {printed}
          <span className="sr-only">
            {" "}
            ({inPassing(run.note)}. Press to hear it again.)
          </span>
        </button>
      ) : (
        printed
      )}
      {marks.map((mark) => (
        <sup
          key={mark}
          aria-hidden
          className="heard-mark spoken"
          data-to-come={last >= spoken || undefined}
        >
          {mark}
        </sup>
      ))}
      {run.after.map((gap, i) => (
        <span key={i} className="sr-only">
          {" "}
          ({inPassing(gap)})
        </span>
      ))}{" "}
    </>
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
