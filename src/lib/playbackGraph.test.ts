import { describe, expect, it } from "vitest";
import { connectPlaybackGraph, downmixGain } from "./playbackGraph";

function fakeNode(name: string) {
  const node = {
    name,
    channelCount: 2,
    channelCountMode: "max",
    channelInterpretation: "speakers",
    gain: { value: 1 },
    to: [] as unknown[],
    connect(target: unknown) {
      node.to.push(target);
      return target;
    },
  };
  return node;
}

function fakeContext() {
  const gains: ReturnType<typeof fakeNode>[] = [];
  const destination = fakeNode("destination");
  return {
    gains,
    destination,
    ctx: {
      createGain: () => {
        const g = fakeNode(`gain${gains.length}`);
        gains.push(g);
        return g as unknown as GainNode;
      },
      destination: destination as unknown as AudioNode,
    },
  };
}

describe("playback graph", () => {
  it("doubles a split recording's downmix and leaves old mono files alone", () => {
    expect(downmixGain("split")).toBe(2);
    expect(downmixGain("mixed")).toBe(1);
    expect(downmixGain(undefined)).toBe(1);
  });

  it("downmixes to explicit mono between the source and the volume control", () => {
    const { ctx, gains, destination } = fakeContext();
    const source = fakeNode("source");
    const graph = connectPlaybackGraph(ctx, source as unknown as AudioNode, 1.5, "split");
    const [downmix, vol] = gains;

    expect(graph.volume).toBe(vol);
    expect(graph.downmix).toBe(downmix);
    expect(downmix.channelCount).toBe(1);
    expect(downmix.channelCountMode).toBe("explicit");
    expect(downmix.channelInterpretation).toBe("speakers");
    expect(downmix.gain.value).toBe(2);
    expect(vol.gain.value).toBe(1.5);
    expect(source.to).toEqual([downmix]);
    expect(downmix.to).toEqual([vol]);
    expect(vol.to).toEqual([destination]);
  });

  it("keeps today's loudness for a mixed (old) recording", () => {
    const { ctx, gains } = fakeContext();
    connectPlaybackGraph(ctx, fakeNode("source") as unknown as AudioNode, 1, "mixed");
    expect(gains[0].gain.value).toBe(1);
    expect(gains[0].channelCount).toBe(1);
  });
});
