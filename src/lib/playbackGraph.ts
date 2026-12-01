import type { RecordingLayout } from "./types";

/**
 * Gain that brings the mono downmix of a recording back to the loudness the
 * old single track had.
 *
 * Old (`mixed`) files are one mono track: nothing to add. A `split` file keeps
 * You on channel 0 and Them on channel 1; the browser's mono downmix is
 * (You + Them) / 2, half of what the single track held (the sum), so it is
 * doubled.
 */
export function downmixGain(layout: RecordingLayout | undefined): number {
  return layout === "split" ? 2 : 1;
}

/** The slice of a Web Audio context the graph needs (so it can be tested). */
export interface PlaybackGraphContext {
  createGain(): GainNode;
  destination: AudioNode;
}

/** The two gain stages of the playback graph. */
export interface PlaybackGraph {
  /** Mono downmix; its gain follows the recording's layout. */
  downmix: GainNode;
  /** The player's volume control drives this one. */
  volume: GainNode;
}

/**
 * Wires `source -> mono downmix -> volume -> destination` and returns both
 * gain nodes. When the same element plays another recording, only
 * `downmix.gain` has to change (see `downmixGain`).
 *
 * The downmix node is explicitly one channel, so a two-channel recording is
 * mixed down to mono by the speakers rule whatever the output device is, and
 * one-channel files pass through unchanged.
 */
export function connectPlaybackGraph(
  ctx: PlaybackGraphContext,
  source: AudioNode,
  volume: number,
  layout: RecordingLayout | undefined,
): PlaybackGraph {
  const downmix = ctx.createGain();
  downmix.channelCount = 1;
  downmix.channelCountMode = "explicit";
  downmix.channelInterpretation = "speakers";
  downmix.gain.value = downmixGain(layout);

  const gain = ctx.createGain();
  gain.gain.value = volume;

  source.connect(downmix);
  downmix.connect(gain);
  gain.connect(ctx.destination);
  return { downmix, volume: gain };
}
