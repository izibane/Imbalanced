import opusEncoder from "@audio/encode-opus";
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

type FlacMeta = {
  min_framesize: number;
  max_framesize: number;
  total_samples: number;
  md5sum: string;
};

type FlacModule = {
  onready?: ((callback: () => void) => void) | (() => void);
  isReady?: () => boolean;
  create_libflac_encoder: (
    sampleRate: number,
    channels: number,
    bitsPerSample: number,
    compression: number,
    totalSamples: number,
    verify: boolean,
  ) => number;
  init_encoder_stream: (
    id: number,
    write: (encoded: Uint8Array) => void,
    metadata: (meta: FlacMeta) => void,
  ) => number;
  FLAC__stream_encoder_process_interleaved: (id: number, pcm: Int32Array, samples: number) => boolean;
  FLAC__stream_encoder_finish: (id: number) => boolean;
  FLAC__stream_encoder_delete: (id: number) => void;
};

let flacReady: Promise<FlacModule> | null = null;

/**
 * libflacjs's package entry is Node-only: it calls path.resolve(__dirname)
 * as soon as the module loads. A WebView has no __dirname, so that import
 * throws before React can draw. The dist wasm build is the browser build.
 * Vite emits the wasm next to the bundles. The page and the encoder worker
 * both resolve that URL from the asset module, so a worker does not look in
 * the wrong folder, fail once, and leave the rest of the batch on the UI thread.
 */
async function flacAssetHref(file: "libflac.min.wasm.js" | "libflac.min.wasm.wasm"): Promise<string> {
  const assets = await import("./flac-assets.ts");
  const href = file.endsWith(".js") ? assets.flacScriptUrl : assets.flacWasmUrl;
  return new URL(href, import.meta.url).href;
}

async function importFlac(): Promise<FlacModule> {
  // Node tests have no import.meta.env. Vite replaces it, so the Node-only
  // libflacjs entry is dropped from the app bundle.
  if (!import.meta.env) {
    const factory = (await import("libflacjs")).default as () => FlacModule;
    return factory();
  }
  const scope = globalThis as typeof globalThis & {
    FLAC_SCRIPT_LOCATION?: Record<string, string>;
    Flac?: FlacModule;
  };
  const wasm = await flacAssetHref("libflac.min.wasm.wasm");
  scope.FLAC_SCRIPT_LOCATION = { "libflac.min.wasm.wasm": wasm };
  // Load the published script directly. Bundling it makes the FLAC chunk import
  // the app entry, and that entry throws inside the encoder worker.
  const script = await flacAssetHref("libflac.min.wasm.js");
  await import(/* @vite-ignore */ script);
  const flac = scope.Flac;
  if (!flac) throw new Error("FLAC encoder did not load");
  return flac;
}

function loadFlac(): Promise<FlacModule> {
  if (!flacReady) {
    flacReady = importFlac().then(async (flac) => {
      if (flac.isReady?.() !== true) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("FLAC encoder did not start")), 15000);
          const done = () => {
            clearTimeout(timer);
            resolve();
          };
          // The browser build exposes onready as a setter, not a function to call.
          if (typeof flac.onready === "function") flac.onready(done);
          else flac.onready = done;
        });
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

/** STREAMINFO is written before the frame sizes and checksum are known. */
function patchStreamInfo(chunks: Uint8Array[], meta: FlacMeta): void {
  const first = chunks[0];
  if (!first || first.length < 4) return;
  if (String.fromCharCode(first[0]!, first[1]!, first[2]!, first[3]!) !== "fLaC") return;
  const headerOnly = first.length === 4;
  const block = headerOnly ? chunks[1] : first;
  const offset = headerOnly ? 0 : 4;
  if (!block || block.length < offset + 38) return;
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  view.setUint8(8 + offset, meta.min_framesize >> 16);
  view.setUint8(9 + offset, meta.min_framesize >> 8);
  view.setUint8(10 + offset, meta.min_framesize);
  view.setUint8(11 + offset, meta.max_framesize >> 16);
  view.setUint8(12 + offset, meta.max_framesize >> 8);
  view.setUint8(13 + offset, meta.max_framesize);
  view.setUint8(18 + offset, meta.total_samples >> 24);
  view.setUint8(19 + offset, meta.total_samples >> 16);
  view.setUint8(20 + offset, meta.total_samples >> 8);
  view.setUint8(21 + offset, meta.total_samples);
  for (let i = 0; i < 16; i += 1) {
    view.setUint8(22 + offset + i, Number.parseInt(meta.md5sum.slice(i * 2, i * 2 + 2), 16));
  }
}

async function encodeFlac(
  left: Int16Array,
  right: Int16Array,
  sampleRate: number,
): Promise<Uint8Array> {
  const flac = await loadFlac();
  const channels = left === right ? 1 : 2;
  const id = flac.create_libflac_encoder(sampleRate, channels, 16, FLAC_LEVEL, left.length, false);
  if (!id) throw new Error("FLAC encoder did not start");
  const chunks: Uint8Array[] = [];
  let metadata: FlacMeta | null = null;
  try {
    const status = flac.init_encoder_stream(
      id,
      (encoded) => {
        chunks.push(encoded.slice());
      },
      (meta) => {
        metadata = meta;
      },
    );
    if (status !== 0) throw new Error("FLAC encoder did not start");
    const pcm = new Int32Array(new ArrayBuffer(left.length * channels * 4));
    if (channels === 2) {
      for (let i = 0; i < left.length; i += 1) {
        pcm[i * 2] = left[i] ?? 0;
        pcm[i * 2 + 1] = right[i] ?? 0;
      }
    } else {
      for (let i = 0; i < left.length; i += 1) pcm[i] = left[i] ?? 0;
    }
    if (!flac.FLAC__stream_encoder_process_interleaved(id, pcm, left.length)) {
      throw new Error("FLAC encode failed");
    }
    if (!flac.FLAC__stream_encoder_finish(id)) throw new Error("FLAC encoder did not finish");
    if (!metadata) throw new Error("FLAC encoder did not finish the header");
    patchStreamInfo(chunks, metadata);
    return concat(chunks);
  } finally {
    flac.FLAC__stream_encoder_delete(id);
  }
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
