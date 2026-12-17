export const SETTINGS_KEY = "imbalanced-settings";
export const THEME_ID = "iris" as const;
export const THEME_LABEL = "Iris";

export type ColorMode = "dark" | "light";

export type Settings = {
  theme: typeof THEME_ID;
  mode: ColorMode;
  threads: number;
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
