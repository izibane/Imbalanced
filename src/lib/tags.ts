export type Tags = {
  title?: string;
  album?: string;
  artist?: string;
  albumArtist?: string;
  year?: string;
  track?: string;
  genre?: string;
};

const TEXT_FRAMES: Record<string, keyof Tags> = {
  TIT2: "title",
  TALB: "album",
  TPE1: "artist",
  TPE2: "albumArtist",
  TDRC: "year",
  TYER: "year",
  TRCK: "track",
  TCON: "genre",
};

const V2_FRAMES: Record<string, keyof Tags> = {
  TT2: "title",
  TAL: "album",
  TP1: "artist",
  TP2: "albumArtist",
  TYE: "year",
  TRK: "track",
  TCO: "genre",
};

function latin(data: Uint8Array, offset: number, length: number): string {
  let text = "";
  const end = Math.min(data.length, offset + length);
  for (let i = offset; i < end; i += 1) text += String.fromCharCode(data[i] ?? 0);
  return text;
}

function synchsafe(data: Uint8Array, offset: number): number {
  return (
    ((data[offset]! & 0x7f) << 21) |
    ((data[offset + 1]! & 0x7f) << 14) |
    ((data[offset + 2]! & 0x7f) << 7) |
    (data[offset + 3]! & 0x7f)
  );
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

function decodeText(bytes: Uint8Array): string {
  const utf8 = bytes[0] === 0x03;
  const utf16 = bytes[0] === 0x01 || bytes[0] === 0x02;
  const payload = bytes.subarray(1);
  try {
    if (utf16) {
      const le = bytes[0] === 0x01;
      return new TextDecoder(le ? "utf-16le" : "utf-16be")
        .decode(payload)
        .replace(/\0/g, "")
        .trim();
    }
    if (utf8) return new TextDecoder("utf-8").decode(payload).replace(/\0/g, "").trim();
  } catch {
    /* fall through */
  }
  return new TextDecoder("latin1").decode(payload).replace(/\0/g, "").trim();
}

function assign(tags: Tags, key: keyof Tags | undefined, value: string) {
  const text = value.replace(/\0/g, "").trim();
  if (!key || !text || tags[key]) return;
  tags[key] = key === "year" ? text.slice(0, 4) : text;
}

/** Bytes of a leading ID3v2 tag, including a v2.4 footer when the flag is set. */
export function id3v2Span(data: Uint8Array): number | null {
  if (data.length < 10 || latin(data, 0, 3) !== "ID3") return null;
  const version = data[3] ?? 0;
  if (version < 2 || version > 4) return null;
  const size = synchsafe(data, 6);
  let total = 10 + size;
  if (version === 4 && (data[5]! & 0x10) !== 0) total += 10;
  if (total <= 10 || total > data.length) return null;
  return total;
}

export function readId3(data: ArrayBuffer | Uint8Array): Tags {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const tags: Tags = {};
  const span = id3v2Span(bytes);
  if (!span) return tags;
  const version = bytes[3] ?? 3;
  let offset = 10;
  const end = Math.min(bytes.length, 10 + synchsafe(bytes, 6));
  if ((bytes[5]! & 0x40) !== 0 && version === 4 && offset + 4 <= end)
    offset += synchsafe(bytes, offset);
  if (version === 2) {
    while (offset + 6 <= end) {
      const id = latin(bytes, offset, 3);
      if (id === "\0\0\0") break;
      const size = (bytes[offset + 3]! << 16) | (bytes[offset + 4]! << 8) | bytes[offset + 5]!;
      const start = offset + 6;
      if (size <= 0 || start + size > bytes.length) break;
      assign(tags, V2_FRAMES[id], decodeText(bytes.subarray(start, start + size)));
      offset = start + size;
    }
    return tags;
  }
  while (offset + 10 <= end) {
    const id = latin(bytes, offset, 4);
    if (id === "\0\0\0\0" || !/^[A-Z0-9]{4}$/.test(id)) break;
    const size = version === 4 ? synchsafe(bytes, offset + 4) : u32(bytes, offset + 4);
    const start = offset + 10;
    if (size <= 0 || start + size > bytes.length) break;
    assign(tags, TEXT_FRAMES[id], decodeText(bytes.subarray(start, start + size)));
    offset = start + size;
  }
  return tags;
}

function readId3v1(data: Uint8Array): Tags {
  const tags: Tags = {};
  if (data.length < 128 || latin(data, data.length - 128, 3) !== "TAG") return tags;
  const base = data.length - 128;
  const field = (offset: number, length: number) =>
    new TextDecoder("latin1")
      .decode(data.subarray(base + offset, base + offset + length))
      .replace(/\0/g, "")
      .trim();
  assign(tags, "title", field(3, 30));
  assign(tags, "artist", field(33, 30));
  assign(tags, "album", field(63, 30));
  assign(tags, "year", field(93, 4));
  return tags;
}

function readWavInfo(data: Uint8Array): Tags {
  const tags: Tags = {};
  if (latin(data, 0, 4) !== "RIFF" || latin(data, 8, 4) !== "WAVE") return tags;
  let offset = 12;
  while (offset + 8 <= data.length) {
    const id = latin(data, offset, 4);
    const size = u32le(data, offset + 4);
    const start = offset + 8;
    if (size < 0 || start + size > data.length) break;
    if (id === "LIST" && size >= 4 && latin(data, start, 4) === "INFO") {
      let cursor = start + 4;
      const listEnd = start + size;
      while (cursor + 8 <= listEnd) {
        const key = latin(data, cursor, 4);
        const fieldSize = u32le(data, cursor + 4);
        const fieldStart = cursor + 8;
        if (fieldStart + fieldSize > data.length) break;
        const value = new TextDecoder("latin1")
          .decode(data.subarray(fieldStart, fieldStart + fieldSize))
          .replace(/\0/g, "")
          .trim();
        if (key === "INAM") assign(tags, "title", value);
        if (key === "IART") assign(tags, "artist", value);
        if (key === "IPRD") assign(tags, "album", value);
        if (key === "ICRD") assign(tags, "year", value);
        if (key === "IGNR") assign(tags, "genre", value);
        if (key === "ITRK") assign(tags, "track", value);
        cursor = fieldStart + fieldSize + (fieldSize % 2);
      }
    }
    offset = start + size + (size % 2);
  }
  return tags;
}

function vorbisComments(block: Uint8Array): Tags {
  const tags: Tags = {};
  if (block.length < 8) return tags;
  const vendor = u32le(block, 0);
  let offset = 4 + vendor;
  if (offset + 4 > block.length) return tags;
  const count = u32le(block, offset);
  offset += 4;
  if (count > 64) return tags;
  const map: Record<string, keyof Tags> = {
    TITLE: "title",
    ALBUM: "album",
    ARTIST: "artist",
    ALBUMARTIST: "albumArtist",
    DATE: "year",
    YEAR: "year",
    TRACKNUMBER: "track",
    GENRE: "genre",
  };
  for (let i = 0; i < count && offset + 4 <= block.length; i += 1) {
    const length = u32le(block, offset);
    offset += 4;
    if (offset + length > block.length) break;
    const text = new TextDecoder("utf-8").decode(block.subarray(offset, offset + length));
    offset += length;
    const eq = text.indexOf("=");
    if (eq <= 0) continue;
    assign(tags, map[text.slice(0, eq).toUpperCase()], text.slice(eq + 1));
  }
  return tags;
}

function readFlacComments(data: Uint8Array): Tags {
  if (latin(data, 0, 4) !== "fLaC") return {};
  let offset = 4;
  while (offset + 4 <= data.length) {
    const last = (data[offset]! & 0x80) !== 0;
    const type = data[offset]! & 0x7f;
    const size = (data[offset + 1]! << 16) | (data[offset + 2]! << 8) | data[offset + 3]!;
    const start = offset + 4;
    if (start + size > data.length) break;
    if (type === 4) return vorbisComments(data.subarray(start, start + size));
    offset = start + size;
    if (last) break;
  }
  return {};
}

function readOggComments(data: Uint8Array): Tags {
  if (latin(data, 0, 4) !== "OggS") return {};
  const limit = Math.min(data.length, 512 * 1024);
  for (let i = 0; i + 7 < limit; i += 1) {
    if (data[i] === 0x03 && latin(data, i + 1, 6) === "vorbis") {
      return vorbisComments(data.subarray(i + 7, limit));
    }
  }
  return {};
}

function readMp4Tags(data: Uint8Array): Tags {
  const tags: Tags = {};
  const map: Record<string, keyof Tags> = {
    "\u00a9nam": "title",
    "\u00a9alb": "album",
    "\u00a9ART": "artist",
    aART: "albumArtist",
    "\u00a9day": "year",
    "\u00a9gen": "genre",
    trkn: "track",
  };
  const visit = (type: string, start: number, end: number) => {
    const key = map[type];
    if (!key || start + 16 > end || latin(data, start + 4, 4) !== "data") return;
    const dataSize = u32(data, start);
    const valueStart = start + 16;
    const valueEnd = Math.min(end, start + dataSize);
    if (valueEnd <= valueStart) return;
    if (type === "trkn" && valueEnd - valueStart >= 4) {
      assign(tags, "track", String((data[valueStart + 2]! << 8) | data[valueStart + 3]!));
      return;
    }
    assign(tags, key, new TextDecoder("utf-8").decode(data.subarray(valueStart, valueEnd)));
  };
  walkBoxes(data, 0, data.length, 0, visit);
  return tags;
}

function walkBoxes(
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
      const hi = u32(data, offset + 8);
      const lo = u32(data, offset + 12);
      boxSize = hi * 0x100000000 + lo;
      header = 16;
    } else if (boxSize === 0) {
      boxSize = end - offset;
    }
    if (!Number.isFinite(boxSize) || boxSize < header || offset + boxSize > end) break;
    const type = latin(data, offset + 4, 4);
    const contentStart = offset + header;
    const contentEnd = offset + boxSize;
    visit(type, contentStart, contentEnd);
    if (type === "moov" || type === "udta" || type === "ilst") {
      walkBoxes(data, contentStart, contentEnd, depth + 1, visit);
    } else if (type === "meta" && contentStart + 4 < contentEnd) {
      walkBoxes(data, contentStart + 4, contentEnd, depth + 1, visit);
    }
    offset += boxSize;
  }
}

export function readTags(data: Uint8Array): Tags {
  return {
    ...readWavInfo(data),
    ...readFlacComments(data),
    ...readOggComments(data),
    ...readMp4Tags(data),
    ...readId3v1(data),
    ...readId3(data),
  };
}

function hasMeta(tags: Tags): boolean {
  return Boolean(
    tags.title ||
    tags.album ||
    tags.artist ||
    tags.albumArtist ||
    tags.year ||
    tags.track ||
    tags.genre,
  );
}

function utf16Frame(id: string, text: string): Uint8Array {
  const body = 1 + 2 + text.length * 2 + 2;
  const frame = new Uint8Array(10 + body);
  for (let i = 0; i < 4; i += 1) frame[i] = id.charCodeAt(i);
  const view = new DataView(frame.buffer);
  view.setUint32(4, body);
  frame[10] = 0x01;
  frame[11] = 0xff;
  frame[12] = 0xfe;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    frame[13 + i * 2] = code & 0xff;
    frame[14 + i * 2] = code >> 8;
  }
  return frame;
}

/** ID3v2.3 tag Windows players can read. Used when the source had no ID3v2 block to copy. */
export function buildId3v23(tags: Tags): Uint8Array | null {
  const frames: Uint8Array[] = [];
  if (tags.title) frames.push(utf16Frame("TIT2", tags.title));
  if (tags.artist) frames.push(utf16Frame("TPE1", tags.artist));
  if (tags.albumArtist) frames.push(utf16Frame("TPE2", tags.albumArtist));
  if (tags.album) frames.push(utf16Frame("TALB", tags.album));
  if (tags.year) frames.push(utf16Frame("TYER", tags.year.slice(0, 4)));
  if (tags.track) frames.push(utf16Frame("TRCK", tags.track));
  if (tags.genre) frames.push(utf16Frame("TCON", tags.genre));
  if (frames.length === 0) return null;
  const body = frames.reduce((sum, frame) => sum + frame.length, 0);
  const out = new Uint8Array(10 + body);
  out.set([0x49, 0x44, 0x33, 3, 0, 0], 0);
  const view = new DataView(out.buffer);
  view.setUint8(6, (body >> 21) & 0x7f);
  view.setUint8(7, (body >> 14) & 0x7f);
  view.setUint8(8, (body >> 7) & 0x7f);
  view.setUint8(9, body & 0x7f);
  let offset = 10;
  for (const frame of frames) {
    out.set(frame, offset);
    offset += frame.length;
  }
  return out;
}

/** Original ID3v2 bytes when present, otherwise a tag built from WAV, FLAC, Ogg, M4A, or ID3v1. */
export function preservedTag(data: Uint8Array): Uint8Array | null {
  const span = id3v2Span(data);
  if (span) return data.slice(0, span);
  const tags = readTags(data);
  if (!hasMeta(tags)) return null;
  return buildId3v23(tags);
}

export function applyTags(mp3: Uint8Array, tag: Uint8Array | null): Uint8Array {
  if (!tag || tag.length === 0) return mp3;
  const out = new Uint8Array(tag.length + mp3.length);
  out.set(tag, 0);
  out.set(mp3, tag.length);
  return out;
}
