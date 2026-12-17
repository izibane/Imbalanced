import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}

function png(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    pixels.copy(raw, row + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const size = 512;
const pixels = Buffer.alloc(size * size * 4);
const radius = 96;

function inside(x, y) {
  const left = radius;
  const right = size - radius;
  const top = radius;
  const bottom = size - radius;
  if (x >= left && x < right) return true;
  if (y >= top && y < bottom) return true;
  const cx = x < left ? left : right;
  const cy = y < top ? top : bottom;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function wave(x) {
  const t = (x - 70) / (size - 140);
  if (t < 0 || t > 1) return null;
  const wobble =
    Math.sin(t * Math.PI * 6) * 54 +
    Math.sin(t * Math.PI * 13) * 22 +
    Math.sin(t * Math.PI * 2) * 18;
  return size / 2 + wobble;
}

for (let y = 0; y < size; y += 1) {
  for (let x = 0; x < size; x += 1) {
    const i = (y * size + x) * 4;
    if (!inside(x, y)) continue;
    pixels[i] = 0x1a;
    pixels[i + 1] = 0x16;
    pixels[i + 2] = 0x24;
    pixels[i + 3] = 255;
    const mid = wave(x);
    if (mid !== null && Math.abs(y - mid) <= 7) {
      pixels[i] = 0x8b;
      pixels[i + 1] = 0x6c;
      pixels[i + 2] = 0xc9;
    }
  }
}

writeFileSync(new URL("../electron/icon.png", import.meta.url), png(size, pixels));
