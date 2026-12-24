let context: AudioContext | undefined;

/** The sound of the perforation giving: a quarter second of rustle, with a click for each fibre that snaps. */
export function rip(): void {
  try {
    context ??= new AudioContext();
    void context.resume();
    const seconds = 0.24;
    const buffer = context.createBuffer(
      1,
      context.sampleRate * seconds,
      context.sampleRate,
    );
    const samples = buffer.getChannelData(0);
    let snap = 0;
    for (let i = 0; i < samples.length; i++) {
      snap = Math.random() < 0.01 ? 1 : snap * 0.984;
      const swell = Math.sin(Math.PI * (i / samples.length) ** 0.55) ** 1.4;
      samples[i] = (Math.random() * 2 - 1) * (0.22 + snap) * swell;
    }
    const source = new AudioBufferSourceNode(context, { buffer });
    const paper = new BiquadFilterNode(context, {
      type: "bandpass",
      frequency: 2600,
      Q: 0.6,
    });
    paper.frequency.exponentialRampToValueAtTime(
      5400,
      context.currentTime + seconds,
    );
    const volume = new GainNode(context, { gain: 0.2 });
    source.connect(paper).connect(volume).connect(context.destination);
    source.start();
  } catch {
    // No sound effects here. The tear still works.
  }
}
