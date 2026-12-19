# Imbalanced

Offline audio compressor. It decodes songs on the device and writes MP3s. There is no account, no upload, and no database.

The same interface runs in a browser, as a Linux AppImage, as a Windows executable (shipped in a zip), and as an Android APK when that package is built.

## What it can do

- Open one audio file, several files, or a folder of files.
- Compress more than one song at the same time. Each worker thread encodes one song. The Settings control is how many of those threads run, from 1 up to the number of cores the device reports (`navigator.hardwareConcurrency`, capped at 32). The default is two cores below that count, and at least one: 2 cores use 1 thread, 8 cores use 6. Songs beyond that wait in a queue. A thread count you already saved is kept.
- Decode files the platform Web Audio decoder accepts. The picker accepts WAV, MP3, FLAC, Ogg, Opus, M4A, AAC, AIFF, WebM, and CAF. WAV and MP3 are the formats that decode reliably. The others succeed only when that platform's decoder supports them. Android follows the system WebView, which does not support every format Chromium does.
- Change the export quality. LAME and Opus are stereo. LAME is 44.1 kHz. Opus is resampled to 48 kHz. The bitrate presets are:

  | Preset                 | Bitrate  |
  | ---------------------- | -------- |
  | Highest quality        | 320 kbps |
  | Best quality           | 256 kbps |
  | Most quality (default) | 192 kbps |
  | Smaller size           | 128 kbps |
  | Smallest size          | 96 kbps  |

  320 kb/s is the highest LAME MP3 preset. There is no 392 kb/s setting. An MP3 is copied unchanged when its bitrate, sample rate, and channel count already match the preset. A constant-bitrate file uses the frame bitrate. A variable-bitrate file uses the Xing average when that header has a byte count, and is encoded when the byte count is missing. WAV, FLAC, M4A, and other formats are always encoded. The app says so before you export.

- Export one MP3 per song, or one `.zip` containing those MP3s. The zip stores the MP3 bytes as they are (compression method 0 in both the local and central headers) so Windows Explorer can extract it. It does not deflate them again, so the archive is about the sum of the MP3 sizes plus a small header. Separate downloads are sometimes blocked by the browser; the zip is the reliable batch export.
- Keep the source tags on the exported MP3. An existing ID3v2 block, including artwork and frames the app does not display, is copied as-is. WAV (`INFO`), FLAC, Ogg, M4A, and ID3v1 tags are turned into an ID3v2.3 tag (title, artist, album artist, album, year, track, genre) when the source has no ID3v2 block. The list still shows title, artist, album, and year when those were found.
- Remember settings on this device (local storage): the Iris theme (the only theme), dark or light mode, the thread count, the Android save piece size, and the encoder. The encoder menu has LAME, the encoder the app uses now, and is there so another algorithm can be added later.
- Write a log for each export, named `imbalance-<UTC>.log` (for example `imbalance-20261218T224912Z.log`). On Android and on the desktop app it is in Documents/Imbalanced, next to the songs, and lines are written as the batch runs. In a browser the same file downloads when the export ends. A song that fails is recorded with the error, and the songs that already finished stay in the export. On Android and the desktop app a zip is written as each song finishes, so a long batch is not held in memory until the end.
- Tell you when an export finishes. One notification is posted after the files are saved, including a zip of several songs. Cancelling or a failed write does not notify. Android posts a system notification (Android 13 and newer ask for notification permission when compression starts). Windows and Linux use the desktop notification service. Linux needs a notification daemon such as the one that ships with the desktop; without it the file is still saved and no notification appears. Closing the desktop window quits the app, so a minimized or unfocused window can notify, and a closed window cannot. If Android freezes or kills the app before the save finishes, it cannot post the notification either.

Sample tracks in the picker are generated tones. They are there so a batch can be tried without your own files.

## What it does not do

- No sign-in, accounts, or cloud library.
- No Postgres, Neon, or app migrations. `npm run build` does not run a database migrator.
- It is not a hosted product. Packaging targets are the desktop binaries and the Android APK.

The repository still contains the sandbox preview wiring (`npm run dev` on port 8080, and the Vite build preset the preview server expects). That wiring is how the browser UI is checked here. It is not a deploy. `.grok/` (agent skills, references, and `app-env.json`) is not part of the app and is not in this repository. With that file absent, sign-in stays off.

## Run it from source

Node.js 24.

```sh
npm ci
npm run dev
```

Then open the app in a browser. Encoding uses the Web Audio API and a small MP3 encoder (`@breezystack/lamejs`). Nothing is sent to a server.

Checks:

```sh
npm test
npm run lint
npm run typecheck
npm run build
npm run build:shell
```

`build:shell` writes the static files in `dist-shell/` that the desktop and Android shells load.

## Desktop

The desktop app is a Rust shell (Tauri). It uses the system web view: WebView2 on Windows, WebKitGTK on Linux. Chromium is not bundled.

Linux AppImage:

```sh
npm run desktop:linux
```

Needs Rust, GTK 3, and WebKitGTK 4.1. The AppImage is under `src-tauri/target/release/bundle/appimage/`. Mark it executable and run it. It still needs FUSE (`libfuse.so.2`) to mount.

Windows:

```sh
npm run desktop:win
```

This builds `src-tauri/target/release/imbalanced.exe`. Windows 10 and 11 need the WebView2 runtime, which current Windows already includes. The release workflow zips that executable.

Exports and logs go to Documents/Imbalanced. A finished export posts a desktop notification through the Rust shell.

## Formats

Settings chooses the export format: LAME (MP3), Opus, or FLAC. LAME and Opus use the selected bitrate. FLAC is lossless at compression level 5, so the bitrate does not change the audio. Opus keeps title, artist, and album. FLAC export does not copy tags. MP3 still copies the source ID3 tag.

Turn on “Compare LAME, Opus, and FLAC on the first song” to encode that song three ways before the batch. The log records each format’s time and size. The saved files still use the selected format.

The interface shows how long the compression has been running. When it finishes, the log line includes `elapsed` and `elapsedMs`.

`server/` and `migrations/auth/` are not in that download. They stay in the repository because the preview build and the tests read them: `vite.config.ts` points Nitro at `server/`, and the migration tests require `migrations/auth/0001_auth.sql` to be present and unused. The app does not apply that schema.

## Publish a release

Releases are not created from pull requests. To publish one yourself, merge to `main`, then in GitHub open **Actions → Release → Run workflow** and choose `main`. Starting the workflow moves the patch version forward (`0.1.1` becomes `0.1.2`) and commits that on the branch, then builds that commit. If the new tag is already published, it keeps incrementing until the tag is free. The release uploads a Windows zip and a debug-signed Android APK, tagged `v<version>`. The Linux AppImage is a separate workflow, **Actions → Linux AppImage**, and is not part of the release. The release notes are the commits since the previous `v*` tag, one per line: commit message, author, and commit id. Merge commits are left out.

## Android

Needs JDK 21, Android SDK platform 36, build-tools 36, and platform-tools. `ANDROID_HOME` must point at the SDK. Capacitor 8 is what this repo uses.

```sh
npm run build:shell
npx cap sync android
cd android && ./gradlew assembleDebug
```

The APK is `android/app/build/outputs/apk/debug/app-debug.apk`. It is debug-signed so it can be installed without a release keystore in the repository. `versionName` is the `version` in `package.json`. `versionCode` is `major × 1000000 + minor × 1000 + patch`, so `0.1.3` is version code `1003`. There is no Android emulator in this environment, so the APK was checked as a package (application id `app.imbalanced.compressor`, min SDK 24, target SDK 36) and was not installed on a device. On Android the export is written to `Documents/Imbalanced` in pieces. Settings chooses the piece size from 64 KB to 2048 KB, in steps of 64 KB, and the choice is kept on the device. The default is 256 KB. The cap stays at 2048 KB so one piece cannot become the single ~140 MB string that ran the WebView out of memory. The share sheet does not open. A blob download from the WebView does not reach the system download manager.

On Android, Choose files opens the system document picker with multiple selection, and Choose folder opens the system folder picker. Audio files in subfolders are included. Choose files and Choose folder stay disabled until that read finishes, so the same folder cannot be started twice. The WebView file input cannot select a folder reliably, so the Android app does not use it. The list reads length from MP3, WAV, FLAC, and M4A headers, several songs at once, using the same thread count as compression. Other formats are decoded to learn the length, also several at a time. Desktop and browser builds still use the page's file and folder inputs.

## Contributing

Contributions are welcome. Bug fixes, format notes, and packaging fixes are all useful.

Please keep exported audio stable. Encoding goes through `src/lib/mp3-encode.ts`. The bitrate, sample rate, and channel count of each preset live in `src/lib/audio.ts`. `src/lib/mp3-encode.test.ts` locks a known stereo buffer to a SHA-256 digest. If you change the encoder or a preset on purpose, say so in the pull request and update that digest.

GitHub Actions runs on pull requests and on pushes to `main`:

- **Code quality** — lint, typecheck, and tests.
- **Program runs** — production build, offline shell build, then the built app is started and must respond.

Do not add accounts, a database, or a hosted deploy path for this app.
