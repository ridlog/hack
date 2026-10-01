import { describe, expect, it } from "vitest";

import { audioBufferToWav } from "../src/lib/audio";

function fakeBuffer(channels: Float32Array[], sampleRate: number): AudioBuffer {
  return {
    sampleRate,
    numberOfChannels: channels.length,
    length: channels[0].length,
    duration: channels[0].length / sampleRate,
    getChannelData: (i: number) => channels[i],
  } as unknown as AudioBuffer;
}

async function blobBytes(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result as ArrayBuffer);
    fr.onerror = () => reject(fr.error);
    fr.readAsArrayBuffer(blob);
  });
}

describe("audioBufferToWav", () => {
  it("mixes stereo down to mono by averaging", async () => {
    const blob = await audioBufferToWav(
      fakeBuffer([new Float32Array([1, -1]), new Float32Array([0.5, 0.5])], 8000),
    );
    const dv = new DataView(await blobBytes(blob));
    expect(dv.getUint32(24, true)).toBe(8000);
    expect(dv.getUint16(22, true)).toBe(1); // mono
    // (1+0.5)/2 = 0.75 -> 24692 左右; (-1+0.5)/2 = -0.25 -> -8192 左右
    expect(Math.abs(dv.getInt16(44, true) - Math.round(0.75 * 32767))).toBeLessThanOrEqual(1);
    expect(Math.abs(dv.getInt16(46, true) - Math.round(-0.25 * 32767))).toBeLessThanOrEqual(1);
  });

  it("passes mono through", async () => {
    const blob = await audioBufferToWav(fakeBuffer([new Float32Array([0, 0.25])], 16000));
    const dv = new DataView(await blobBytes(blob));
    expect(dv.getInt16(44, true)).toBe(0);
    expect(dv.getInt16(46, true)).toBe(Math.round(0.25 * 32767));
  });
});
