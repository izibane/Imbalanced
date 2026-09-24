import { useMemo, useState } from "react";
import { AudioLines, Check, FileAudio, Folder, Minus, RotateCcw, Square, X } from "lucide-react";
import {
  QUALITIES,
  estimateBytes,
  formatBytes,
  formatDuration,
  isCompatibleFile,
  loadTrack,
  outputName,
  renderExport,
  saveBlob,
  type QualityId,
  type Tags,
} from "@/lib/audio";
import { zipStored } from "@/lib/zip";

type Phase = "pick" | "reading" | "bad" | "review" | "working" | "done";
type BatchItem = {
  file: File;
  fileName: string;
  bytes: number;
  duration: number;
  sampleRate: number;
  channels: number;
  tags: Tags;
};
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
  const [tracks, setTracks] = useState<BatchItem[]>([]);
  const [progress, setProgress] = useState("");
  const [asZip, setAsZip] = useState(true);
  const [qualityId, setQualityId] = useState<QualityId>("most");
  const [place, setPlace] = useState("");
  const [savedAs, setSavedAs] = useState("");
  const [savedBytes, setSavedBytes] = useState(0);
  const [shell] = useState<Shell>(detectShell);
  const [windowMode, setWindowMode] = useState<WindowMode>("open");
  const [folderId, setFolderId] = useState("music");
  const [askSave, setAskSave] = useState(false);

  const quality = QUALITIES.find((item) => item.id === qualityId) ?? QUALITIES[1];
  const folders = PLACES[shell];
  const folder = folders.find((item) => item.id === folderId) ?? folders[0];

  const estimate = useMemo(
    () => tracks.reduce((sum, item) => sum + estimateBytes(item.duration, quality), 0),
    [tracks, quality],
  );
  const sourceBytes = useMemo(() => tracks.reduce((sum, item) => sum + item.bytes, 0), [tracks]);

  const savedRatio = sourceBytes && estimate > 0 ? Math.round((1 - estimate / sourceBytes) * 100) : 0;

  function joinPath(dir: string, name: string) {
    const file = fileLabel(name, asZip);
    return shell === "windows" ? `${dir}\\${file}` : `${dir}/${file}`;
  }

  function fileLabel(name: string, zip: boolean) {
    if (tracks.length > 1 && zip) {
      const base = name.replace(/\.[^.]+$/, "") || "imbalanced";
      return name.endsWith(".zip") ? name : `${base}.zip`;
    }
    return name.endsWith(".mp3") ? name : `${name}.mp3`;
  }

  async function ingest(files: File[]) {
    setError("");
    setAskSave(false);
    const chosen = files.filter((file) => file.size > 0);
    if (chosen.length === 0) return;
    const compatible = chosen.filter(isCompatibleFile);
    if (compatible.length === 0) {
      setTracks([]);
      setPhase("bad");
      setError("Invalid file format. [0]");
      return;
    }
    setPhase("reading");
    const loaded: BatchItem[] = [];
    const skipped: string[] = [];
    for (let i = 0; i < compatible.length; i += 1) {
      const file = compatible[i];
      setProgress(`Reading ${i + 1} of ${compatible.length}`);
      try {
        const track = await loadTrack(file);
        if (!Number.isFinite(track.duration) || track.duration <= 0) throw new Error("duration");
        loaded.push({
          file,
          fileName: track.fileName,
          bytes: track.bytes,
          duration: track.duration,
          sampleRate: track.sampleRate,
          channels: track.channels,
          tags: track.tags,
        });
      } catch {
        skipped.push(file.name);
      }
    }
    if (loaded.length === 0) {
      setTracks([]);
      setProgress("");
      setPhase("bad");
      setError("The app could not decode these files. Try WAV, MP3, FLAC, Ogg, or M4A. [2]");
      return;
    }
    setTracks(loaded);
    setPlace(loaded.length > 1 ? "imbalanced.zip" : outputName(loaded[0].fileName));
    setAsZip(loaded.length > 1);
    setQualityId("most");
    setProgress("");
    setError(
      skipped.length > 0
        ? `Skipped ${skipped.length} file${skipped.length === 1 ? "" : "s"} that could not be read. [2]`
        : "",
    );
    setPhase("review");
  }

  function reset() {
    setPhase("pick");
    setTracks([]);
    setError("");
    setPlace("");
    setSavedAs("");
    setSavedBytes(0);
    setAskSave(false);
    setProgress("");
  }

  async function confirm() {
    if (tracks.length === 0) return;
    const zip = tracks.length > 1 && asZip;
    const label = fileLabel(place.trim() || (zip ? "imbalanced.zip" : outputName(tracks[0].fileName)), zip);
    const full = joinPath(folder.path, label);
    setAskSave(false);
    setPhase("working");
    try {
      const encoded: { name: string; data: Uint8Array }[] = [];
      for (let i = 0; i < tracks.length; i += 1) {
        setProgress(`Encoding ${i + 1} of ${tracks.length}`);
        const loaded = await loadTrack(tracks[i].file);
        const blob = await renderExport(loaded, quality);
        encoded.push({ name: outputName(tracks[i].fileName), data: new Uint8Array(await blob.arrayBuffer()) });
      }
      if (zip) {
        const archive = zipStored(encoded);
        saveBlob(archive, label);
        setSavedBytes(archive.size);
      } else {
        let total = 0;
        for (const part of encoded) {
          total += part.data.byteLength;
          saveBlob(new Blob([part.data.slice()], { type: "audio/mpeg" }), part.name);
        }
        setSavedBytes(total);
      }
      setSavedAs(full);
      setProgress("");
      setPhase("done");
    } catch {
      setProgress("");
      setPhase("review");
      setError("Could not write the file. Pick the folder again, or try another name. [3]");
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
        <p className="mb-3 px-1 text-sm text-muted">
          {shell === "linux" ? "Linux" : "Windows"}
        </p>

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
                        const file = event.dataTransfer.files;
                        if (file.length) void ingest([...file]);
                      }}
                      className={
                        "flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors " +
                        (dragOver ? "border-accent bg-bg" : "border-line bg-bg")
                      }
                    >
                      <FileAudio className="mb-4 size-8 text-accent" strokeWidth={2} />
                      <span className="text-lg font-semibold">Drop audio files</span>
                      <span className="mt-2 max-w-xs text-sm leading-relaxed text-muted">
                        One track or a whole folder of WAV, MP3, FLAC, Ogg, and M4A. They compress together.
                      </span>
                      <input
                        type="file"
                        multiple
                        accept="audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac,.aiff"
                        className="sr-only"
                        onChange={(event) => {
                          const picked = event.target.files;
                          if (picked?.length) void ingest([...picked]);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    {phase === "reading" ? (
                      <p className="mt-4 text-center text-sm text-muted">{progress || "Reading audio and tags…"}</p>
                    ) : null}
                    {phase === "bad" ? (
                      <p className="mt-4 rounded-control bg-bg px-4 py-3 text-sm text-warn" role="alert">
                        {error}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {tracks.length > 0 && (phase === "review" || phase === "working") ? (
                  <div className="flex flex-col gap-4">
                    <article className="rounded-card bg-bg p-5 ring-1 ring-line">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                        {tracks.length === 1 ? "Loaded" : `${tracks.length} files`}
                      </p>
                      <h2 className="mt-2 truncate text-2xl font-semibold">
                        {tracks.length === 1 ? tracks[0].tags.title || tracks[0].fileName : `${formatBytes(sourceBytes)} total`}
                      </h2>
                      {tracks.length === 1 ? (
                        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                          <div>
                            <dt className="text-muted">File</dt>
                            <dd className="truncate font-medium">{tracks[0].fileName}</dd>
                          </div>
                          <div>
                            <dt className="text-muted">Length</dt>
                            <dd className="font-medium">{formatDuration(tracks[0].duration)}</dd>
                          </div>
                          <div>
                            <dt className="text-muted">Now</dt>
                            <dd className="font-medium">{formatBytes(tracks[0].bytes)}</dd>
                          </div>
                          <div>
                            <dt className="text-muted">Rate</dt>
                            <dd className="font-medium">
                              {(tracks[0].sampleRate / 1000).toFixed(1)} kHz · {tracks[0].channels === 1 ? "mono" : "stereo"}
                            </dd>
                          </div>
                          {tracks[0].tags.artist ? (
                            <div>
                              <dt className="text-muted">Artist</dt>
                              <dd className="truncate font-medium">{tracks[0].tags.artist}</dd>
                            </div>
                          ) : null}
                          {tracks[0].tags.album ? (
                            <div>
                              <dt className="text-muted">Album</dt>
                              <dd className="truncate font-medium">{tracks[0].tags.album}</dd>
                            </div>
                          ) : null}
                          {tracks[0].tags.year ? (
                            <div>
                              <dt className="text-muted">Year</dt>
                              <dd className="font-medium">{tracks[0].tags.year}</dd>
                            </div>
                          ) : null}
                        </dl>
                      ) : (
                        <ul className="mt-4 max-h-48 overflow-y-auto text-sm">
                          {tracks.map((item) => (
                            <li key={item.fileName + item.bytes} className="flex justify-between gap-3 border-b border-line py-2">
                              <span className="truncate font-medium">{item.tags.title || item.fileName}</span>
                              <span className="shrink-0 text-muted">
                                {formatDuration(item.duration)} · {formatBytes(item.bytes)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>

                    <article className="rounded-card bg-bg p-5 ring-1 ring-line">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-lg font-semibold">How much to compress</h3>
                        <p className="text-sm font-semibold text-good">
                          {savedRatio > 2 ? `about ${savedRatio}% smaller` : "already compact"}
                        </p>
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        About {formatBytes(estimate)} · {quality.kbps} kbps stereo MP3.
                        {savedRatio > 2
                          ? " Already compressed files only shrink when this is below their bitrate."
                          : " This preset isn't smaller than the file you loaded."}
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
                        {phase === "working" ? progress || "Processing…" : "Choose where to save"}
                      </button>
                    </div>
                    {error ? (
                      <p className="text-sm text-warn" role="alert">
                        {error}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {phase === "done" && tracks.length > 0 ? (
                  <div className="rounded-card bg-bg p-5 ring-1 ring-line">
                    <span className="grid size-12 place-items-center rounded-full bg-good text-accent-ink">
                      <Check className="size-7" strokeWidth={2.5} />
                    </span>
                    <h2 className="mt-2 text-2xl font-semibold">Exported</h2>
                    <p className="mt-2 text-sm leading-relaxed text-muted">
                      {savedAs} · {formatBytes(savedBytes)}
                      {savedBytes < sourceBytes
                        ? ` · ${Math.round((1 - savedBytes / sourceBytes) * 100)}% smaller than the original (${formatBytes(sourceBytes)})`
                        : " · This preset isn't smaller than the files you loaded. Pick a lower quality."}
                    </p>
                    <button
                      type="button"
                      onClick={reset}
                      className="mt-4 inline-flex h-12 items-center gap-2 rounded-control bg-ink px-5 text-sm font-semibold text-accent-ink"
                    >
                      <RotateCcw className="size-4" />
                      Compress more files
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
                  {tracks.length > 1 ? (
                    <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
                      <input
                        type="checkbox"
                        checked={asZip}
                        onChange={(event) => {
                          const next = event.target.checked;
                          setAsZip(next);
                          setPlace(next ? "imbalanced.zip" : outputName(tracks[0].fileName));
                        }}
                        className="size-5"
                      />
                      Save as one zip
                    </label>
                  ) : null}
                  <p className="mt-2 truncate text-xs text-muted">{joinPath(folder.path, place || "audio.mp3")}</p>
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
