/** What “same quality” compares. Non-MP3 files never match. */
export type SourceQuality = {
  format: string | null;
  bitrateKbps: number | null;
  sampleRate: number;
  channels: number;
};

export type SelectedQuality = {
  kbps: number;
  sampleRate: number;
  channels: number;
};

/**
 * True when the file is already an MP3 at the preset’s bitrate, sample rate,
 * and channel count. CBR uses the frame bitrate. VBR uses the Xing average
 * when a byte count is present, and does not match when that count is missing.
 */
export function matchesSelectedQuality(source: SourceQuality, selected: SelectedQuality): boolean {
  if (source.format !== "mp3") return false;
  if (source.bitrateKbps == null || !Number.isFinite(source.bitrateKbps)) return false;
  return (
    source.bitrateKbps === selected.kbps &&
    source.sampleRate === selected.sampleRate &&
    source.channels === selected.channels
  );
}
