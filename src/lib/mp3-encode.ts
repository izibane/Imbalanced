import { Mp3Encoder } from "@breezystack/lamejs";

/**
 * MP3 bytes for one PCM buffer.
 *
 * This is the same LAME frame size, channel layout, and sample conversion the
 * app used when encoding on the main thread. Callers that need identical
 * output must keep using this function rather than a second encoder.
 */
export function encodeMp3(
  left: Int16Array,
  right: Int16Array,
  channels: 1 | 2,
  sampleRate: number,
  kbps: number,
): Uint8Array {
  const encoder = new Mp3Encoder(channels, sampleRate, kbps);
  const block = 1152;
  const parts: Uint8Array[] = [];
  for (let i = 0; i < left.length; i += block) {
    const chunk =
      channels === 2
        ? encoder.encodeBuffer(left.subarray(i, i + block), right.subarray(i, i + block))
        : encoder.encodeBuffer(left.subarray(i, i + block));
    if (chunk.length > 0) parts.push(Uint8Array.from(chunk));
  }
  const tail = encoder.flush();
  if (tail.length > 0) parts.push(Uint8Array.from(tail));
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** The encoder named in Settings. LAME is the only algorithm for now. */
export function encodeWith(
  algorithm: string,
  left: Int16Array,
  right: Int16Array,
  channels: 1 | 2,
  sampleRate: number,
  kbps: number,
): Uint8Array {
  switch (algorithm) {
    case "lame":
    default:
      return encodeMp3(left, right, channels, sampleRate, kbps);
  }
}

/** A Blob whose backing buffer is a plain ArrayBuffer (DOM BlobPart). */
export function audioBlob(bytes: Uint8Array, type: string): Blob {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return new Blob([copy], { type });
}
