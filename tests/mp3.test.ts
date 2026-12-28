import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cut, framesStandAlone, indexFrames, join, upTo } from "../convex/mp3";

// Three real seconds of the Denver recording (the clerk calling the first name of a roll call),
// encoded the way every stored chunk is: 24 kHz, mono, 64 kbit/s, each frame standing alone.
const bytes = new Uint8Array(readFileSync("tests/fixtures/denver-13100-rollcall-3s.mp3"));
const FRAME_MS = 24;
const FRAME_BYTES = 192;

describe("finding the frames of an MP3 file", () => {
  it("reads the rate, the frame size and every audio frame", () => {
    const mp3 = indexFrames(bytes);
    expect(mp3.sampleRate).toBe(24000);
    expect(mp3.samplesPerFrame).toBe(576);
    // Three seconds at 24 milliseconds a frame, plus the frames the encoder's delay and padding add.
    expect(mp3.frames.length).toBeGreaterThanOrEqual(125);
    expect(mp3.frames.length).toBeLessThanOrEqual(128);
    expect(mp3.frames.every((frame) => frame.size === FRAME_BYTES)).toBe(true);
  });

  it("leaves out the leading frame that only describes the file", () => {
    const mp3 = indexFrames(bytes);
    const before = bytes.slice(0, mp3.frames[0].at);
    expect(new TextDecoder("latin1").decode(before)).toContain("Info");
    // The encoder says how late its audio starts: one whole frame in this file.
    expect(mp3.delay).toBe(576);
  });

  it("puts the frames end to end with nothing between them", () => {
    const { frames } = indexFrames(bytes);
    for (let i = 1; i < frames.length; i++) expect(frames[i].at).toBe(frames[i - 1].at + frames[i - 1].size);
  });

  it("refuses bytes that are not MP3", () => {
    expect(() => indexFrames(new TextEncoder().encode("this is a text file, not audio"))).toThrow("not MP3");
  });
});

describe("cutting a stretch out by copying whole frames", () => {
  const mp3 = indexFrames(bytes);

  it("returns whole frames that cover what was asked for, to within one frame", () => {
    const piece = cut(bytes, mp3, 1000, 2000);
    expect(piece.bytes.length % FRAME_BYTES).toBe(0);
    expect(piece.startMs).toBeLessThanOrEqual(1000);
    expect(piece.startMs).toBeGreaterThan(1000 - FRAME_MS);
    expect(piece.endMs).toBeGreaterThanOrEqual(2000);
    expect(piece.endMs).toBeLessThan(2000 + FRAME_MS);
    expect(piece.bytes.length).toBe(Math.round((piece.endMs - piece.startMs) / FRAME_MS) * FRAME_BYTES);
  });

  it("gives back audio a player can read on its own", () => {
    const piece = cut(bytes, mp3, 500, 1500);
    const again = indexFrames(piece.bytes);
    expect(again.sampleRate).toBe(24000);
    expect(again.frames.length).toBe(piece.bytes.length / FRAME_BYTES);
    expect(again.frames[0].at).toBe(0);
  });

  it("stays inside the file when asked for more than there is", () => {
    const piece = cut(bytes, mp3, -500, 60_000);
    expect(piece.bytes.length).toBe(mp3.frames.length * FRAME_BYTES);
    expect(piece.startMs).toBeLessThanOrEqual(0);
  });

  it("joins two cuts into one run of frames", () => {
    const first = cut(bytes, mp3, 200, 800);
    const second = cut(bytes, mp3, 1800, 2400);
    const whole = join([first.bytes, second.bytes]);
    expect(whole.length).toBe(first.bytes.length + second.bytes.length);
    expect(indexFrames(whole).frames.length).toBe(whole.length / FRAME_BYTES);
  });
});

describe("taking the start of a file", () => {
  const mp3 = indexFrames(bytes);

  it("keeps everything up to the frame that holds the moment, from the first byte", () => {
    const start = upTo(bytes, mp3, 1000);
    // What comes before the first audio frame is kept too, so the start is the same file cut short.
    expect([...start.slice(0, mp3.frames[0].at)]).toEqual([...bytes.slice(0, mp3.frames[0].at)]);
    const again = indexFrames(start);
    expect(again.frames.length * FRAME_MS).toBeGreaterThanOrEqual(1000);
    expect(again.frames.length * FRAME_MS).toBeLessThan(1000 + 3 * FRAME_MS);
    expect(start.length).toBe(mp3.frames[again.frames.length - 1].at + FRAME_BYTES);
    expect([...start]).toEqual([...bytes.slice(0, start.length)]);
  });

  it("is the start of a clip made of two cuts, without the second", () => {
    // A tab's clip: the member's words, then the roll call.
    const words = cut(bytes, mp3, 200, 1400);
    const rollCall = cut(bytes, mp3, 1800, 2400);
    const clip = join([words.bytes, rollCall.bytes]);
    const start = upTo(clip, indexFrames(clip), words.endMs - words.startMs - FRAME_MS);
    expect(Math.abs(start.length - words.bytes.length)).toBeLessThanOrEqual(2 * FRAME_BYTES);
    expect(start.length).toBeLessThan(clip.length - rollCall.bytes.length + 2 * FRAME_BYTES);
  });

  it("gives the whole file when asked for more than there is", () => {
    expect(upTo(bytes, mp3, 60_000).length).toBe(mp3.frames[mp3.frames.length - 1].at + FRAME_BYTES);
    expect(upTo(bytes, mp3, -500).length).toBe(mp3.frames[0].at + FRAME_BYTES);
  });
});

describe("telling whether a file can be cut this way", () => {
  it("says yes for audio encoded with every frame standing alone", () => {
    expect(framesStandAlone(bytes, indexFrames(bytes))).toBe(true);
  });

  it("says no when a frame reaches back into the one before it", () => {
    const mp3 = indexFrames(bytes);
    const borrowed = bytes.slice();
    // The byte after a frame's header says how far back its data starts.
    borrowed[mp3.frames[40].at + 4] = 12;
    expect(framesStandAlone(borrowed, mp3)).toBe(false);
  });
});
