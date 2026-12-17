/** Public Documents folder the Android shell writes, with no share sheet. */
export const ANDROID_SAVE_LOCATION = "Documents/Imbalanced";

/** Safe path under Documents. Slashes stay out of the file name. */
export function deviceSavePath(filename: string): string {
  const safe = filename.replace(/[\\/]/g, "_").replace(/\0/g, "").trim() || "imbalanced.mp3";
  return `Imbalanced/${safe}`;
}
