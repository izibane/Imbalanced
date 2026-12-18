import assert from "node:assert/strict";
import test from "node:test";
import { compareFormats, encodeFormat } from "./codecs.ts";

function tone(length = 2048): { left: Int16Array; right: Int16Array } {
  const left = new Int16Array(length);
  const right = new Int16Array(length);
  for (let i = 0; i < length; i += 1) {
    left[i] = Math.round(Math.sin(i / 12) * 8000);
    right[i] = Math.round(Math.sin(i / 15) * 6000);
  }
  return { left, right };
}

test("opus and flac both produce a file", async () => {
  const { left, right } = tone();
  const opus = await encodeFormat("opus", left, right, 44100, 96);
  const flac = await encodeFormat("flac", left, right, 44100, 320);
  assert.ok(opus.length > 32);
  assert.equal(String.fromCharCode(...opus.subarray(0, 4)), "OggS");
  assert.ok(flac.length > 32);
  assert.equal(String.fromCharCode(...flac.subarray(0, 4)), "fLaC");
});

test("a comparison records time and size for each format", async () => {
  const { left, right } = tone(1152);
  const rows = await compareFormats(left, right, 44100, 128);
  assert.deepEqual(
    rows.map((row) => row.id),
    ["lame", "opus", "flac"],
  );
  for (const row of rows) {
    assert.ok(row.bytes > 0);
    assert.ok(row.ms >= 0);
  }
});
