import { base64Chunks } from "@/lib/base64-chunks";
import { ANDROID_SAVE_LOCATION, deviceSavePath } from "@/lib/device-save";
import { PIECE_DEFAULT_KIB, pieceBytes } from "@/lib/settings";
import { readMediaInfo } from "@/lib/media-info";
import { audioBlob, encodeMp3 } from "@/lib/mp3-encode";
import { preservedTag, readTags, type Tags } from "@/lib/tags";

export type { Tags };

export type LoadedTrack = {
  fileName: string;
  bytes: number;
  duration: number;
  sampleRate: number;
  channels: number;
  tags: Tags;
  /** ID3 bytes to put on the exported MP3. Null when the source had no tags. */
  tagBytes: Uint8Array | null;
  buffer: AudioBuffer;
};

export type QualityId = "highest" | "best" | "most" | "smaller" | "smallest";

export type Quality = {
  id: QualityId;
  label: string;
  hint: string;
  kbps: number;
  sampleRate: number;
  channels: 1 | 2;
};

export const QUALITIES: Quality[] = [
  {
    id: "highest",
    label: "Highest quality",
    hint: "320 kbps stereo MP3. The top LAME preset.",
    kbps: 320,
    sampleRate: 44100,
    channels: 2,
  },
  {
    id: "best",
    label: "Best quality",
    hint: "256 kbps stereo MP3.",
    kbps: 256,
    sampleRate: 44100,
    channels: 2,
  },
  {
    id: "most",
    label: "Most quality",
    hint: "192 kbps stereo. The everyday default. Hard to tell from the source.",
    kbps: 192,
    sampleRate: 44100,
    channels: 2,
  },
  {
    id: "smaller",
    label: "Smaller size",
    hint: "128 kbps stereo. Clear on speakers and headphones.",
    kbps: 128,
    sampleRate: 44100,
    channels: 2,
  },
  {
    id: "smallest",
    label: "Smallest size",
    hint: "96 kbps stereo. Leaner, still music, not a voice memo.",
    kbps: 96,
    sampleRate: 44100,
    channels: 2,
  },
];

export function qualityById(id: QualityId): Quality {
  return QUALITIES.find((item) => item.id === id) ?? QUALITIES.find((item) => item.id === "most")!;
}

const AUDIO_EXT = new Set([
  "wav",
  "mp3",
  "flac",
  "ogg",
  "oga",
  "opus",
  "m4a",
  "aac",
  "aiff",
  "aif",
  "webm",
  "caf",
]);

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function isCompatibleFile(file: File): boolean {
  if (file.type.startsWith("audio/")) return true;
  return AUDIO_EXT.has(extensionOf(file.name));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 10 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Bytes of the MP3 this preset actually writes. */
export function estimateBytes(duration: number, quality: Quality): number {
  if (!duration) return 0;
  return Math.round((duration * quality.kbps * 1000) / 8);
}

export type TrackInfo = {
  fileName: string;
  bytes: number;
  duration: number;
  sampleRate: number;
  channels: number;
  format: string | null;
  bitrateKbps: number | null;
  tags: Tags;
  tagBytes: Uint8Array | null;
};

function copyBytes(raw: Uint8Array): ArrayBuffer {
  return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
}

/** Length and tags for the list. Uses the file header so a folder is not decoded one song at a time. */
export async function loadTrackInfo(file: File): Promise<TrackInfo> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const tags = readTags(raw);
  const tagBytes = preservedTag(raw);
  const info = readMediaInfo(raw);
  if (info && info.duration > 0 && info.sampleRate > 0 && info.channels > 0) {
    return { fileName: file.name, bytes: file.size, ...info, tags, tagBytes };
  }
  const ctx = new AudioContext();
  try {
    const buffer = await ctx.decodeAudioData(copyBytes(raw));
    return {
      fileName: file.name,
      bytes: file.size,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      format: null,
      bitrateKbps: null,
      tags,
      tagBytes,
    };
  } finally {
    await ctx.close();
  }
}

export async function loadTrack(file: File): Promise<LoadedTrack> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const tags = readTags(raw);
  const tagBytes = preservedTag(raw);
  const ctx = new AudioContext();
  try {
    const buffer = await ctx.decodeAudioData(copyBytes(raw));
    return {
      fileName: file.name,
      bytes: file.size,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      tags,
      tagBytes,
      buffer,
    };
  } finally {
    await ctx.close();
  }
}

function mixdown(buffer: AudioBuffer, channels: 1 | 2, sampleRate: number): Promise<AudioBuffer> {
  const length = Math.max(1, Math.ceil(buffer.duration * sampleRate));
  const offline = new OfflineAudioContext(channels, length, sampleRate);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start(0);
  return offline.startRendering();
}

function toInt16(channel: Float32Array): Int16Array {
  const out = new Int16Array(channel.length);
  for (let i = 0; i < channel.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, channel[i] ?? 0));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return out;
}

export async function renderPcm(
  track: LoadedTrack,
  quality: Quality,
): Promise<{ left: Int16Array; right: Int16Array }> {
  const mixed = await mixdown(track.buffer, quality.channels, quality.sampleRate);
  const left = toInt16(mixed.getChannelData(0));
  const right = quality.channels === 2 ? toInt16(mixed.getChannelData(1)) : left;
  return { left, right };
}

export async function renderExport(track: LoadedTrack, quality: Quality): Promise<Blob> {
  const { left, right } = await renderPcm(track, quality);
  const mp3 = encodeMp3(left, right, quality.channels, quality.sampleRate, quality.kbps);
  return audioBlob(mp3, "audio/mpeg");
}

export function exportExtension(encoder: string): string {
  if (encoder === "opus") return "opus";
  if (encoder === "flac") return "flac";
  return "mp3";
}

export function outputName(fileName: string, encoder = "lame"): string {
  const base = fileName.replace(/\.[^.]+$/, "") || "audio";
  return `${base}.imbalanced.${exportExtension(encoder)}`;
}

function writeString(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

/** A chunky uncompressed clip so the sample path can actually shrink. */
export function makeSampleFile(seconds = 24, name = "late-shift.wav", fundamental = 220): File {
  const rate = 48000;
  const frames = rate * seconds;
  const channels = 2;
  const dataSize = frames * channels * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    const t = i / rate;
    const env = Math.min(1, t * 4) * Math.min(1, (seconds - t) * 3);
    const left =
      Math.sin(2 * Math.PI * fundamental * t) * 0.35 +
      Math.sin(2 * Math.PI * (fundamental * 1.5) * t) * 0.18;
    const right =
      Math.sin(2 * Math.PI * (fundamental * 1.26) * t) * 0.32 +
      Math.sin(2 * Math.PI * (fundamental * 2) * t) * 0.12;
    view.setInt16(offset, Math.max(-1, Math.min(1, left * env)) * 0x7fff, true);
    view.setInt16(offset + 2, Math.max(-1, Math.min(1, right * env)) * 0x7fff, true);
    offset += 4;
  }
  return new File([buffer], name, { type: "audio/wav" });
}

/** Three short tones so a batch can be tried without the listener's own files. */
export function makeSampleSet(): File[] {
  return [
    makeSampleFile(3, "north-room.wav", 220),
    makeSampleFile(3, "late-shift.wav", 277),
    makeSampleFile(3, "platform-two.wav", 330),
  ];
}

export type SaveResult = {
  how: "download" | "saved";
  /** Where Android wrote the file. Empty for a browser download. */
  location: string;
};

/**
 * Browser and desktop builds download the file. The Android shell writes it
 * under Documents/Imbalanced in small pieces and does not open the share sheet.
 * One base64 string of the whole zip is what exhausted the WebView heap
 * (about 143 MB, fastSubString). `pieceKiB` is clamped to 64–2048 before use.
 */
export async function saveBlob(
  blob: Blob,
  filename: string,
  pieceKiB = PIECE_DEFAULT_KIB,
): Promise<SaveResult> {
  const native = await saveOnDevice(blob, filename, pieceKiB);
  if (native) return { how: "saved", location: ANDROID_SAVE_LOCATION };
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { how: "download", location: "" };
}

async function saveOnDevice(blob: Blob, filename: string, pieceKiB: number): Promise<boolean> {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return false;
  const { Directory, Filesystem } = await import("@capacitor/filesystem");
  const path = deviceSavePath(filename);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunks = base64Chunks(bytes, pieceBytes(pieceKiB));
  await Filesystem.writeFile({
    path,
    data: chunks[0] ?? "",
    directory: Directory.Documents,
    recursive: true,
  });
  for (let i = 1; i < chunks.length; i += 1) {
    await Filesystem.appendFile({
      path,
      data: chunks[i] ?? "",
      directory: Directory.Documents,
    });
  }
  return true;
}
