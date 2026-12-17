import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { encodeMp3 } from "./mp3-encode.ts";

/** SHA-256 of the stereo 192 kbps fixture. Locks the encoder output. */
const GOLDEN_STEREO_192 = "88528a6753560400ea2b668e78c9ed70f9d36e2b32097381ddef1e8a1edd4155";

function tone(length: number, step: number): Int16Array {
  const samples = new Int16Array(length);
  for (let i = 0; i < length; i += 1) {
    samples[i] = Math.round(Math.sin(i / step) * 12000);
  }
  return samples;
}

test("stereo encode is deterministic and starts with an MP3 frame", () => {
  const left = tone(1152 * 8, 18);
  const right = tone(1152 * 8, 27);
  const first = encodeMp3(left, right, 2, 44100, 192);
  const second = encodeMp3(left, right, 2, 44100, 192);
  assert.deepEqual(first, second);
  assert.ok(first.length > 128);
  assert.equal(first[0], 0xff);
  assert.equal(first[1] & 0xe0, 0xe0);
  assert.equal(createHash("sha256").update(first).digest("hex"), GOLDEN_STEREO_192);
});

test("a higher bitrate writes a larger file for the same PCM", () => {
  const left = tone(1152 * 12, 16);
  const right = tone(1152 * 12, 22);
  const small = encodeMp3(left, right, 2, 44100, 96);
  const large = encodeMp3(left, right, 2, 44100, 256);
  assert.ok(large.length > small.length);
});

test("mono encode does not require a distinct right channel", () => {
  const left = tone(1152 * 4, 20);
  const mono = encodeMp3(left, left, 1, 44100, 128);
  assert.equal(mono[0], 0xff);
  assert.ok(mono.length > 64);
});
