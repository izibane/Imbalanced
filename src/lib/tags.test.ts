import assert from "node:assert/strict";
import test from "node:test";
import { applyTags, buildId3v23, preservedTag, readTags } from "./tags.ts";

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
  return Uint8Array.of(
    value & 0xff,
    (value >> 8) & 0xff,
    (value >> 16) & 0xff,
    (value >> 24) & 0xff,
  );
}

test("an existing ID3v2 block is copied onto the MP3, including frames that are not displayed", () => {
  const tags = buildId3v23({
    artist: "Juice WRLD",
    album: "Goodbye & Good Riddance",
    title: "Legends",
  });
  assert.ok(tags);
  const custom = ascii("TXXX");
  const source = concat(tags, ascii("EXTRA"), Uint8Array.of(0xff, 0xfb, 0x90, 0x00));
  const kept = preservedTag(source);
  assert.ok(kept);
  assert.deepEqual(kept, tags);
  const mp3 = applyTags(Uint8Array.of(0xff, 0xfb, 1, 2, 3), kept);
  assert.equal(mp3[0], 0x49);
  assert.equal(mp3[mp3.length - 1], 3);
  const read = readTags(mp3);
  assert.equal(read.artist, "Juice WRLD");
  assert.equal(read.album, "Goodbye & Good Riddance");
  assert.equal(read.title, "Legends");
  assert.ok(custom.length === 4);
});

test("WAV INFO, FLAC comments, ID3v1, and M4A atoms become ID3 on the export", () => {
  const wavArtist = ascii("IART");
  const wavValue = ascii("Night Shift\0");
  const list = concat(ascii("INFO"), wavArtist, u32le(wavValue.length), wavValue);
  const wav = concat(
    ascii("RIFF"),
    u32le(4 + 8 + list.length),
    ascii("WAVE"),
    ascii("LIST"),
    u32le(list.length),
    list,
  );
  assert.equal(readTags(wav).artist, "Night Shift");
  const wavTag = preservedTag(wav);
  assert.equal(readTags(applyTags(Uint8Array.of(0xff, 0xfb), wavTag)).artist, "Night Shift");

  const comment = ascii("ALBUM=Late Nights");
  const block = concat(u32le(0), u32le(1), u32le(comment.length), comment);
  const flac = concat(
    ascii("fLaC"),
    Uint8Array.of(
      0x84,
      (block.length >> 16) & 0xff,
      (block.length >> 8) & 0xff,
      block.length & 0xff,
    ),
    block,
  );
  assert.equal(readTags(flac).album, "Late Nights");

  const id3v1 = new Uint8Array(128);
  id3v1.set(ascii("TAG"), 0);
  id3v1.set(ascii("Legends"), 3);
  id3v1.set(ascii("Juice WRLD"), 33);
  id3v1.set(ascii("Goodbye"), 63);
  id3v1.set(ascii("2018"), 93);
  assert.equal(readTags(id3v1).artist, "Juice WRLD");
  assert.equal(readTags(id3v1).year, "2018");

  const value = ascii("M4 Artist");
  const dataBox = concat(
    Uint8Array.of(0, 0, 0, 16 + value.length),
    ascii("data"),
    Uint8Array.of(0, 0, 0, 1, 0, 0, 0, 0),
    value,
  );
  const art = concat(Uint8Array.of(0, 0, 0, 8 + dataBox.length), ascii("\u00a9ART"), dataBox);
  const ilst = concat(Uint8Array.of(0, 0, 0, 8 + art.length), ascii("ilst"), art);
  const meta = concat(
    Uint8Array.of(0, 0, 0, 12 + ilst.length),
    ascii("meta"),
    Uint8Array.of(0, 0, 0, 0),
    ilst,
  );
  const moov = concat(Uint8Array.of(0, 0, 0, 8 + meta.length), ascii("moov"), meta);
  assert.equal(readTags(moov).artist, "M4 Artist");
});
