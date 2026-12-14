// Components/Demo.astro and scripts/demo-video.ts (the script reads the labels from data attributes).
export const demo = {
  title: 'See the real app in a call.',
  // {version} is the app version the video was recorded on.
  lede: "This is NexQ's built-in demo mode on v{version}, playing a scripted interview. The answer is slowed down so you can read it, and the recording has no sound.",
  /** The play button. */
  play: 'Play the demo video (no sound)',
  /** The player once it is playing. */
  videoLabel: 'NexQ demo mode, a scripted conversation. No sound.',
};
