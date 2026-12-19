import { base64Chunks } from "@/lib/base64-chunks";
import { ANDROID_SAVE_LOCATION, deviceSavePath } from "@/lib/device-save";
import { pieceBytes } from "@/lib/settings";

export type ChunkWriter = {
  write(bytes: Uint8Array): Promise<void>;
  /** Push any remaining bytes to disk. */
  flush(): Promise<void>;
};

type DesktopBridge = {
  write(name: string, bytes: Uint8Array, append: boolean): Promise<string>;
};

function desktopBridge(): DesktopBridge | null {
  const bridge = (globalThis as { imbalanced?: DesktopBridge }).imbalanced;
  if (typeof bridge?.write === "function") return bridge;
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    return {
      async write(name, bytes, append) {
        const { invoke } = await import("@tauri-apps/api/core");
        const payload =
          bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
            ? bytes
            : bytes.slice();
        return invoke<string>("write_export", payload, {
          headers: {
            "x-imbalanced-name": encodeURIComponent(name),
            "x-imbalanced-append": append ? "1" : "0",
          },
        });
      },
    };
  }
  return null;
}

function androidNative(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } })
    .Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === "android");
}

/** True when the export can be written as it goes, instead of held until the end. */
export function canStreamExport(): boolean {
  return androidNative() || desktopBridge() !== null;
}

export function createBufferedWriter(
  piece: number,
  emit: (chunk: Uint8Array) => Promise<void>,
): ChunkWriter {
  const size = Math.max(1, piece);
  const pending: Uint8Array[] = [];
  let pendingLen = 0;

  async function flush(all: boolean): Promise<void> {
    while (pendingLen > 0 && (all || pendingLen >= size)) {
      const take = all ? pendingLen : size;
      const out = new Uint8Array(take);
      let filled = 0;
      while (filled < take && pending.length > 0) {
        const head = pending[0] ?? new Uint8Array();
        const n = Math.min(head.length, take - filled);
        out.set(head.subarray(0, n), filled);
        filled += n;
        if (n === head.length) pending.shift();
        else pending[0] = head.slice(n);
      }
      pendingLen -= take;
      await emit(out);
    }
  }

  return {
    async write(bytes) {
      if (bytes.length === 0) return;
      pending.push(bytes);
      pendingLen += bytes.length;
      await flush(false);
    },
    flush: () => flush(true),
  };
}

/** Documents/Imbalanced on Android and on the desktop app. Null in a browser tab. */
export async function openDeviceWriter(filename: string, pieceKiB: number): Promise<ChunkWriter | null> {
  const relative = deviceSavePath(filename);
  const piece = pieceBytes(pieceKiB);
  const desktop = desktopBridge();
  if (desktop) {
    const leaf = relative.slice(relative.lastIndexOf("/") + 1);
    let started = false;
    return createBufferedWriter(piece, async (chunk) => {
      await desktop.write(leaf, chunk, started);
      started = true;
    });
  }
  if (!androidNative()) return null;
  const { Directory, Filesystem } = await import("@capacitor/filesystem");
  let started = false;
  return createBufferedWriter(piece, async (chunk) => {
    const data = base64Chunks(chunk, chunk.length)[0] ?? "";
    if (!started) {
      await Filesystem.writeFile({
        path: relative,
        data,
        directory: Directory.Documents,
        recursive: true,
      });
      started = true;
    } else {
      await Filesystem.appendFile({
        path: relative,
        data,
        directory: Directory.Documents,
      });
    }
  });
}

export function deviceLogWhere(filename: string): string {
  return `${ANDROID_SAVE_LOCATION}/${filename}`;
}
