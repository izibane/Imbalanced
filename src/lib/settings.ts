export const SETTINGS_KEY = "imbalanced-settings";
export const THEME_ID = "iris" as const;
export const THEME_LABEL = "Iris";

export type ColorMode = "dark" | "light";

export type Settings = {
  theme: typeof THEME_ID;
  mode: ColorMode;
  threads: number;
};

export function coreCount(): number {
  if (typeof navigator === "undefined") return 4;
  const reported = navigator.hardwareConcurrency;
  if (!Number.isFinite(reported) || reported < 1) return 4;
  return Math.min(32, Math.floor(reported));
}

/** Clamp a thread choice to 1..cores. Invalid values use every reported core. */
export function clampThreads(value: unknown, cores: number): number {
  const max = Math.max(1, Math.floor(cores) || 1);
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return max;
  return Math.min(max, Math.max(1, Math.floor(numeric)));
}

export function defaultSettings(cores = coreCount()): Settings {
  return { theme: THEME_ID, mode: "dark", threads: clampThreads(cores, cores) };
}

export function loadSettings(cores = coreCount()): Settings {
  const fallback = defaultSettings(cores);
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const mode: ColorMode = parsed.mode === "light" ? "light" : "dark";
    return {
      theme: THEME_ID,
      mode,
      threads: clampThreads(parsed.threads, cores),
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
