import { Capacitor, registerPlugin } from "@capacitor/core";
import { mapPool } from "@/lib/pool";

type PickedFile = { name: string; path: string };
type PickResult = { cancelled?: boolean; files?: PickedFile[] };
type ProgressEvent = { done: number; total: number };

const AudioPicker = registerPlugin<{
  pickFiles: (options: { threads: number }) => Promise<PickResult>;
  pickFolder: (options: { threads: number }) => Promise<PickResult>;
  addListener: (
    event: "progress",
    handler: (event: ProgressEvent) => void,
  ) => Promise<{ remove: () => Promise<void> }>;
}>("AudioPicker");

const MIME: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  flac: "audio/flac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  aiff: "audio/aiff",
  aif: "audio/aiff",
  webm: "audio/webm",
  caf: "audio/x-caf",
};

function mimeFromName(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
  return MIME[ext] ?? "application/octet-stream";
}

/**
 * Android WebView's file input does not offer a folder, and multiple selection
 * is unreliable. The native picker uses the system document UI instead.
 * Returns null when this is not the Android app, so the browser input is used.
 */
export function nativeAudioPicker(): boolean {
  return Capacitor.isNativePlatform();
}

export async function pickNativeAudio(
  kind: "files" | "folder",
  threads: number,
  onProgress?: (done: number, total: number) => void,
): Promise<File[] | "cancelled" | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const listener = await AudioPicker.addListener("progress", (event) => {
    onProgress?.(event.done, event.total);
  });
  try {
    const options = { threads };
    const result =
      kind === "folder"
        ? await AudioPicker.pickFolder(options)
        : await AudioPicker.pickFiles(options);
    if (result.cancelled) return "cancelled";
    const picked = result.files ?? [];
    let done = 0;
    const files = await mapPool(picked, threads, async (item) => {
      const response = await fetch(Capacitor.convertFileSrc(item.path));
      done += 1;
      onProgress?.(done, picked.length);
      if (!response.ok) return null;
      const blob = await response.blob();
      return new File([blob], item.name, { type: blob.type || mimeFromName(item.name) });
    });
    return files.filter((file): file is File => file !== null);
  } finally {
    await listener.remove();
  }
}
