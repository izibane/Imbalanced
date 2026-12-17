import { Capacitor, registerPlugin } from "@capacitor/core";

type PickedFile = { name: string; path: string };
type PickResult = { cancelled?: boolean; files?: PickedFile[] };

const AudioPicker = registerPlugin<{
  pickFiles: () => Promise<PickResult>;
  pickFolder: () => Promise<PickResult>;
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
export async function pickNativeAudio(
  kind: "files" | "folder",
): Promise<File[] | "cancelled" | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const result = kind === "folder" ? await AudioPicker.pickFolder() : await AudioPicker.pickFiles();
  if (result.cancelled) return "cancelled";
  const files: File[] = [];
  for (const item of result.files ?? []) {
    const response = await fetch(Capacitor.convertFileSrc(item.path));
    if (!response.ok) continue;
    const blob = await response.blob();
    files.push(new File([blob], item.name, { type: blob.type || mimeFromName(item.name) }));
  }
  return files;
}
