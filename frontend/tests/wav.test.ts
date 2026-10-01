import { describe, expect, it } from "vitest";

import { encodeWav } from "../src/lib/wav";

describe("encodeWav", () => {
  it("writes RIFF/WAVE header with correct sizes", () => {
    const buf = encodeWav(new Float32Array(100), 16000);
    const bytes = new Uint8Array(buf);
    expect(bytes.length).toBe(44 + 200);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe("WAVE");
    const dv = new DataView(buf);
    expect(dv.getUint32(4, true)).toBe(36 + 200);
    expect(dv.getUint32(24, true)).toBe(16000);
    expect(dv.getUint32(40, true)).toBe(200);
  });

  it("clamps and converts to int16 little-endian", () => {
    const buf = encodeWav(new Float32Array([0.5, -0.5, 2, -2]), 16000);
    const dv = new DataView(buf);
    expect(dv.getInt16(44, true)).toBe(Math.round(0.5 * 32767));
    expect(dv.getInt16(46, true)).toBe(Math.round(-0.5 * 32767));
    expect(dv.getInt16(48, true)).toBe(32767);
    expect(dv.getInt16(50, true)).toBe(-32768);
  });
});
