export const SETTINGS_KEY = "imbalanced-settings";
export const THEME_ID = "iris" as const;
export const THEME_LABEL = "Iris";

export type ColorMode = "dark" | "light";

/**
 * Android and desktop write the export in pieces of this many kibibytes.
 * 2048 was the fastest of 64, 256, and 2048 on a 57-song LAME batch.
 * 64 was about 19% slower than 256, and 2048 was about 3% faster, with the same bytes.
 */
export const PIECE_DEFAULT_KIB = 2048;
/** The previous default. Saved settings that still have this value pick up the new default once. */
export const PIECE_LEGACY_DEFAULT_KIB = 256;
export const PIECE_REVISION = 3;
/** Smaller pieces use more bridge calls and less memory. */
export const PIECE_MIN_KIB = 64;
/**
 * Larger than this and one base64 piece can exhaust the WebView heap.
 * The crash that this cap avoids was a single ~140 MB string.
 */
export const PIECE_MAX_KIB = 2048;
export const PIECE_STEP_KIB = 64;

export const ENCODERS = [
  {
    id: "lame",
    label: "LAME",
    hint: "MP3 at the selected bitrate. 320 kb/s is the top preset.",
  },
  {
    id: "opus",
    label: "Opus",
    hint: "Ogg Opus at the selected bitrate. Often smaller than MP3 for the same setting.",
  },
  {
    id: "flac",
    label: "FLAC",
    hint: "Lossless, compression level 5. The bitrate control does not change the audio. It uses the same threads as LAME and Opus.",
  },
] as const;

export type EncoderId = (typeof ENCODERS)[number]["id"];

export type Settings = {
  theme: typeof THEME_ID;
  mode: ColorMode;
  threads: number;
  /** Save piece size, in KiB. Always clamped to the safe range. */
  pieceKiB: number;
  /** Bumped when the default piece size changes, so the old default is not kept. */
  pieceRevision: number;
  encoder: EncoderId;
  /** Encode the first song with every format and record time and size. */
  compare: boolean;
  /** Bumped when the default thread count changes, so an old automatic value is not kept. */
  revision: number;
};

const SETTINGS_REVISION = 2;

export function coreCount(): number {
  if (typeof navigator === "undefined") return 4;
  const reported = navigator.hardwareConcurrency;
  if (!Number.isFinite(reported) || reported < 1) return 4;
  return Math.min(32, Math.floor(reported));
}

/** Leave two cores free. Two cores use one thread. Eight cores use six. */
export function defaultThreads(cores: number): number {
  const count = Math.max(1, Math.floor(cores) || 1);
  return Math.max(1, count - 2);
}

/**
 * Keep a piece size inside 64–2048 KiB, on a 64 KiB step.
 * Missing or junk values use the default. The cap stays well under the
 * single ~140 MB string that exhausted the WebView.
 */
export function clampPieceKiB(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return PIECE_DEFAULT_KIB;
  const stepped = Math.round(numeric / PIECE_STEP_KIB) * PIECE_STEP_KIB;
  return Math.min(PIECE_MAX_KIB, Math.max(PIECE_MIN_KIB, stepped));
}

export function pieceBytes(kib: unknown): number {
  return clampPieceKiB(kib) * 1024;
}

/**
 * Saved 256 KiB was the old default, so it moves to the current default.
 * Any other saved size stays. After this revision, 256 is an explicit choice.
 */
export function resolvePieceKiB(value: unknown, revision: unknown): number {
  const piece = clampPieceKiB(value);
  if (revision === PIECE_REVISION) return piece;
  if (value === undefined || value === null || value === "") return PIECE_DEFAULT_KIB;
  if (piece === PIECE_LEGACY_DEFAULT_KIB) return PIECE_DEFAULT_KIB;
  return piece;
}

/** Unknown algorithms stay on LAME until another encoder is added. */
export function clampEncoder(value: unknown): EncoderId {
  return ENCODERS.some((encoder) => encoder.id === value) ? (value as EncoderId) : "lame";
}

export function clampCompare(value: unknown): boolean {
  return value === true;
}

/** Clamp a thread choice to 1..cores. Invalid values use the default, not every core. */
export function clampThreads(value: unknown, cores: number): number {
  const max = Math.max(1, Math.floor(cores) || 1);
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return defaultThreads(max);
  return Math.min(max, Math.max(1, Math.floor(numeric)));
}

export function defaultSettings(cores = coreCount()): Settings {
  return {
    theme: THEME_ID,
    mode: "dark",
    threads: defaultThreads(cores),
    pieceKiB: PIECE_DEFAULT_KIB,
    pieceRevision: PIECE_REVISION,
    encoder: "lame",
    compare: false,
    revision: SETTINGS_REVISION,
  };
}

export function loadSettings(cores = coreCount()): Settings {
  const fallback = defaultSettings(cores);
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const mode: ColorMode = parsed.mode === "light" ? "light" : "dark";
    const savedChoice = parsed.revision === SETTINGS_REVISION;
    return {
      theme: THEME_ID,
      mode,
      threads: savedChoice ? clampThreads(parsed.threads, cores) : defaultThreads(cores),
      pieceKiB: resolvePieceKiB(parsed.pieceKiB, parsed.pieceRevision),
      pieceRevision: PIECE_REVISION,
      encoder: clampEncoder(parsed.encoder),
      compare: clampCompare(parsed.compare),
      revision: SETTINGS_REVISION,
    };
  } catch {
    return fallback;
  }
}

export function applySettings(settings: Settings) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.mode = settings.mode;
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.style.colorScheme = settings.mode;
}
