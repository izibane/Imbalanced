<div align="center">

# 💜 Imbalanced

**Batch audio encoding, zipping, and streaming.**

[![Encoder](https://img.shields.io/badge/encoders-LAME%20%7C%20Opus%20%7C%20FLAC-7c3aed?style=for-the-badge)](#encoders)
[![Pipeline](https://img.shields.io/badge/output-zip%20%2B%20stream-5b21b6?style=for-the-badge)](#how-it-works)
[![Status](https://img.shields.io/badge/status-active%20dev-a855f7?style=for-the-badge)](#known-quirks--benchmarks)

</div>

> Built for mixed audio folders—`.wav`, `.mp3`, `.flac`, sessions, and rough rips—where you want control over the size and quality of your audio.

---

## Why Imbalanced Exists

Converting dozens of tracks by hand gets old fast, especially when half the folder is already `.mp3` and the rest is uncompressed `.wav` or `.flac`. **Imbalanced** runs a batch job over your set, logs every track's outcome and byte size, packs the result into a zip when enabled, and streams it out while tracking total elapsed time.

## What It Does

* **Multi-encoder batching:** Switch between **LAME**, **Opus**, and **FLAC** from the same run configuration.
* **Mixed-format input:** Handles `.wav`, `.mp3`, and `.flac` tracks in a single pass with per-file `ok` / `kept` accounting.
* **Smart passthrough on LAME:** Keeps eligible already-encoded files (`kept`) instead of blindly re-encoding everything, while still reporting final byte counts.
* **Concurrent workers:** Processes tracks in parallel so batches don't crawl one song at a time.
* **Configurable piece sizing:** Tune chunk/piece sizes (`64KB`, `256KB`, `2048KB`) for zipping and streaming overhead.
* **Zip + stream pipeline:** Bundles outputs with `zip=true` and `stream=true` for transfers and downloads.
* **Structured UTC logs:** Writes timestamped run headers, per-track sizes, optional `compare` benchmarks, and a final `finished ok=... fail=... bytes=... elapsedMs=...` summary.

## Encoders

| Encoder | Best For | What Shows Up in Logs |
| :--- | :--- | :--- |
| **LAME** | Compatibility & passthrough | Mix of `kept` and `ok` entries; optional `compare` timing block |
| **Opus** | Fast lossy batches | All-`ok` runs with tight size parity against LAME in testing |
| **FLAC** | Lossless archival (when size isn't the blocker) | All-`ok` runs; multithreaded encoding with larger archive payloads |

## How It Works

1. **Header & config snapshot:** Logs song count, target `kbps`, sample `rate`, `channels`, `encoder`, `pieces`, `zip`, and `stream`.
2. **Parallel track pass:** Encodes or keeps each item (`n/total`) and records its byte size.
3. **Archive & stream tail:** Compiles the zip and drains the stream before emitting the final `finished` line.

## Known Quirks & Benchmarks

From a 57-track test set (`kbps=320`, `rate=44100`, `channels=2`, `zip=true`, `stream=true`):

* **Piece size affects LAME overhead, not bytes:** `64KB`, `256KB`, and `2048KB` all produced identical byte totals (`620,038,636` bytes), with `64KB` taking the longest (`1:55`) and `2048KB` shaving a few seconds off `256KB`.
* **FLAC multithreading sped up encoding, not the tail:** Encoding 57 tracks dropped to ~17.6s at `2048KB`, though final zip/stream compilation can still dominate total runtime on ~1.4 GiB payloads.
* **Config echo stays intact:** Headers still print `kbps=320` even on `encoder=flac` runs.

## Roadmap / Notes

* Add exact CLI examples, install steps, and `zip=false` / local-only flags once finalized in the repo.
* Surface archive/stream sub-timers in logs so tail stalls are obvious at a glance.

---

<div align="center">
<sub>💜 Purple-tinted docs for a pragmatic audio pipeline.</sub>
</div>
