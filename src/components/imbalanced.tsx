import { useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Check, FileAudio, FolderOpen, RotateCcw, Settings } from "lucide-react";
import { APP_TITLE } from "@/lib/version";
import {
  QUALITIES,
  qualityById,
  estimateBytes,
  formatBytes,
  formatDuration,
  isCompatibleFile,
  loadTrack,
  loadTrackInfo,
  makeSampleSet,
  exportExtension,
  outputName,
  renderPcm,
  saveBlob,
  type QualityId,
  type SaveResult,
  type Tags,
} from "@/lib/audio";
import { audioBlob } from "@/lib/mp3-encode";
import { compareFormats, encodeFormat, type CompareRow } from "@/lib/codecs";
import { formatElapsed } from "@/lib/elapsed";
import { matchesSelectedQuality } from "@/lib/quality";
import type { EncodePool } from "@/lib/encode-pool";
import { notifyExportFinished, prepareExportNotice } from "@/lib/notify";
import { mapPool } from "@/lib/pool";
import {
  ENCODERS,
  THEME_LABEL,
  applySettings,
  clampEncoder,
  clampPieceKiB,
  clampThreads,
  coreCount,
  PIECE_DEFAULT_KIB,
  PIECE_MAX_KIB,
  PIECE_MIN_KIB,
  PIECE_STEP_KIB,
  SETTINGS_KEY,
  defaultSettings,
  loadSettings,
  type ColorMode,
  type Settings as AppSettings,
} from "@/lib/settings";
import { nativeAudioPicker, pickNativeAudio } from "@/lib/audio-picker";
import { applyTags } from "@/lib/tags";
import { ANDROID_SAVE_LOCATION } from "@/lib/device-save";
import { canStreamExport, openDeviceWriter } from "@/lib/chunk-file";
import { describeError } from "@/lib/log-name";
import { openSessionLog } from "@/lib/session-log";
import { createStoredZip, zipStored } from "@/lib/zip";

type Phase = "pick" | "reading" | "bad" | "review" | "working" | "done";
type RowStatus = "ready" | "queued" | "working" | "done" | "kept" | "error";
type BatchItem = {
  id: string;
  file: File;
  fileName: string;
  bytes: number;
  duration: number;
  sampleRate: number;
  channels: number;
  format: string | null;
  bitrateKbps: number | null;
  tags: Tags;
  status: RowStatus;
};
type Live = { done: number; active: number; peak: number };

const STATUS_LABEL: Record<RowStatus, string> = {
  ready: "Ready",
  queued: "Queued",
  working: "Compressing",
  done: "Done",
  kept: "Kept",
  error: "Failed",
};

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
  const [savedHow, setSavedHow] = useState<"download" | "saved">("download");
  const [savedWhere, setSavedWhere] = useState("");
  const [logWhere, setLogWhere] = useState("");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [comparison, setComparison] = useState<CompareRow[]>([]);
  const startedRef = useRef(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => defaultSettings(4));
  const [cores, setCores] = useState(4);
  const [hydrated, setHydrated] = useState(false);
  const [live, setLive] = useState<Live>({ done: 0, active: 0, peak: 0 });
  const [locked, setLocked] = useState(false);
  const [readPeak, setReadPeak] = useState(0);
  const lockedRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);
  const poolRef = useRef<EncodePool | null>(null);

  const quality = qualityById(qualityId);

  useEffect(() => {
    document.title = APP_TITLE;
  }, []);

  useEffect(() => {
    if (phase !== "working") return;
    const timer = window.setInterval(() => {
      setElapsedMs(performance.now() - startedRef.current);
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    const count = coreCount();
    setCores(count);
    setSettings(loadSettings(count));
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    applySettings(settings);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings, hydrated]);

  useEffect(() => {
    if (!settingsOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setSettingsOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen]);

  const estimate = useMemo(
    () => tracks.reduce((sum, item) => sum + estimateBytes(item.duration, quality), 0),
    [tracks, quality],
  );
  const sourceBytes = useMemo(() => tracks.reduce((sum, item) => sum + item.bytes, 0), [tracks]);
  const savedRatio =
    sourceBytes && estimate > 0 ? Math.round((1 - estimate / sourceBytes) * 100) : 0;
  const threads = clampThreads(settings.threads, cores);
  const pieceKiB = clampPieceKiB(settings.pieceKiB);

  function fileLabel(name: string, zip: boolean, encoder: string) {
    const trimmed = name.trim();
    if (tracks.length > 1 && zip) {
      if (trimmed.toLowerCase().endsWith(".zip")) return trimmed;
      const base = (trimmed || "imbalanced").replace(/\.[^.]+$/, "") || "imbalanced";
      return `${base}.zip`;
    }
    if (/\.(mp3|opus|flac)$/i.test(trimmed)) return trimmed;
    if (trimmed) {
      return `${trimmed.replace(/\.[^.]+$/, "") || "audio"}.${exportExtension(encoder)}`;
    }
    return outputName(tracks[0]?.fileName ?? "audio", encoder);
  }

  function lockPicker(): boolean {
    if (lockedRef.current) return false;
    lockedRef.current = true;
    setLocked(true);
    return true;
  }

  function unlockPicker() {
    lockedRef.current = false;
    setLocked(false);
  }

  async function choose(kind: "files" | "folder") {
    if (!lockPicker()) return;
    setError("");
    let handoff = false;
    try {
      if (nativeAudioPicker()) {
        setPhase("reading");
        setProgress(kind === "folder" ? "Reading folder…" : "Reading files…");
      }
      const native = await pickNativeAudio(kind, threads, (done, total) => {
        setPhase("reading");
        setProgress(`Reading ${done} of ${total}`);
      });
      if (native === "cancelled") {
        setPhase("pick");
        setProgress("");
        return;
      }
      if (native) {
        setPhase("reading");
        setProgress(kind === "folder" ? "Reading folder…" : "Reading files…");
        if (native.length === 0) {
          setTracks([]);
          setPhase("bad");
          setError(
            kind === "folder"
              ? "That folder has no audio files. [0]"
              : "No audio files selected. [0]",
          );
          return;
        }
        await ingest(native, true);
        return;
      }
      handoff = true;
      unlockPicker();
      setPhase("pick");
      setProgress("");
      if (kind === "folder") folderRef.current?.click();
      else fileRef.current?.click();
    } catch {
      setTracks([]);
      setPhase("bad");
      setError("Could not open the file picker. [0]");
    } finally {
      if (!handoff) unlockPicker();
    }
  }

  async function ingest(files: File[], alreadyLocked = false) {
    if (!alreadyLocked && !lockPicker()) return;
    setError("");
    const chosen = files.filter((file) => file.size > 0);
    if (chosen.length === 0) {
      if (!alreadyLocked) unlockPicker();
      return;
    }
    const compatible = chosen.filter(isCompatibleFile);
    if (compatible.length === 0) {
      setTracks([]);
      setPhase("bad");
      setError("Invalid file format. [0]");
      if (!alreadyLocked) unlockPicker();
      return;
    }
    setPhase("reading");
    setReadPeak(0);
    let done = 0;
    let active = 0;
    let peak = 0;
    try {
      const results = await mapPool(compatible, threads, async (file, index) => {
        active += 1;
        peak = Math.max(peak, active);
        setReadPeak(peak);
        setProgress(
          `Reading ${done} of ${compatible.length}${active > 1 ? `, ${active} at a time` : ""}`,
        );
        try {
          const track = await loadTrackInfo(file);
          if (!Number.isFinite(track.duration) || track.duration <= 0) throw new Error("duration");
          return {
            id: `${file.name}:${file.size}:${file.lastModified}:${index}`,
            file,
            fileName: track.fileName,
            bytes: track.bytes,
            duration: track.duration,
            sampleRate: track.sampleRate,
            channels: track.channels,
            format: track.format,
            bitrateKbps: track.bitrateKbps,
            tags: track.tags,
            status: "ready" as const,
          };
        } catch {
          return null;
        } finally {
          active -= 1;
          done += 1;
          setProgress(
            `Reading ${done} of ${compatible.length}${active > 1 ? `, ${active} at a time` : ""}`,
          );
        }
      });
      const loaded: BatchItem[] = [];
      for (const item of results) {
        if (item) loaded.push(item);
      }
      const skipped = compatible.length - loaded.length;
      if (loaded.length === 0) {
        setTracks([]);
        setProgress("");
        setPhase("bad");
        setError("The app could not decode these files. Try WAV, MP3, FLAC, Ogg, or M4A. [2]");
        return;
      }
      setTracks(loaded);
      setPlace(loaded.length > 1 ? "imbalanced.zip" : outputName(loaded[0].fileName, settings.encoder));
      setAsZip(loaded.length > 1);
      setQualityId("most");
      setProgress("");
      setLive({ done: 0, active: 0, peak: 0 });
      setError(
        skipped > 0
          ? `Skipped ${skipped} file${skipped === 1 ? "" : "s"} that could not be read. [2]`
          : "",
      );
      setPhase("review");
    } finally {
      if (!alreadyLocked) unlockPicker();
    }
  }

  function reset() {
    cancelRef.current = true;
    poolRef.current?.terminate();
    setPhase("pick");
    setTracks([]);
    setError("");
    setPlace("");
    setSavedAs("");
    setSavedBytes(0);
    setSavedWhere("");
    setLogWhere("");
    setProgress("");
    setLive({ done: 0, active: 0, peak: 0 });
  }

  function mark(index: number, status: RowStatus) {
    setTracks((rows) => rows.map((row, i) => (i === index ? { ...row, status } : row)));
  }

  function bump(deltaActive: number, deltaDone: number) {
    setLive((current) => {
      const active = Math.max(0, current.active + deltaActive);
      return {
        active,
        done: current.done + deltaDone,
        peak: Math.max(current.peak, active),
      };
    });
  }

  function cancel() {
    cancelRef.current = true;
    poolRef.current?.terminate();
  }

  async function confirm() {
    if (tracks.length === 0 || phase === "working") return;
    const zip = tracks.length > 1 && asZip;
    const algorithm = clampEncoder(settings.encoder);
    const label = fileLabel(place, zip, algorithm);
    const pieces = pieceKiB;
    const songCount = tracks.length;
    cancelRef.current = false;
    startedRef.current = performance.now();
    setElapsedMs(0);
    setComparison([]);
    await prepareExportNotice();
    setError("");
    setLive({ done: 0, active: 0, peak: 0 });
    setTracks((rows) => rows.map((row) => ({ ...row, status: "queued" })));
    setProgress("");
    setPhase("working");
    let log: Awaited<ReturnType<typeof openSessionLog>> | null = null;
    let pool: EncodePool | null = null;
    const workers = true;
    let failed = 0;
    let firstError = "";
    let totalBytes = 0;
    let saved: SaveResult = { how: "download", location: "" };
    try {
      log = await openSessionLog([
        `songs=${songCount}`,
        `kbps=${quality.kbps}`,
        `rate=${quality.sampleRate}`,
        `channels=${quality.channels}`,
        `encoder=${algorithm}`,
        `pieces=${pieces}KB`,
        `zip=${zip}`,
        `stream=${canStreamExport()}`,
      ]);
      setLogWhere(log.where);
      const session = log;
      const { createEncodePool } = await import("@/lib/encode-pool");
      pool = createEncodePool(threads);
      poolRef.current = pool;

      const produce = async (
        track: (typeof tracks)[number],
        index: number,
      ): Promise<{ name: string; data: Uint8Array } | null> => {
        if (cancelRef.current) throw new Error("cancelled");
        try {
          if (algorithm === "lame" && matchesSelectedQuality(track, quality)) {
            const original = new Uint8Array(await track.file.arrayBuffer());
            mark(index, "kept");
            bump(0, 1);
            await session.line(`kept ${index + 1}/${songCount} ${track.fileName} ${original.length} bytes`);
            return { name: outputName(track.fileName, algorithm), data: original };
          }
          mark(index, "working");
          bump(1, 0);
          let mp3: Uint8Array;
          try {
            const loaded = await loadTrack(track.file);
            const pcm = await renderPcm(loaded, quality);
            if (workers && pool) {
              try {
                mp3 = await pool.encode(
                  pcm.left,
                  pcm.right,
                  quality.channels,
                  quality.sampleRate,
                  quality.kbps,
                  algorithm,
                  track.tags,
                );
              } catch (error) {
                if (cancelRef.current) throw error;
                // One failed worker used to turn the rest of the batch onto the UI
                // thread. FLAC's encode does not yield, so that made the batch one song at a time.
                await session.line(
                  `worker failed ${index + 1}/${songCount} ${track.fileName} ${describeError(error)}`,
                );
                mp3 = await encodeFormat(
                  algorithm,
                  pcm.left,
                  pcm.right,
                  quality.sampleRate,
                  quality.kbps,
                  track.tags,
                );
              }
            } else {
              mp3 = await encodeFormat(
                algorithm,
                pcm.left,
                pcm.right,
                quality.sampleRate,
                quality.kbps,
                track.tags,
              );
            }
            if (algorithm === "lame") mp3 = applyTags(mp3, loaded.tagBytes);
          } finally {
            bump(-1, 1);
          }
          mark(index, "done");
          await session.line(`ok ${index + 1}/${songCount} ${track.fileName} ${mp3.length} bytes`);
          return { name: outputName(track.fileName, algorithm), data: mp3 };
        } catch (error) {
          if (cancelRef.current || (error instanceof Error && error.message === "cancelled")) {
            throw error;
          }
          failed += 1;
          if (!firstError) firstError = describeError(error);
          mark(index, "error");
          await session.line(`fail ${index + 1}/${songCount} ${track.fileName} ${describeError(error)}`);
          return null;
        }
      };

      if (settings.compare && tracks[0]) {
        const sample = await loadTrack(tracks[0].file);
        const pcm = await renderPcm(sample, quality);
        const rows = await compareFormats(pcm.left, pcm.right, quality.sampleRate, quality.kbps);
        setComparison(rows);
        await session.line(`compare ${tracks[0].fileName}`);
        for (const row of rows) {
          await session.line(`compare ${row.label} ${row.ms}ms ${row.bytes} bytes`);
        }
      }

      const stream = canStreamExport();
      if (stream) {
        if (zip) {
          const device = await openDeviceWriter(label, pieces);
          if (!device) throw new Error("could not open the export file");
          const zipStarted = performance.now();
          let zipBytes = 0;
          let zipShown = 0;
          setProgress("Writing zip");
          const archive = createStoredZip(async (chunk) => {
            await device.write(chunk);
            zipBytes += chunk.length;
            if (zipBytes - zipShown >= 8 * 1024 * 1024) {
              zipShown = zipBytes;
              setProgress(`Writing zip ${formatBytes(zipBytes)}`);
            }
          });
          const writes: Promise<void>[] = [];
          const remember = (job: Promise<void>) => {
            const tracked = job.finally(() => {
              const at = writes.indexOf(tracked);
              if (at >= 0) writes.splice(at, 1);
            });
            writes.push(tracked);
            return tracked;
          };
          try {
            await mapPool(tracks, threads, async (track, index) => {
              const made = await produce(track, index);
              if (!made) return;
              // Keep the zip write off the encode slot, but only a few songs ahead,
              // so a large FLAC batch is not held in memory all at once.
              const bytes = made.data.byteLength;
              remember(
                archive.add(made.name, made.data).then(() => {
                  totalBytes += bytes;
                }),
              );
              if (writes.length > threads) await Promise.race(writes);
            });
            await Promise.all(writes);
            if (cancelRef.current) throw new Error("cancelled");
          } finally {
            await archive.close();
            await device.flush();
            await session.line(
              `zip bytes=${zipBytes} ms=${Math.round(performance.now() - zipStarted)}`,
            );
          }
          saved = { how: "saved", location: ANDROID_SAVE_LOCATION };
        } else {
          await mapPool(tracks, threads, async (track, index) => {
            const made = await produce(track, index);
            if (!made) return;
            const device = await openDeviceWriter(made.name, pieces);
            if (!device) throw new Error(`could not open ${made.name}`);
            await device.write(made.data);
            await device.flush();
            totalBytes += made.data.byteLength;
          });
          if (cancelRef.current) throw new Error("cancelled");
          saved = { how: "saved", location: ANDROID_SAVE_LOCATION };
        }
      } else {
        const encoded: { name: string; data: Uint8Array }[] = [];
        await mapPool(tracks, threads, async (track, index) => {
          const made = await produce(track, index);
          if (made) encoded.push(made);
        });
        if (cancelRef.current) throw new Error("cancelled");
        if (encoded.length === 0) throw new Error(firstError || "no songs were written");
        if (zip) {
          const archive = zipStored(encoded);
          saved = await saveBlob(archive, label, pieces);
          totalBytes = archive.size;
        } else {
          for (const part of encoded) {
            totalBytes += part.data.byteLength;
            saved = await saveBlob(audioBlob(part.data, "audio/mpeg"), part.name, pieces);
          }
        }
      }

      const elapsed = Math.round(performance.now() - startedRef.current);
      setElapsedMs(elapsed);
      await session.line(
        `finished ok=${songCount - failed} fail=${failed} bytes=${totalBytes} elapsed=${formatElapsed(elapsed)} elapsedMs=${elapsed}`,
      );
      if (totalBytes === 0) {
        setPhase("review");
        setError(
          `${failed} of ${songCount} songs failed. ${firstError} Log: ${session.where} [3]`,
        );
        return;
      }
      setSavedHow(saved.how);
      setSavedWhere(saved.location);
      setSavedBytes(totalBytes);
      setSavedAs(label);
      setProgress("");
      setPhase("done");
      if (failed > 0) {
        setError(`${failed} of ${songCount} songs failed. ${firstError} Log: ${session.where} [3]`);
      }
      void notifyExportFinished(songCount - failed, label);
    } catch (error) {
      const cancelled =
        cancelRef.current || (error instanceof Error && error.message === "cancelled");
      setProgress("");
      if (!cancelled) {
        const detail = describeError(error);
        await log?.line(`batch failed ${detail}`);
        setError(`Could not write the file. ${detail} Log: ${log?.where ?? "unavailable"} [3]`);
        setPhase("review");
      } else {
        setTracks((rows) => rows.map((row) => ({ ...row, status: "ready" })));
        setPhase("review");
      }
    } finally {
      await log?.finish();
      pool?.terminate();
      poolRef.current = null;
    }
  }

  return (
    <main
      className="min-h-screen bg-bg text-ink"
      data-phase={phase}
      data-peak={live.peak}
      data-read-peak={readPeak}
      data-threads={threads}
    >
      <div className="mx-auto flex min-h-screen w-full max-w-2xl flex-col px-4 py-6 sm:px-6 sm:py-10">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-accent-soft">
              <AudioLines className="size-4" />
              On this device
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">{APP_TITLE}</h1>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted">
              Compress WAV, MP3, FLAC, Ogg, and M4A to MP3. Several songs encode at the same time.
              Nothing is uploaded.
            </p>
          </div>
          <button
            type="button"
            aria-label="Settings"
            onClick={() => setSettingsOpen(true)}
            className="grid size-11 shrink-0 place-items-center rounded-control bg-surface text-ink ring-1 ring-line"
          >
            <Settings className="size-5 text-accent-soft" />
          </button>
        </header>

        <div className="mt-8 flex flex-1 flex-col">
          {phase === "pick" || phase === "bad" || phase === "reading" ? (
            <section className="rounded-card bg-surface p-4 ring-1 ring-line sm:p-6">
              <label
                onClick={(event) => {
                  if (lockedRef.current) event.preventDefault();
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (!lockedRef.current) setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragOver(false);
                  if (lockedRef.current) return;
                  const dropped = event.dataTransfer.files;
                  if (dropped.length) void ingest([...dropped]);
                }}
                className={
                  "flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-control border-2 border-dashed px-6 py-10 text-center transition-colors " +
                  (dragOver ? "border-accent bg-bg" : "border-line bg-bg")
                }
              >
                <FileAudio className="mb-4 size-8 text-accent-soft" />
                <span className="text-lg font-semibold">Drop audio files</span>
                <span className="mt-2 max-w-xs text-sm leading-relaxed text-muted">
                  One track, several tracks, or a folder. They are read locally.
                </span>
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept="audio/*,.wav,.mp3,.flac,.ogg,.oga,.opus,.m4a,.aac,.aiff,.aif,.webm,.caf"
                  className="sr-only"
                  onChange={(event) => {
                    const picked = event.target.files;
                    if (!lockedRef.current && picked?.length) void ingest([...picked]);
                    event.target.value = "";
                  }}
                />
              </label>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void choose("files")}
                  disabled={locked || phase === "reading"}
                  className="h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-accent-ink disabled:opacity-50"
                >
                  Choose files
                </button>
                <button
                  type="button"
                  onClick={() => void choose("folder")}
                  disabled={locked || phase === "reading"}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-control bg-bg text-sm font-semibold ring-1 ring-line disabled:opacity-50"
                >
                  <FolderOpen className="size-4" />
                  Choose folder
                </button>
                <input
                  ref={folderRef}
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    const picked = event.target.files;
                    if (!lockedRef.current && picked?.length) void ingest([...picked]);
                    event.target.value = "";
                  }}
                  {...{ webkitdirectory: "", directory: "" }}
                />
              </div>
              <button
                type="button"
                onClick={() => void ingest(makeSampleSet())}
                disabled={locked || phase === "reading"}
                className="mt-3 h-11 w-full rounded-control text-sm font-semibold text-muted disabled:opacity-50"
              >
                Load 3 sample tracks
              </button>
              {phase === "reading" ? (
                <p className="mt-4 text-center text-sm text-muted" aria-live="polite">
                  {progress || "Reading audio and tags…"}
                </p>
              ) : null}
              {phase === "bad" ? (
                <p className="mt-4 rounded-control bg-bg px-4 py-3 text-sm text-warn" role="alert">
                  {error}
                </p>
              ) : null}
            </section>
          ) : null}

          {tracks.length > 0 && (phase === "review" || phase === "working") ? (
            <div className="flex flex-col gap-4">
              <article className="rounded-card bg-surface p-5 ring-1 ring-line">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {tracks.length === 1 ? "Loaded" : `${tracks.length} files`}
                </p>
                <h2 className="mt-2 truncate text-2xl font-semibold">
                  {tracks.length === 1
                    ? tracks[0].tags.title || tracks[0].fileName
                    : `${formatBytes(sourceBytes)} total`}
                </h2>
                {tracks.length === 1 ? (
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div className="min-w-0">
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
                        {(tracks[0].sampleRate / 1000).toFixed(1)} kHz ·{" "}
                        {tracks[0].channels === 1 ? "mono" : "stereo"}
                      </dd>
                    </div>
                    {tracks[0].tags.artist ? (
                      <div className="min-w-0">
                        <dt className="text-muted">Artist</dt>
                        <dd className="truncate font-medium">{tracks[0].tags.artist}</dd>
                      </div>
                    ) : null}
                    {tracks[0].tags.album ? (
                      <div className="min-w-0">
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
                  <ul className="mt-4 max-h-60 overflow-y-auto text-sm">
                    {tracks.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 border-b border-line py-2"
                      >
                        <span className="min-w-0 truncate font-medium">
                          {item.tags.title || item.fileName}
                        </span>
                        <span className="shrink-0 text-muted">
                          {phase === "working"
                            ? STATUS_LABEL[item.status]
                            : `${formatDuration(item.duration)} · ${formatBytes(item.bytes)}${
                                matchesSelectedQuality(item, quality) ? " · already this quality" : ""
                              }`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="rounded-card bg-surface p-5 ring-1 ring-line">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-lg font-semibold">Quality</h3>
                  <p className="text-sm font-semibold text-good">
                    {savedRatio > 2 ? `about ${savedRatio}% smaller` : "already compact"}
                  </p>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  About {formatBytes(estimate)} · {quality.kbps} kbps stereo MP3 at{" "}
                  {quality.sampleRate / 1000} kHz. An MP3 is copied unchanged when its bitrate,
                  sample rate, and channel count already match.
                </p>
                <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Quality">
                  {QUALITIES.map((item) => {
                    const active = item.id === quality.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={phase === "working"}
                        onClick={() => setQualityId(item.id)}
                        className={
                          "min-h-11 rounded-control px-4 py-3 text-left ring-1 transition-colors disabled:opacity-60 " +
                          (active
                            ? "bg-accent text-accent-ink ring-accent"
                            : "bg-bg text-ink ring-line")
                        }
                      >
                        <span className="block text-sm font-semibold">{item.label}</span>
                        <span
                          className={
                            "mt-0.5 block text-sm " + (active ? "text-accent-ink" : "text-muted")
                          }
                        >
                          {item.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </article>

              <article className="rounded-card bg-surface p-5 ring-1 ring-line">
                <label className="block text-sm font-semibold" htmlFor="place">
                  File name
                  <input
                    id="place"
                    value={place}
                    disabled={phase === "working"}
                    onChange={(event) => setPlace(event.target.value)}
                    className="mt-2 h-11 w-full rounded-control bg-bg px-3 text-sm font-medium ring-1 ring-line outline-none disabled:opacity-60"
                  />
                </label>
                {tracks.length > 1 ? (
                  <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-semibold">
                    <input
                      type="checkbox"
                      checked={asZip}
                      disabled={phase === "working"}
                      onChange={(event) => {
                        const next = event.target.checked;
                        setAsZip(next);
                        setPlace(next ? "imbalanced.zip" : outputName(tracks[0].fileName, settings.encoder));
                      }}
                      className="size-5"
                    />
                    Save as one zip
                  </label>
                ) : null}
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Using {threads} of {cores} {cores === 1 ? "core" : "cores"}. Each thread
                  compresses one song at a time.
                  {tracks.length > 1 && !asZip
                    ? " A zip is the reliable way to keep every song. Separate downloads are sometimes blocked."
                    : ""}
                </p>
              </article>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={phase === "working" ? cancel : reset}
                  className="h-11 flex-1 rounded-control bg-surface text-sm font-semibold ring-1 ring-line"
                >
                  {phase === "working" ? "Cancel" : "Start over"}
                </button>
                <button
                  type="button"
                  onClick={() => void confirm()}
                  disabled={phase === "working"}
                  className="h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-accent-ink disabled:opacity-60"
                >
                  {phase === "working"
                    ? live.done < tracks.length
                      ? `Encoding ${live.done} of ${tracks.length}`
                      : "Writing zip"
                    : "Compress and save"}
                </button>
              </div>
              {phase === "working" ? (
                <p className="text-sm text-muted" aria-live="polite">
                  {live.done < tracks.length
                    ? `Encoded ${live.done} of ${tracks.length}${live.active > 0 ? ` · ${live.active} at once` : ""}`
                    : progress || "Writing zip"}{" "}
                  · {formatElapsed(elapsedMs)}
                </p>
              ) : null}
              {comparison.length > 0 ? (
                <ul className="text-sm leading-relaxed text-muted">
                  {comparison.map((row) => (
                    <li key={row.id}>
                      {row.label}: {row.ms} ms · {formatBytes(row.bytes)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {error ? (
                <p className="text-sm text-warn" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          ) : null}

          {phase === "done" && tracks.length > 0 ? (
            <section className="rounded-card bg-surface p-5 ring-1 ring-line">
              <span className="grid size-12 place-items-center rounded-full bg-good text-bg">
                <Check className="size-6" strokeWidth={2.5} />
              </span>
              <h2 className="mt-3 text-2xl font-semibold">Exported</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {savedHow === "saved" ? `Saved to ${savedWhere}` : "Download started"}: {savedAs} ·{" "}
                {formatBytes(savedBytes)}
                {logWhere ? ` · Log: ${logWhere}` : ""}
                {elapsedMs > 0 ? ` · Took ${formatElapsed(elapsedMs)}` : ""}
                {savedBytes < sourceBytes
                  ? ` · ${Math.round((1 - savedBytes / sourceBytes) * 100)}% smaller than the original (${formatBytes(sourceBytes)})`
                  : " · This preset is not smaller than the files you loaded. Pick a lower quality."}
              </p>
              <button
                type="button"
                onClick={reset}
                className="mt-4 inline-flex h-11 items-center gap-2 rounded-control bg-accent px-5 text-sm font-semibold text-accent-ink"
              >
                <RotateCcw className="size-4" />
                Compress more files
              </button>
            </section>
          ) : null}
        </div>
      </div>

      {settingsOpen ? (
        <div
          className="fixed inset-0 z-20 flex items-end justify-center bg-overlay p-3 sm:items-center"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-card bg-surface p-5 ring-1 ring-line"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="settings-title" className="text-lg font-semibold">
              Settings
            </h2>
            <fieldset className="mt-5">
              <legend className="text-sm font-semibold">Theme</legend>
              <label className="mt-2 flex min-h-11 items-center gap-3 rounded-control bg-bg px-3 ring-1 ring-accent">
                <input type="radio" name="theme" checked readOnly />
                <span>
                  <span className="block text-sm font-semibold">{THEME_LABEL}</span>
                  <span className="block text-sm text-muted">
                    Soft purple. The only theme for now.
                  </span>
                </span>
              </label>
            </fieldset>
            <div className="mt-5">
              <p className="text-sm font-semibold">Appearance</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(["dark", "light"] as ColorMode[]).map((mode) => {
                  const active = settings.mode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSettings((current) => ({ ...current, mode }))}
                      className={
                        "h-11 rounded-control text-sm font-semibold capitalize " +
                        (active ? "bg-accent text-accent-ink" : "bg-bg text-ink ring-1 ring-line")
                      }
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>
            <fieldset className="mt-5">
              <legend className="text-sm font-semibold">Encoder</legend>
              {ENCODERS.map((encoder) => {
                const active = settings.encoder === encoder.id;
                return (
                  <label
                    key={encoder.id}
                    className={
                      "mt-2 flex min-h-11 items-center gap-3 rounded-control px-3 ring-1 " +
                      (active ? "bg-bg ring-accent" : "bg-bg ring-line")
                    }
                  >
                    <input
                      type="radio"
                      name="encoder"
                      checked={active}
                      onChange={() => {
                        const next = clampEncoder(encoder.id);
                        setSettings((current) => ({ ...current, encoder: next }));
                        setPlace((current) =>
                          current.toLowerCase().endsWith(".zip")
                            ? current
                            : current.replace(
                                /\.imbalanced\.(mp3|opus|flac)$/i,
                                `.imbalanced.${exportExtension(next)}`,
                              ),
                        );
                      }}
                    />
                    <span>
                      <span className="block text-sm font-semibold">{encoder.label}</span>
                      <span className="block text-sm text-muted">{encoder.hint}</span>
                    </span>
                  </label>
                );
              })}
              <label className="mt-3 flex min-h-11 items-center gap-3 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={settings.compare}
                  onChange={(event) =>
                    setSettings((current) => ({ ...current, compare: event.target.checked }))
                  }
                  className="size-5"
                />
                Compare LAME, Opus, and FLAC on the first song
              </label>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                When this is on, the first song is encoded three ways before the batch. Time and
                size are written to the log. The export still uses the format selected above.
              </p>
            </fieldset>
            <label className="mt-5 block text-sm font-semibold" htmlFor="threads">
              Compression threads
              <input
                id="threads"
                type="range"
                min={1}
                max={cores}
                step={1}
                value={threads}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    threads: clampThreads(Number(event.target.value), cores),
                  }))
                }
                className="mt-3 w-full"
              />
            </label>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {threads} of {cores} {cores === 1 ? "core" : "cores"}. The default leaves two cores
              free (8 cores start at 6, 2 cores start at 1). Each thread reads or compresses one
              song at a time. You can still use every core.
            </p>
            <label className="mt-5 block text-sm font-semibold" htmlFor="piece-size">
              Android save piece size
              <input
                id="piece-size"
                type="range"
                min={PIECE_MIN_KIB}
                max={PIECE_MAX_KIB}
                step={PIECE_STEP_KIB}
                value={pieceKiB}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    pieceKiB: clampPieceKiB(Number(event.target.value)),
                  }))
                }
                className="mt-3 w-full"
              />
            </label>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {pieceKiB} KB. The file is written in pieces so a large zip is not one string.
              {PIECE_DEFAULT_KIB} KB is the default. The range is {PIECE_MIN_KIB}–{PIECE_MAX_KIB} KB.
              On a 57-song batch, 64 KB was the slowest and {PIECE_MAX_KIB} KB was the fastest, with the same files.
            </p>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="mt-5 h-11 w-full rounded-control bg-accent text-sm font-semibold text-accent-ink"
            >
              Done
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
