// The two short sounds of a take: a rising pair when NexQ starts listening, a falling pair when it stops.
// Quiet sine notes, made on the spot (no sound files). Off in Settings > Voice.

const NOTES = {
  start: [523.25, 659.25], // C5, E5
  stop: [587.33, 440], // D5, A4
} as const;

const NOTE_S = 0.09;
const GAP_S = 0.025;
const ATTACK_S = 0.015;
const GAIN = 0.16;

let context: AudioContext | null = null;
let rest: number | undefined;

export type Cue = keyof typeof NOTES;

export function playCue(cue: Cue): void {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    // A new or sleeping context needs a moment before its first sound (a Bluetooth headset switches its route).
    const waking = !context || context.state !== "running";
    context ??= new Ctor();
    const ctx = context;
    window.clearTimeout(rest);
    void ctx.resume?.();
    let at = ctx.currentTime + (waking ? 0.06 : 0.01);
    for (const freq of NOTES[cue]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(GAIN, at + ATTACK_S);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_S);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + NOTE_S + 0.02);
      at += NOTE_S + GAP_S;
    }
    // Once the notes are over the context sleeps: no open audio stream, no wake-ups between takes.
    rest = window.setTimeout(() => void ctx.suspend?.().catch(() => {}), (at - ctx.currentTime) * 1000 + 250);
  } catch {
    // No sound is not worth a message.
  }
}
