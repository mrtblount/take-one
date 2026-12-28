// Cutting MP3 audio without decoding it.
//
// An MP3 file is a run of small frames, each holding a fixed slice of time (24 milliseconds at the
// rate recordings are stored at here). When the encoder is told not to borrow space between frames,
// every frame stands alone, so a stretch of the recording is just a run of whole frames copied out.
// That is all a tab's clip is. It needs no audio library, so it runs inside a Convex action.
//
// Plain functions, no Convex imports.

/** One frame: where it starts in the file and how many bytes it is. */
type Frame = { at: number; size: number };

export type Mp3 = {
  sampleRate: number;
  /** Audio samples in each frame: 1152 for MPEG-1, 576 for MPEG-2 and 2.5. */
  samplesPerFrame: number;
  /** Every frame that holds audio, in order. A leading information frame is left out. */
  frames: Frame[];
  /** Samples a player produces before the first real sample: the encoder's delay plus the decoder's own. */
  delay: number;
};

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] } as const;
/** Every MP3 decoder is this many samples late. An information frame records the encoder's delay less this. */
const DECODER_DELAY = 529;
/** The encoder's own delay when the file does not say: the usual encoder's default. */
const USUAL_DELAY = 576;

/** Reads one frame's header. Null when the bytes at `at` are not the start of a Layer III frame. */
function headerAt(bytes: Uint8Array, at: number) {
  if (at + 4 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) return null;
  const version = (bytes[at + 1] >> 3) & 3;
  const layer = (bytes[at + 1] >> 1) & 3;
  const bitrateIndex = bytes[at + 2] >> 4;
  const rateIndex = (bytes[at + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
  const mpeg1 = version === 3;
  const sampleRate = RATES[version as 0 | 2 | 3][rateIndex];
  const bitrate = (mpeg1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex] * 1000;
  const padding = (bytes[at + 2] >> 1) & 1;
  const mono = bytes[at + 3] >> 6 === 3;
  return {
    sampleRate,
    samplesPerFrame: mpeg1 ? 1152 : 576,
    size: Math.floor(((mpeg1 ? 144 : 72) * bitrate) / sampleRate) + padding,
    // The bytes between the header and the frame's audio data, where an information frame keeps its tag.
    sideInfo: mpeg1 ? (mono ? 17 : 32) : mono ? 9 : 17,
  };
}

const textAt = (bytes: Uint8Array, at: number, text: string) => [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0));

/** Finds every audio frame in an MP3 file. Throws when the bytes are not MP3. */
export function indexFrames(bytes: Uint8Array): Mp3 {
  let at = 0;
  // A tag of song information may come first. Its length is written seven bits to a byte.
  if (textAt(bytes, 0, "ID3")) at = 10 + ((bytes[6] & 0x7f) << 21) + ((bytes[7] & 0x7f) << 14) + ((bytes[8] & 0x7f) << 7) + (bytes[9] & 0x7f);
  while (at < bytes.length && !headerAt(bytes, at)) at++;
  const first = headerAt(bytes, at);
  if (!first) throw new Error("These bytes are not MP3 audio.");

  let delay = USUAL_DELAY + DECODER_DELAY;
  const tag = at + 4 + first.sideInfo;
  if (textAt(bytes, tag, "Info") || textAt(bytes, tag, "Xing")) {
    // The first frame only describes the file. The delay is in it, twelve bits wide, after the
    // fields its flags say are present and the nine letters of the encoder's name.
    const flags = bytes[tag + 7];
    const encoder = tag + 8 + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
    const written = (bytes[encoder + 21] << 4) | (bytes[encoder + 22] >> 4);
    if (written > 0 && written < 3000) delay = written + DECODER_DELAY;
    at += first.size;
  }

  const frames: Frame[] = [];
  while (at < bytes.length) {
    const header = headerAt(bytes, at);
    if (!header || at + header.size > bytes.length) break;
    frames.push({ at, size: header.size });
    at += header.size;
  }
  return { sampleRate: first.sampleRate, samplesPerFrame: first.samplesPerFrame, frames, delay };
}

/**
 * Copies out the frames that cover a stretch of the recording. Times are in milliseconds from the
 * start of this file's audio. Returns the bytes, and the moment the copy really starts and ends,
 * which is at most one frame either side of what was asked for.
 */
export function cut(bytes: Uint8Array, mp3: Mp3, fromMs: number, toMs: number): { bytes: Uint8Array; startMs: number; endMs: number } {
  const frameMs = (mp3.samplesPerFrame / mp3.sampleRate) * 1000;
  const delayMs = (mp3.delay / mp3.sampleRate) * 1000;
  const first = Math.max(0, Math.min(mp3.frames.length - 1, Math.floor((fromMs + delayMs) / frameMs)));
  const last = Math.max(first, Math.min(mp3.frames.length - 1, Math.floor((toMs + delayMs) / frameMs)));
  const start = mp3.frames[first].at;
  const end = mp3.frames[last].at + mp3.frames[last].size;
  return {
    bytes: bytes.slice(start, end),
    startMs: first * frameMs - delayMs,
    endMs: (last + 1) * frameMs - delayMs,
  };
}

/**
 * The start of a file, up to a moment: every byte through the frame that holds that moment. A frame
 * only ever borrows from the frames before it, so the start of any MP3 plays on its own, whether or
 * not its frames stand alone.
 */
export function upTo(bytes: Uint8Array, mp3: Mp3, toMs: number): Uint8Array {
  if (mp3.frames.length === 0) return bytes;
  const frameMs = (mp3.samplesPerFrame / mp3.sampleRate) * 1000;
  const delayMs = (mp3.delay / mp3.sampleRate) * 1000;
  const last = mp3.frames[Math.max(0, Math.min(mp3.frames.length - 1, Math.floor((toMs + delayMs) / frameMs)))];
  return bytes.slice(0, last.at + last.size);
}

/** Joins cuts into one playable file. Frames stand alone, so putting them end to end is all it takes. */
export function join(parts: Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

/**
 * Whether every frame stands alone. An encoder normally lets a frame borrow a few spare bytes from
 * the frames before it; a file made that way cannot be cut by copying frames, because the first
 * frame of a cut would reach back for bytes that are no longer there. Each frame says how far back
 * its data starts, and in a file that can be cut that distance is always zero.
 */
export function framesStandAlone(bytes: Uint8Array, mp3: Mp3): boolean {
  const wide = mp3.samplesPerFrame === 1152;
  return mp3.frames.every((frame) => {
    const hasChecksum = (bytes[frame.at + 1] & 1) === 0;
    const side = frame.at + 4 + (hasChecksum ? 2 : 0);
    // Nine bits in MPEG-1, eight in MPEG-2.
    return wide ? bytes[side] === 0 && bytes[side + 1] >> 7 === 0 : bytes[side] === 0;
  });
}
