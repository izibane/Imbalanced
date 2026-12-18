import assert from "node:assert/strict";
import test from "node:test";
import { matchesSelectedQuality } from "./quality.ts";

const preset = { kbps: 192, sampleRate: 44100, channels: 2 };

test("same quality is MP3 bitrate, sample rate, and channels", () => {
  assert.equal(
    matchesSelectedQuality(
      { format: "mp3", bitrateKbps: 192, sampleRate: 44100, channels: 2 },
      preset,
    ),
    true,
  );
  assert.equal(
    matchesSelectedQuality(
      { format: "mp3", bitrateKbps: 320, sampleRate: 44100, channels: 2 },
      preset,
    ),
    false,
  );
  assert.equal(
    matchesSelectedQuality(
      { format: "mp3", bitrateKbps: 192, sampleRate: 48000, channels: 2 },
      preset,
    ),
    false,
  );
  assert.equal(
    matchesSelectedQuality(
      { format: "mp3", bitrateKbps: 192, sampleRate: 44100, channels: 1 },
      preset,
    ),
    false,
  );
  assert.equal(
    matchesSelectedQuality(
      { format: "wav", bitrateKbps: null, sampleRate: 44100, channels: 2 },
      preset,
    ),
    false,
  );
  assert.equal(
    matchesSelectedQuality(
      { format: "mp3", bitrateKbps: null, sampleRate: 44100, channels: 2 },
      preset,
    ),
    false,
  );
});
