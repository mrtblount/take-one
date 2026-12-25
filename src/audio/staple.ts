import { prefersStillness } from "../lib/media";

let context: AudioContext | undefined;

/** One pull of the trigger: the hammer's click, the thud into the wood, and the ring of the frame. */
function shot(context: AudioContext, at: number) {
  const seconds = 0.09;
  const buffer = context.createBuffer(
    1,
    context.sampleRate * seconds,
    context.sampleRate,
  );
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 9;
  }
  const click = new AudioBufferSourceNode(context, { buffer });
  const steel = new BiquadFilterNode(context, {
    type: "bandpass",
    frequency: 3400,
    Q: 1.1,
  });
  const clickLoud = new GainNode(context, { gain: 0.16 });
  click.connect(steel).connect(clickLoud).connect(context.destination);
  click.start(at);

  const thud = new OscillatorNode(context, { type: "sine", frequency: 172 });
  thud.frequency.setValueAtTime(172, at);
  thud.frequency.exponentialRampToValueAtTime(64, at + 0.07);
  const thudLoud = new GainNode(context, { gain: 0 });
  thudLoud.gain.setValueAtTime(0.17, at);
  thudLoud.gain.exponentialRampToValueAtTime(0.001, at + 0.11);
  thud.connect(thudLoud).connect(context.destination);
  thud.start(at);
  thud.stop(at + 0.12);
}

/**
 * Two staples going in, quietly, in time with the sheet landing (src/styles/going-up.css). Only for a
 * visitor who has already used the page: nobody is startled by a page they have just opened.
 */
export function staple(): void {
  if (!navigator.userActivation?.hasBeenActive || prefersStillness()) return;
  try {
    context ??= new AudioContext();
    void context.resume();
    shot(context, context.currentTime + 0.27);
    shot(context, context.currentTime + 0.56);
  } catch {
    // No sound here. The sheet still goes up.
  }
}
