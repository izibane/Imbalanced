import assert from "node:assert/strict";
import test from "node:test";
import { readMediaInfo } from "./media-info.ts";

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u32le(value: number): Uint8Array {
  return Uint8Array.of(value & 255, (value >> 8) & 255, (value >> 16) & 255, (value >> 24) & 255);
}

function u32(value: number): Uint8Array {
  return Uint8Array.of((value >> 24) & 255, (value >> 16) & 255, (value >> 8) & 255, value & 255);
}

test("WAV duration comes from the header, not a decode", () => {
  const fmt = concat(Uint8Array.of(1, 0, 1, 0), u32le(8000), u32le(16000), Uint8Array.of(2, 0, 16, 0));
  const pcm = new Uint8Array(8000 * 2);
  const wav = concat(
    ascii("RIFF"),
    u32le(4 + 8 + fmt.length + 8 + pcm.length),
    ascii("WAVE"),
    ascii("fmt "),
    u32le(fmt.length),
    fmt,
    ascii("data"),
    u32le(pcm.length),
    pcm,
  );
  const info = readMediaInfo(wav);
  assert.ok(info);
  assert.equal(info.sampleRate, 8000);
  assert.equal(info.channels, 1);
  assert.ok(Math.abs(info.duration - 1) < 0.001);
});

test("MP3 duration uses the Xing frame count", () => {
  const header = Uint8Array.of(0xff, 0xfb, 0x90, 0x00);
  const side = new Uint8Array(32);
  const xing = concat(ascii("Xing"), u32(1), u32(200));
  const frame = new Uint8Array(417);
  frame.set(header, 0);
  frame.set(side, 4);
  frame.set(xing, 36);
  const info = readMediaInfo(frame);
  assert.ok(info);
  assert.equal(info.sampleRate, 44100);
  assert.equal(info.channels, 2);
  assert.ok(Math.abs(info.duration - (200 * 1152) / 44100) < 0.0001);
});

test("a CBR MP3 reports the frame bitrate", () => {
  const frame = new Uint8Array(1044);
  frame.set(Uint8Array.of(0xff, 0xfb, 0xe0, 0x00), 0);
  const info = readMediaInfo(frame);
  assert.ok(info);
  assert.equal(info.format, "mp3");
  assert.equal(info.bitrateKbps, 320);
  assert.equal(info.sampleRate, 44100);
  assert.equal(info.channels, 2);
});

test("VBR without a byte count has no bitrate to match", () => {
  const header = Uint8Array.of(0xff, 0xfb, 0x90, 0x00);
  const side = new Uint8Array(32);
  const xing = concat(ascii("Xing"), u32(1), u32(200));
  const frame = new Uint8Array(417);
  frame.set(header, 0);
  frame.set(side, 4);
  frame.set(xing, 36);
  const info = readMediaInfo(frame);
  assert.ok(info);
  assert.equal(info.bitrateKbps, null);
});

test("FLAC duration comes from STREAMINFO", () => {
  const info = new Uint8Array(34);
  const sampleRate = 44100;
  const samples = 44100 * 2;
  const packed = (BigInt(sampleRate) << 44n) | (1n << 41n) | (15n << 36n) | BigInt(samples);
  for (let i = 0; i < 8; i += 1) info[10 + i] = Number((packed >> BigInt(56 - i * 8)) & 0xffn);
  const block = concat(Uint8Array.of(0x80, 0, 0, 34), info);
  const flac = concat(ascii("fLaC"), block);
  const read = readMediaInfo(flac);
  assert.ok(read);
  assert.equal(read.sampleRate, 44100);
  assert.equal(read.channels, 2);
  assert.ok(Math.abs(read.duration - 2) < 0.001);
});
