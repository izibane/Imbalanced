import { useMemo, useState } from "react";
import { AudioLines, Check, FileAudio, Folder, Minus, RotateCcw, Square, X } from "lucide-react";
import {
  QUALITIES,
  estimateBytes,
  formatBytes,
  formatDuration,
  isCompatibleFile,
  loadTrack,
  makeSampleFile,
  outputName,
  renderExport,
  saveBlob,
  type LoadedTrack,
  type QualityId,
} from "@/lib/audio";

type Phase = "pick" | "reading" | "bad" | "review" | "working" | "done";
type Shell = "linux" | "windows";
type WindowMode = "open" | "max" | "min" | "closed";

const PLACES: Record<Shell, { id: string; label: string; path: string }[]> = {
  linux: [
    { id: "music", label: "Music", path: "/home/user/Music" },
    { id: "downloads", label: "Downloads", path: "/home/user/Downloads" },
    { id: "documents", label: "Documents", path: "/home/user/Documents" },
  ],
  windows: [
    { id: "music", label: "Music", path: "C:\\Users\\user\\Music" },
    { id: "downloads", label: "Downloads", path: "C:\\Users\\user\\Downloads" },
    { id: "documents", label: "Documents", path: "C:\\Users\\user\\Documents" },
  ],
};

function detectShell(): Shell {
  if (typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)) return "windows";
  return "linux";
}

export function Imbalanced() {
  const [phase, setPhase] = useState<Phase>("pick");
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState("");
  const [track, setTrack] = useState<LoadedTrack | null>(null);
  const [qualityId, setQualityId] = useState<QualityId>("most");
  const [place, setPlace] = useState("");
  const [savedAs, setSavedAs] = useState("");
  const [savedBytes, setSavedBytes] = useState(0);
  const [shell, setShell] = useState<Shell>(detectShell);
  const [windowMode, setWindowMode] = useState<WindowMode>("open");
  const [folderId, setFolderId] = useState("music");
  const [askSave, setAskSave] = useState(false);

  const quality = QUALITIES.find((item) => item.id === qualityId) ?? QUALITIES[1];
  const folders = PLACES[shell];
  const folder = folders.find((item) => item.id === folderId) ?? folders[0];

  const estimate = useMemo(() => {
    if (!track) return 0;
    return estimateBytes(track.duration, quality);
  }, [track, quality]);

  const savedRatio = track && estimate > 0 ? Math.round((1 - estimate / track.bytes) * 100) : 0;

  function joinPath(dir: string, name: string) {
    const file = name.endsWith(".wav") ? name : `${name}.wav`;
    return shell === "windows" ? `${dir}\\${file}` : `${dir}/${file}`;
  }

  async function ingest(file: File) {
    setError("");
    setAskSave(false);
    if (!isCompatibleFile(file)) {
      setTrack(null);
      setPhase("bad");
      setError("That file is not an audio format Imbalanced can shrink.");
      return;
    }
    setPhase("reading");
    try {
      const loaded = await loadTrack(file);
      if (!Number.isFinite(loaded.duration) || loaded.duration <= 0) {
        throw new Error("No playable audio in that file.");
      }
      setTrack(loaded);
      setPlace(outputName(file.name));
      setQualityId("most");
      setPhase("review");
    } catch {
      setTrack(null);
      setPhase("bad");
      setError("The browser could not decode this file. Try WAV, MP3, FLAC, Ogg, or M4A.");
    }
  }

  function reset() {
    setPhase("pick");
    setTrack(null);
    setError("");
    setPlace("");
    setSavedAs("");
    setSavedBytes(0);
    setAskSave(false);
  }

  async function confirm() {
    if (!track) return;
    const name = place.trim() || outputName(track.fileName);
    const full = joinPath(folder.path, name);
    setAskSave(false);
    setPhase("working");
    try {
      const blob = await renderExport(track, quality);
      const file = name.endsWith(".wav") ? name : `${name}.wav`;
      saveBlob(blob, file);
      setSavedAs(full);
      setSavedBytes(blob.size);
      setPhase("done");
    } catch {
      setPhase("review");
      setError("Could not write the file. Pick the folder again, or try another name.");
    }
  }

  const maximized = windowMode === "max";

  return (
    <main className="min-h-screen bg-bg text-ink">
      <div
        className={
          "mx-auto flex min-h-screen w-full flex-col " +
          (maximized ? "max-w-none p-0" : "max-w-3xl px-3 py-6 sm:px-6 sm:py-10")
        }
      >
        <div className="mb-3 flex items-center justify-between gap-3 px-1">
          <p className="text-sm text-muted">
            {shell === "linux" ? "Bazzite shell" : "Windows shell"}
          </p>
          <div className="flex rounded-full bg-surface p-1 ring-1 ring-line">
            {(["linux", "windows"] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={shell === item}
                onClick={() => setShell(item)}
                className={
                  "h-9 rounded-full px-3 text-sm font-semibold " +
                  (shell === item ? "bg-ink text-accent-ink" : "text-muted")
                }
              >
                {item === "linux" ? "Linux" : "Windows"}
              </button>
            ))}
          </div>
        </div>

        {windowMode === "closed" ? (
          <button
            type="button"
            onClick={() => setWindowMode("open")}
            className="mt-8 flex w-28 flex-col items-center gap-2 self-start rounded-card p-3 text-sm font-semibold"
          >
            <span className="grid size-14 place-items-center rounded-card bg-ink text-accent-ink">
              <AudioLines className="size-7" />
            </span>
            Imbalanced
          </button>
        ) : null}

        {windowMode === "min" ? (
          <button
            type="button"
            onClick={() => setWindowMode("open")}
            className="flex h-12 items-center gap-3 self-start rounded-full bg-surface px-4 text-sm font-semibold shadow-sm ring-1 ring-line"
          >
            <AudioLines className="size-4 text-accent" />
            Imbalanced
          </button>
        ) : null}

        {windowMode === "open" || windowMode === "max" ? (
          <section
            className={
              "relative flex min-h-0 flex-1 flex-col overflow-hidden bg-surface shadow-sm ring-1 ring-line " +
              (maximized ? "min-h-screen rounded-none" : "rounded-card")
            }
          >
            <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-3">
              <AudioLines className="size-4 text-accent" />
              <p className="min-w-0 flex-1 truncate text-sm font-semibold">Imbalanced</p>
              <div className="flex items-center">
                <button
                  type="button"
                  aria-label="Minimize"
                  onClick={() => setWindowMode("min")}
                  className="grid size-9 place-items-center rounded-control text-muted hover:bg-bg"
                >
                  <Minus className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={maximized ? "Restore" : "Maximize"}
                  onClick={() => setWindowMode(maximized ? "open" : "max")}
                  className="grid size-9 place-items-center rounded-control text-muted hover:bg-bg"
                >
                  <Square className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setWindowMode("closed")}
                  className={
                    "grid size-9 place-items-center rounded-control " +
                    (shell === "windows" ? "hover:bg-accent hover:text-accent-ink" : "text-accent")
                  }
                >
                  <X className="size-4" />
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
              <div className="mx-auto flex w-full max-w-xl flex-col">
                {phase === "pick" || phase === "bad" || phase === "reading" ? (
                  <div>
                    <label
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(event) => {
                        event.preventDefault();
                        setDragOver(false);
                        const file = event.dataTransfer.files[0];
                        if (file) void ingest(file);
                      }}
                      className={
                        "flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors " +
                        (dragOver ? "border-accent bg-bg" : "border-line bg-bg")
                      }
                    >
                      <FileAudio className="mb-4 size-8 text-accent" strokeWidth={2} />
                      <span className="text-lg font-semibold">Drop an audio file</span>
                      <span className="mt-2 max-w-xs text-sm leading-relaxed text-muted">
                        WAV, MP3, FLAC, Ogg, M4A. Imbalanced reads the length and tags, then estimates the shrink.
                      </span>
                      <input
                        type="file"
                        accept="audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac,.aiff"
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void ingest(file);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    {phase === "reading" ? (
                      <p className="mt-4 text-center text-sm text-muted">Reading audio and tags…</p>
                    ) : null}
                    {phase === "bad" ? (
                      <p className="mt-4 rounded-control bg-bg px-4 py-3 text-sm text-warn" role="alert">
                        {error}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void ingest(makeSampleFile())}
                      className="mt-4 h-12 w-full rounded-control bg-ink text-sm font-semibold text-accent-ink"
                    >
                      Try the sample clip
                    </button>
                  </div>
                ) : null}

                {track && (phase === "review" || phase === "working") ? (
                  <div className="flex flex-col gap-4">
                    <article className="rounded-card bg-bg p-5 ring-1 ring-line">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted">Loaded</p>
                      <h2 className="mt-2 truncate text-2xl font-semibold">
                        {track.tags.title || track.fileName}
                      </h2>
                      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="text-muted">File</dt>
                          <dd className="truncate font-medium">{track.fileName}</dd>
                        </div>
                        <div>
                          <dt className="text-muted">Length</dt>
                          <dd className="font-medium">{formatDuration(track.duration)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted">Now</dt>
                          <dd className="font-medium">{formatBytes(track.bytes)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted">Rate</dt>
                          <dd className="font-medium">
                            {(track.sampleRate / 1000).toFixed(1)} kHz · {track.channels === 1 ? "mono" : "stereo"}
                          </dd>
                        </div>
                        {track.tags.artist ? (
                          <div>
                            <dt className="text-muted">Artist</dt>
                            <dd className="truncate font-medium">{track.tags.artist}</dd>
                          </div>
                        ) : null}
                        {track.tags.album ? (
                          <div>
                            <dt className="text-muted">Album</dt>
                            <dd className="truncate font-medium">{track.tags.album}</dd>
                          </div>
                        ) : null}
                        {track.tags.year ? (
                          <div>
                            <dt className="text-muted">Year</dt>
                            <dd className="font-medium">{track.tags.year}</dd>
                          </div>
                        ) : null}
                      </dl>
                    </article>

                    <article className="rounded-card bg-bg p-5 ring-1 ring-line">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-lg font-semibold">How hard to shrink</h3>
                        <p className="text-sm font-semibold text-good">
                          {savedRatio > 2 ? `about ${savedRatio}% smaller` : "already compact"}
                        </p>
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        About {formatBytes(estimate)} as a {quality.channels === 1 ? "mono" : "stereo"}{" "}
                        {(quality.sampleRate / 1000).toFixed(quality.sampleRate % 1000 === 0 ? 0 : 1)} kHz WAV.
                        {savedRatio > 2
                          ? " Uncompressed sources shrink the most."
                          : " Already-compressed files may not get smaller as WAV."}
                      </p>
                      <div className="mt-4 grid gap-2">
                        {QUALITIES.map((item) => {
                          const active = item.id === quality.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setQualityId(item.id)}
                              className={
                                "rounded-control px-4 py-3 text-left ring-1 transition-colors " +
                                (active ? "bg-ink text-accent-ink ring-ink" : "bg-surface text-ink ring-line")
                              }
                            >
                              <span className="block text-sm font-semibold">{item.label}</span>
                              <span className={"mt-0.5 block text-sm " + (active ? "opacity-80" : "text-muted")}>
                                {item.hint}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </article>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={reset}
                        disabled={phase === "working"}
                        className="h-12 flex-1 rounded-control bg-surface text-sm font-semibold ring-1 ring-line disabled:opacity-50"
                      >
                        Start over
                      </button>
                      <button
                        type="button"
                        onClick={() => setAskSave(true)}
                        disabled={phase === "working"}
                        className="h-12 flex-1 rounded-control bg-accent text-sm font-semibold text-accent-ink disabled:opacity-60"
                      >
                        {phase === "working" ? "Rendering…" : "Choose where to save"}
                      </button>
                    </div>
                    {error ? (
                      <p className="text-sm text-warn" role="alert">
                        {error}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {phase === "done" && track ? (
                  <div className="rounded-card bg-bg p-6 ring-1 ring-line">
                    <span className="grid size-12 place-items-center rounded-full bg-good text-accent-ink">
                      <Check className="size-6" strokeWidth={2.5} />
                    </span>
                    <h2 className="mt-4 text-2xl font-semibold">Exported</h2>
                    <p className="mt-2 break-all text-sm leading-relaxed text-muted">
                      {savedAs} · {formatBytes(savedBytes)}
                      {savedBytes < track.bytes
                        ? ` · ${Math.round((1 - savedBytes / track.bytes) * 100)}% smaller than the original`
                        : " · PCM render is larger than an already-compressed source. Use a tighter preset."}
                    </p>
                    <p className="mt-2 text-sm text-muted">
                      The shell recorded that path. This preview still hands the file to your downloads, because a
                      browser cannot write into a real home folder.
                    </p>
                    <button
                      type="button"
                      onClick={reset}
                      className="mt-6 inline-flex h-12 items-center gap-2 rounded-control bg-ink px-5 text-sm font-semibold text-accent-ink"
                    >
                      <RotateCcw className="size-4" />
                      Shrink another
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {askSave ? (
              <div className="absolute inset-0 z-10 flex items-end justify-center bg-ink/40 p-4 sm:items-center">
                <div
                  role="dialog"
                  aria-labelledby="save-title"
                  className="w-full max-w-md rounded-card bg-surface p-5 shadow-sm ring-1 ring-line"
                >
                  <h2 id="save-title" className="text-lg font-semibold">
                    Save exported audio
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {shell === "linux" ? "Home folders on this machine." : "User folders on this PC."}
                  </p>
                  <div className="mt-4 grid gap-2">
                    {folders.map((item) => {
                      const active = item.id === folder.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setFolderId(item.id)}
                          className={
                            "flex items-center gap-3 rounded-control px-3 py-3 text-left ring-1 " +
                            (active ? "bg-ink text-accent-ink ring-ink" : "bg-bg ring-line")
                          }
                        >
                          <Folder className="size-4 shrink-0" />
                          <span>
                            <span className="block text-sm font-semibold">{item.label}</span>
                            <span className={"block text-xs " + (active ? "opacity-80" : "text-muted")}>
                              {item.path}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <label className="mt-4 block text-sm font-semibold" htmlFor="place">
                    File name
                    <input
                      id="place"
                      value={place}
                      onChange={(event) => setPlace(event.target.value)}
                      className="mt-2 h-12 w-full rounded-control bg-bg px-3 text-sm font-medium ring-1 ring-line outline-none"
                    />
                  </label>
                  <p className="mt-2 truncate text-xs text-muted">{joinPath(folder.path, place || "audio.wav")}</p>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAskSave(false)}
                      className="h-12 flex-1 rounded-control bg-bg text-sm font-semibold ring-1 ring-line"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void confirm()}
                      className="h-12 flex-1 rounded-control bg-accent text-sm font-semibold text-accent-ink"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </main>
  );
}
