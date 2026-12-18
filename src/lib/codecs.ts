import opusEncoder from "@audio/encode-opus";
import libFactory from "libflacjs";
import { Encoder } from "libflacjs/lib/encoder.js";
import { exportFlacFile } from "libflacjs/lib/utils/flac-utils.js";
import { encodeMp3 } from "./mp3-encode.ts";

export type EncodeMeta = {
  title?: string;
  artist?: string;
  album?: string;
};

const FLAC_LEVEL = 5;

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function toFloat(pcm: Int16Array): Float32Array {
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i += 1) out[i] = (pcm[i] ?? 0) / 32768;
  return out;
}

let flacReady: Promise<ReturnType<typeof libFactory>> | null = null;

function loadFlac(): Promise<ReturnType<typeof libFactory>> {
  if (!flacReady) {
    flacReady = Promise.resolve(libFactory()).then(async (flac) => {
      const ready = (flac as { onready?: (cb: () => void) => void }).onready;
      if (typeof ready === "function") {
        await new Promise<void>((resolve) => ready.call(flac, resolve));
      }
      return flac;
    });
  }
  return flacReady;
}

async function encodeOpus(
  left: Int16Array,
  right: Int16Array,
  sampleRate: number,
  kbps: number,
  meta?: EncodeMeta,
): Promise<Uint8Array> {
  const channels = left === right ? 1 : 2;
  const encoder = await opusEncoder({
    sampleRate,
    channels,
    bitrate: kbps,
    application: "audio",
    meta: meta
      ? {
          title: meta.title ?? "",
          artist: meta.artist ?? "",
          album: meta.album ?? "",
        }
      : undefined,
  });
  const pages = encoder.encode(channels === 2 ? [toFloat(left), toFloat(right)] : [toFloat(left)]);
  const tail = encoder.flush();
  encoder.free();
  return concat([pages, tail].filter((part) => part.length > 0));
}

async function encodeFlac(
  left: Int16Array,
  right: Int16Array,
  sampleRate: number,
): Promise<Uint8Array> {
  const flac = await loadFlac();
  const channels = left === right ? 1 : 2;
  const encoder = new Encoder(flac, {
    sampleRate,
    channels,
    bitsPerSample: 16,
    compression: FLAC_LEVEL,
    verify: false,
    isOgg: false,
  });
  if (channels === 2) {
    const interleaved = new Int32Array(new ArrayBuffer(left.length * 2 * 4));
    for (let i = 0; i < left.length; i += 1) {
      interleaved[i * 2] = left[i] ?? 0;
      interleaved[i * 2 + 1] = right[i] ?? 0;
    }
    encoder.encode(interleaved, left.length);
  } else {
    const samples = new Int32Array(new ArrayBuffer(left.length * 4));
    for (let i = 0; i < left.length; i += 1) samples[i] = left[i] ?? 0;
    encoder.encode(samples, left.length);
  }
  encoder.encode();
  const metadata = encoder.metadata;
  if (!metadata) throw new Error("FLAC encoder did not finish the header");
  const file = exportFlacFile(encoder.rawData, metadata, false);
  encoder.destroy();
  return new Uint8Array(await file.arrayBuffer());
}

/** Encode one song with the selected algorithm. LAME stays the MP3 path. */
export async function encodeFormat(
  algorithm: string,
  left: Int16Array,
  right: Int16Array,
  sampleRate: number,
  kbps: number,
  meta?: EncodeMeta,
): Promise<Uint8Array> {
  if (algorithm === "opus") return encodeOpus(left, right, sampleRate, kbps, meta);
  if (algorithm === "flac") return encodeFlac(left, right, sampleRate);
  return encodeMp3(left, right, left === right ? 1 : 2, sampleRate, kbps);
}

export type CompareRow = {
  id: string;
  label: string;
  ms: number;
  bytes: number;
};

/** Encode the same PCM with LAME, Opus, and FLAC so their cost can be compared. */
export async function compareFormats(
  left: Int16Array,
  right: Int16Array,
  sampleRate: number,
  kbps: number,
): Promise<CompareRow[]> {
  const rows: CompareRow[] = [];
  for (const item of [
    { id: "lame", label: `LAME ${kbps} kb/s` },
    { id: "opus", label: `Opus ${kbps} kb/s` },
    { id: "flac", label: "FLAC level 5" },
  ]) {
    const started = performance.now();
    const bytes = await encodeFormat(item.id, left, right, sampleRate, kbps);
    rows.push({
      id: item.id,
      label: item.label,
      ms: Math.round(performance.now() - started),
      bytes: bytes.length,
    });
  }
  return rows;
}
