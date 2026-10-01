import { encodeWav } from "./wav";

interface AudioBufferLike {
  sampleRate: number;
  numberOfChannels: number;
  getChannelData(channel: number): Float32Array;
}

/** AudioBuffer（任意声道数）混音为单声道并编码为 WAV Blob。 */
export async function audioBufferToWav(buffer: AudioBufferLike): Promise<Blob> {
  const length = buffer.getChannelData(0).length;
  const mono = new Float32Array(length);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return new Blob([encodeWav(mono, buffer.sampleRate)], { type: "audio/wav" });
}

/** 浏览器录音 Blob（webm/opus 等）解码后转 WAV。 */
export async function blobToWavBlob(blob: Blob): Promise<Blob> {
  const arrayBuffer = await blob.arrayBuffer();
  const Ctx: typeof AudioContext =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    return await audioBufferToWav(decoded);
  } finally {
    void ctx.close();
  }
}
