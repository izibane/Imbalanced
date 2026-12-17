/** Base64 of each slice, encoded separately so a large zip is never one string. */
export function base64Chunks(bytes: Uint8Array, chunkBytes: number): string[] {
  const size = Math.max(1, Math.floor(chunkBytes) || 1);
  if (bytes.length === 0) return [""];
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += size) {
    const slice = bytes.subarray(offset, offset + size);
    let binary = "";
    const step = 0x2000;
    for (let i = 0; i < slice.length; i += step) {
      binary += String.fromCharCode(...slice.subarray(i, i + step));
    }
    chunks.push(btoa(binary));
  }
  return chunks;
}
