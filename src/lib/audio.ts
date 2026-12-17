import { audioBlob, encodeMp3 } from "@/lib/mp3-encode";

export type Tags = {
  title?: string;
  album?: string;
  artist?: string;
  year?: string;
};

export type LoadedTrack = {
  fileName: string;
  bytes: number;
  duration: number;
  sampleRate: number;
  channels: number;
  tags: Tags;
  buffer: AudioBuffer;
};

export type QualityId = "best" | "most" | "smaller" | "smallest";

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
    id: "best",
    label: "Best quality",
    hint: "256 kbps stereo MP3. Closest to the original.",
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

function synchsafe(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

export function readId3(data: ArrayBuffer): Tags {
  const tags: Tags = {};
  if (data.byteLength < 10) return tags;
  const view = new DataView(data);
  if (view.getUint8(0) !== 0x49 || view.getUint8(1) !== 0x44 || view.getUint8(2) !== 0x33) {
    return tags;
  }
  const version = view.getUint8(3);
  let offset = 10;
  const tagSize = synchsafe(view, 6);
  const end = Math.min(data.byteLength, 10 + tagSize);
  if ((view.getUint8(5) & 0x40) !== 0 && version === 4 && offset + 4 <= end) {
    offset += synchsafe(view, offset);
  }
  const wanted = new Set(["TIT2", "TALB", "TPE1", "TDRC", "TYER", "TIT1"]);
  while (offset + 10 <= end) {
    const id = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
    if (id === "\0\0\0\0" || !/^[A-Z0-9]{4}$/.test(id)) break;
    const size = version === 4 ? synchsafe(view, offset + 4) : view.getUint32(offset + 4);
    const frameStart = offset + 10;
    if (size <= 0 || frameStart + size > data.byteLength) break;
    if (wanted.has(id)) {
      const text = decodeText(new Uint8Array(data, frameStart, size));
      if (text) {
        if (id === "TIT2") tags.title = text;
        if (id === "TALB") tags.album = text;
        if (id === "TPE1") tags.artist = text;
        if (id === "TDRC" || id === "TYER") tags.year = text.slice(0, 4);
      }
    }
    offset = frameStart + size;
  }
  return tags;
}

export async function loadTrack(file: File): Promise<LoadedTrack> {
  const raw = await file.arrayBuffer();
  const tags = readId3(raw);
  const ctx = new AudioContext();
  try {
    const buffer = await ctx.decodeAudioData(raw.slice(0));
    return {
      fileName: file.name,
      bytes: file.size,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      tags,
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

export function outputName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "") || "audio";
  return `${base}.imbalanced.mp3`;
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

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Browser and desktop builds download the file. The Android shell writes it
 * to Documents and opens the share sheet, because a blob download does not
 * reach the system download manager from this WebView.
 */
export async function saveBlob(blob: Blob, filename: string): Promise<"download" | "saved"> {
  const native = await saveOnDevice(blob, filename);
  if (native) return "saved";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return "download";
}

async function saveOnDevice(blob: Blob, filename: string): Promise<boolean> {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return false;
  const [{ Directory, Filesystem }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);
  const safe = filename.replace(/[\\/]/g, "_") || "imbalanced.mp3";
  await Filesystem.writeFile({
    path: safe,
    data: await blobToBase64(blob),
    directory: Directory.Documents,
  });
  try {
    const { uri } = await Filesystem.getUri({ path: safe, directory: Directory.Documents });
    await Share.share({ title: safe, url: uri, dialogTitle: "Save exported audio" });
  } catch {
    // Dismissing the sheet still leaves the file in Documents.
  }
  return true;
}
