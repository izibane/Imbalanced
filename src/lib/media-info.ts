import { id3v2Span } from "./tags.ts";

export type MediaFormat = "mp3" | "wav" | "flac" | "m4a";

export type MediaInfo = {
  duration: number;
  sampleRate: number;
  channels: number;
  format: MediaFormat;
  /** MP3 bitrate in kb/s. Null for other formats, and for VBR without a byte count. */
  bitrateKbps: number | null;
};

const MPEG1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

function latin(data: Uint8Array, offset: number, length: number): string {
  let text = "";
  for (let i = 0; i < length; i += 1) text += String.fromCharCode(data[offset + i] ?? 0);
  return text;
}

function u32(data: Uint8Array, offset: number): number {
  return (
    ((data[offset]! << 24) |
      (data[offset + 1]! << 16) |
      (data[offset + 2]! << 8) |
      data[offset + 3]!) >>>
    0
  );
}

function u32le(data: Uint8Array, offset: number): number {
  return (
    (data[offset]! |
      (data[offset + 1]! << 8) |
      (data[offset + 2]! << 16) |
      (data[offset + 3]! << 24)) >>>
    0
  );
}

function readBits(data: Uint8Array, bitOffset: number, width: number): number {
  let value = 0;
  for (let i = 0; i < width; i += 1) {
    const pos = bitOffset + i;
    const byte = data[pos >> 3] ?? 0;
    value = value * 2 + ((byte >> (7 - (pos & 7))) & 1);
  }
  return value;
}

function readWav(data: Uint8Array): MediaInfo | null {
  if (latin(data, 0, 4) !== "RIFF" || latin(data, 8, 4) !== "WAVE") return null;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  let dataBytes = 0;
  let offset = 12;
  while (offset + 8 <= data.length) {
    const id = latin(data, offset, 4);
    const size = u32le(data, offset + 4);
    const start = offset + 8;
    if (start + size > data.length) break;
    if (id === "fmt " && size >= 16) {
      channels = data[start + 2]! | (data[start + 3]! << 8);
      sampleRate = u32le(data, start + 4);
      bits = data[start + 14]! | (data[start + 15]! << 8);
    } else if (id === "data") {
      dataBytes = size;
    }
    offset = start + size + (size % 2);
  }
  if (!sampleRate || !channels || !bits || !dataBytes) return null;
  const duration = dataBytes / (sampleRate * channels * (bits / 8));
  if (!Number.isFinite(duration) || duration <= 0) return null;
  return { duration, sampleRate, channels, format: "wav", bitrateKbps: null };
}

function readMp3(data: Uint8Array): MediaInfo | null {
  let offset = id3v2Span(data) ?? 0;
  const limit = Math.min(data.length - 4, offset + 1024 * 256);
  while (offset < limit) {
    if (data[offset] === 0xff && (data[offset + 1]! & 0xe0) === 0xe0) break;
    offset += 1;
  }
  if (offset + 4 > data.length) return null;
  const version = (data[offset + 1]! >> 3) & 3;
  const layer = (data[offset + 1]! >> 1) & 3;
  const bitrateIndex = (data[offset + 2]! >> 4) & 0xf;
  const rateIndex = (data[offset + 2]! >> 2) & 3;
  if (
    layer !== 1 ||
    version === 1 ||
    rateIndex === 3 ||
    bitrateIndex === 0 ||
    bitrateIndex === 15
  ) {
    return null;
  }
  const rates = RATES[version];
  const sampleRate = rates?.[rateIndex];
  if (!sampleRate) return null;
  const mpeg1 = version === 3;
  const kbps = (mpeg1 ? MPEG1_L3 : MPEG2_L3)[bitrateIndex] ?? 0;
  if (!kbps) return null;
  const channels = ((data[offset + 3]! >> 6) & 3) === 3 ? 1 : 2;
  const samplesPerFrame = mpeg1 ? 1152 : 576;
  const side = mpeg1 ? (channels === 1 ? 17 : 32) : channels === 1 ? 9 : 17;
  const xingAt = offset + 4 + side;
  if (xingAt + 12 <= data.length) {
    const mark = latin(data, xingAt, 4);
    if (mark === "Xing" || mark === "Info") {
      const flags = u32(data, xingAt + 4);
      let cursor = xingAt + 8;
      let frames = 0;
      let payloadBytes = 0;
      if ((flags & 1) !== 0 && cursor + 4 <= data.length) {
        frames = u32(data, cursor);
        cursor += 4;
      }
      if ((flags & 2) !== 0 && cursor + 4 <= data.length) {
        payloadBytes = u32(data, cursor);
      }
      if (frames > 0) {
        const duration = (frames * samplesPerFrame) / sampleRate;
        const bitrateKbps =
          mark === "Xing"
            ? payloadBytes > 0
              ? Math.round((payloadBytes * 8) / duration / 1000)
              : null
            : kbps;
        return { duration, sampleRate, channels, format: "mp3", bitrateKbps };
      }
    }
  }
  let frames = 0;
  let cursor = offset;
  while (cursor + 4 <= data.length && frames < 2_000_000) {
    if (data[cursor] !== 0xff || (data[cursor + 1]! & 0xe0) !== 0xe0) {
      cursor += 1;
      continue;
    }
    const rate = (data[cursor + 2]! >> 4) & 0xf;
    const pad = (data[cursor + 2]! >> 1) & 1;
    const frameKbps = (mpeg1 ? MPEG1_L3 : MPEG2_L3)[rate] ?? 0;
    if (!frameKbps) {
      cursor += 1;
      continue;
    }
    const frameLength = Math.floor((samplesPerFrame / 8) * ((frameKbps * 1000) / sampleRate)) + pad;
    if (frameLength < 4 || cursor + frameLength > data.length + 1) break;
    frames += 1;
    cursor += frameLength;
  }
  if (frames === 0) return null;
  return {
    duration: (frames * samplesPerFrame) / sampleRate,
    sampleRate,
    channels,
    format: "mp3",
    bitrateKbps: kbps,
  };
}

function readFlac(data: Uint8Array): MediaInfo | null {
  if (latin(data, 0, 4) !== "fLaC" || data.length < 8 + 18) return null;
  if ((data[4]! & 0x7f) !== 0) return null;
  const sampleRate = readBits(data.subarray(8), 80, 20);
  const channels = readBits(data.subarray(8), 100, 3) + 1;
  const samples = readBits(data.subarray(8), 108, 36);
  if (!sampleRate || !samples) return null;
  return { duration: samples / sampleRate, sampleRate, channels, format: "flac", bitrateKbps: null };
}

function readMp4(data: Uint8Array): MediaInfo | null {
  let duration = 0;
  let timescale = 0;
  let sampleRate = 0;
  let channels = 0;
  const visit = (type: string, start: number, end: number) => {
    if (type === "mvhd" && start + 20 <= end) {
      const version = data[start] ?? 0;
      if (version === 0 && start + 20 <= end) {
        timescale = u32(data, start + 12);
        duration = u32(data, start + 16);
      } else if (version === 1 && start + 32 <= end) {
        timescale = u32(data, start + 20);
        const hi = u32(data, start + 24);
        const lo = u32(data, start + 28);
        duration = hi * 0x100000000 + lo;
      }
    } else if (type === "mp4a" && start + 28 <= end) {
      channels = (data[start + 16]! << 8) | data[start + 17]!;
      sampleRate = u32(data, start + 24) >>> 16;
    }
  };
  walk(data, 0, data.length, 0, visit);
  if (!duration || !timescale) return null;
  return {
    duration: duration / timescale,
    sampleRate: sampleRate || timescale,
    channels: channels || 2,
    format: "m4a",
    bitrateKbps: null,
  };
}

function walk(
  data: Uint8Array,
  start: number,
  end: number,
  depth: number,
  visit: (type: string, contentStart: number, contentEnd: number) => void,
) {
  if (depth > 8) return;
  let offset = start;
  while (offset + 8 <= end) {
    let boxSize = u32(data, offset);
    let header = 8;
    if (boxSize === 1 && offset + 16 <= end) {
      boxSize = u32(data, offset + 8) * 0x100000000 + u32(data, offset + 12);
      header = 16;
    } else if (boxSize === 0) boxSize = end - offset;
    if (!Number.isFinite(boxSize) || boxSize < header || offset + boxSize > end) break;
    const type = latin(data, offset + 4, 4);
    const contentStart = offset + header;
    const contentEnd = offset + boxSize;
    visit(type, contentStart, contentEnd);
    if (
      type === "moov" ||
      type === "trak" ||
      type === "mdia" ||
      type === "minf" ||
      type === "stbl" ||
      type === "stsd"
    ) {
      const child = type === "stsd" ? contentStart + 8 : contentStart;
      walk(data, child, contentEnd, depth + 1, visit);
    }
    offset += boxSize;
  }
}

/** Duration and rate from the file header. Null when the container needs a full decode. */
export function readMediaInfo(data: Uint8Array): MediaInfo | null {
  return readWav(data) ?? readFlac(data) ?? readMp4(data) ?? readMp3(data);
}
