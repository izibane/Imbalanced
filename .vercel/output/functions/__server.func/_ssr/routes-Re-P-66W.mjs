import { i as __toESM } from "../_runtime.mjs";
import { L as require_react, v as require_jsx_runtime } from "../_libs/@tanstack/react-router+[...].mjs";
import { a as Minus, c as Check, i as RotateCcw, l as AudioLines, o as Folder, r as Square, s as FileAudio, t as X } from "../_libs/lucide-react.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/routes-Re-P-66W.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var QUALITIES = [
	{
		id: "best",
		label: "Best quality",
		hint: "Keeps stereo and full rate. Smallest change you will notice.",
		kbps: 256,
		sampleRate: 48e3,
		channels: 2
	},
	{
		id: "most",
		label: "Most quality",
		hint: "Still easy to live with. The everyday HandBrake-style default.",
		kbps: 160,
		sampleRate: 44100,
		channels: 2
	},
	{
		id: "smaller",
		label: "Smaller size",
		hint: "Folds to mono and a lower rate. Fine for speech and casual listening.",
		kbps: 96,
		sampleRate: 32e3,
		channels: 1
	},
	{
		id: "smallest",
		label: "Smallest size",
		hint: "Voice-memo territory. Use when the file has to travel light.",
		kbps: 48,
		sampleRate: 22050,
		channels: 1
	}
];
var AUDIO_EXT = /* @__PURE__ */ new Set([
	"wav",
	"mp3",
	"flac",
	"ogg",
	"oga",
	"opus",
	"m4a",
	"aac",
	"aiff",
	"aif",
	"webm",
	"caf"
]);
function extensionOf(name) {
	const dot = name.lastIndexOf(".");
	return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}
function isCompatibleFile(file) {
	if (file.type.startsWith("audio/")) return true;
	return AUDIO_EXT.has(extensionOf(file.name));
}
function formatBytes(bytes) {
	if (!Number.isFinite(bytes) || bytes < 0) return "—";
	if (bytes < 1024) return `${Math.round(bytes)} B`;
	const units = [
		"KB",
		"MB",
		"GB"
	];
	let value = bytes / 1024;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const digits = value >= 10 ? 0 : 1;
	return `${value.toFixed(digits)} ${units[unit]}`;
}
function formatDuration(seconds) {
	if (!Number.isFinite(seconds) || seconds < 0) return "—";
	const total = Math.round(seconds);
	const h = Math.floor(total / 3600);
	const m = Math.floor(total % 3600 / 60);
	const s = total % 60;
	const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
	const ss = String(s).padStart(2, "0");
	return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
/** Bytes of the 16-bit PCM WAV this preset actually writes. */
function estimateBytes(duration, quality) {
	if (!duration) return 44;
	return 44 + Math.max(1, Math.ceil(duration * quality.sampleRate)) * quality.channels * 2;
}
function decodeText(bytes) {
	const utf8 = bytes[0] === 3;
	const utf16 = bytes[0] === 1 || bytes[0] === 2;
	const payload = bytes.subarray(1);
	try {
		if (utf16) {
			const le = bytes[0] === 1;
			return new TextDecoder(le ? "utf-16le" : "utf-16be").decode(payload).replace(/\0/g, "").trim();
		}
		if (utf8) return new TextDecoder("utf-8").decode(payload).replace(/\0/g, "").trim();
	} catch {}
	return new TextDecoder("latin1").decode(payload).replace(/\0/g, "").trim();
}
function synchsafe(view, offset) {
	return (view.getUint8(offset) & 127) << 21 | (view.getUint8(offset + 1) & 127) << 14 | (view.getUint8(offset + 2) & 127) << 7 | view.getUint8(offset + 3) & 127;
}
function readId3(data) {
	const tags = {};
	if (data.byteLength < 10) return tags;
	const view = new DataView(data);
	if (view.getUint8(0) !== 73 || view.getUint8(1) !== 68 || view.getUint8(2) !== 51) return tags;
	const version = view.getUint8(3);
	let offset = 10;
	const tagSize = synchsafe(view, 6);
	const end = Math.min(data.byteLength, 10 + tagSize);
	if ((view.getUint8(5) & 64) !== 0 && version === 4 && offset + 4 <= end) offset += synchsafe(view, offset);
	const wanted = /* @__PURE__ */ new Set([
		"TIT2",
		"TALB",
		"TPE1",
		"TDRC",
		"TYER",
		"TIT1"
	]);
	while (offset + 10 <= end) {
		const id = String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
		if (id === "\0\0\0\0" || !/^[A-Z0-9]{4}$/.test(id)) break;
		const size = version === 4 ? synchsafe(view, offset + 4) : view.getUint32(offset + 4);
		const frameStart = offset + 10;
		if (size <= 0 || frameStart + size > data.byteLength) break;
		if (wanted.has(id)) {
			const text = decodeText(new Uint8Array(data, frameStart, size));
			if (text) {
				if (id === "TIT2") tags.title = text;
				if (id === "TALB") tags.album = text;
				if (id === "TPE1") tags.artist = text;
				if (id === "TDRC" || id === "TYER") tags.year = text.slice(0, 4);
			}
		}
		offset = frameStart + size;
	}
	return tags;
}
async function loadTrack(file) {
	const raw = await file.arrayBuffer();
	const tags = readId3(raw);
	const ctx = new AudioContext();
	try {
		const buffer = await ctx.decodeAudioData(raw.slice(0));
		return {
			fileName: file.name,
			bytes: file.size,
			duration: buffer.duration,
			sampleRate: buffer.sampleRate,
			channels: buffer.numberOfChannels,
			tags,
			buffer
		};
	} finally {
		await ctx.close();
	}
}
function mixdown(buffer, channels, sampleRate) {
	const length = Math.max(1, Math.ceil(buffer.duration * sampleRate));
	const offline = new OfflineAudioContext(channels, length, sampleRate);
	const source = offline.createBufferSource();
	source.buffer = buffer;
	source.connect(offline.destination);
	source.start(0);
	return offline.startRendering();
}
function writeWav(buffer) {
	const channels = buffer.numberOfChannels;
	const rate = buffer.sampleRate;
	const frames = buffer.length;
	const block = channels * 2;
	const dataSize = frames * block;
	const out = new ArrayBuffer(44 + dataSize);
	const view = new DataView(out);
	const writeStr = (offset, text) => {
		for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
	};
	writeStr(0, "RIFF");
	view.setUint32(4, 36 + dataSize, true);
	writeStr(8, "WAVE");
	writeStr(12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, channels, true);
	view.setUint32(24, rate, true);
	view.setUint32(28, rate * block, true);
	view.setUint16(32, block, true);
	view.setUint16(34, 16, true);
	writeStr(36, "data");
	view.setUint32(40, dataSize, true);
	const channelsData = Array.from({ length: channels }, (_, i) => buffer.getChannelData(i));
	let offset = 44;
	for (let i = 0; i < frames; i += 1) for (let c = 0; c < channels; c += 1) {
		const sample = Math.max(-1, Math.min(1, channelsData[c][i] ?? 0));
		view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
		offset += 2;
	}
	return new Blob([out], { type: "audio/wav" });
}
async function renderExport(track, quality) {
	return writeWav(await mixdown(track.buffer, quality.channels, quality.sampleRate));
}
function outputName(fileName) {
	return `${fileName.replace(/\.[^.]+$/, "") || "audio"}.imbalanced.wav`;
}
function writeString(view, offset, text) {
	for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}
/** A chunky uncompressed clip so the sample path can actually shrink. */
function makeSampleFile() {
	const rate = 48e3;
	const seconds = 24;
	const frames = rate * seconds;
	const channels = 2;
	const dataSize = frames * channels * 2;
	const buffer = /* @__PURE__ */ new ArrayBuffer(4608044);
	const view = new DataView(buffer);
	writeString(view, 0, "RIFF");
	view.setUint32(4, 4608036, true);
	writeString(view, 8, "WAVE");
	writeString(view, 12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, channels, true);
	view.setUint32(24, rate, true);
	view.setUint32(28, rate * channels * 2, true);
	view.setUint16(32, 4, true);
	view.setUint16(34, 16, true);
	writeString(view, 36, "data");
	view.setUint32(40, dataSize, true);
	let offset = 44;
	for (let i = 0; i < frames; i += 1) {
		const t = i / rate;
		const env = Math.min(1, t * 4) * Math.min(1, (seconds - t) * 3);
		const left = Math.sin(2 * Math.PI * 220 * t) * .35 + Math.sin(2 * Math.PI * 330 * t) * .18;
		const right = Math.sin(2 * Math.PI * 277 * t) * .32 + Math.sin(2 * Math.PI * 440 * t) * .12;
		view.setInt16(offset, Math.max(-1, Math.min(1, left * env)) * 32767, true);
		view.setInt16(offset + 2, Math.max(-1, Math.min(1, right * env)) * 32767, true);
		offset += 4;
	}
	return new File([buffer], "late-shift.wav", { type: "audio/wav" });
}
function saveBlob(blob, filename) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1500);
	return "download";
}
var PLACES = {
	linux: [
		{
			id: "music",
			label: "Music",
			path: "/home/user/Music"
		},
		{
			id: "downloads",
			label: "Downloads",
			path: "/home/user/Downloads"
		},
		{
			id: "documents",
			label: "Documents",
			path: "/home/user/Documents"
		}
	],
	windows: [
		{
			id: "music",
			label: "Music",
			path: "C:\\Users\\user\\Music"
		},
		{
			id: "downloads",
			label: "Downloads",
			path: "C:\\Users\\user\\Downloads"
		},
		{
			id: "documents",
			label: "Documents",
			path: "C:\\Users\\user\\Documents"
		}
	]
};
function detectShell() {
	if (typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)) return "windows";
	return "linux";
}
function Imbalanced() {
	const [phase, setPhase] = (0, import_react.useState)("pick");
	const [dragOver, setDragOver] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)("");
	const [track, setTrack] = (0, import_react.useState)(null);
	const [qualityId, setQualityId] = (0, import_react.useState)("most");
	const [place, setPlace] = (0, import_react.useState)("");
	const [savedAs, setSavedAs] = (0, import_react.useState)("");
	const [savedBytes, setSavedBytes] = (0, import_react.useState)(0);
	const [shell, setShell] = (0, import_react.useState)(detectShell);
	const [windowMode, setWindowMode] = (0, import_react.useState)("open");
	const [folderId, setFolderId] = (0, import_react.useState)("music");
	const [askSave, setAskSave] = (0, import_react.useState)(false);
	const quality = QUALITIES.find((item) => item.id === qualityId) ?? QUALITIES[1];
	const folders = PLACES[shell];
	const folder = folders.find((item) => item.id === folderId) ?? folders[0];
	const estimate = (0, import_react.useMemo)(() => {
		if (!track) return 0;
		return estimateBytes(track.duration, quality);
	}, [track, quality]);
	const savedRatio = track && estimate > 0 ? Math.round((1 - estimate / track.bytes) * 100) : 0;
	function joinPath(dir, name) {
		const file = name.endsWith(".wav") ? name : `${name}.wav`;
		return shell === "windows" ? `${dir}\\${file}` : `${dir}/${file}`;
	}
	async function ingest(file) {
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
			if (!Number.isFinite(loaded.duration) || loaded.duration <= 0) throw new Error("No playable audio in that file.");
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
			saveBlob(blob, name.endsWith(".wav") ? name : `${name}.wav`);
			setSavedAs(full);
			setSavedBytes(blob.size);
			setPhase("done");
		} catch {
			setPhase("review");
			setError("Could not write the file. Pick the folder again, or try another name.");
		}
	}
	const maximized = windowMode === "max";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
		className: "min-h-screen bg-bg text-ink",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mx-auto flex min-h-screen w-full flex-col " + (maximized ? "max-w-none p-0" : "max-w-3xl px-3 py-6 sm:px-6 sm:py-10"),
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mb-3 flex items-center justify-between gap-3 px-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-muted",
						children: shell === "linux" ? "Bazzite shell" : "Windows shell"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "flex rounded-full bg-surface p-1 ring-1 ring-line",
						children: ["linux", "windows"].map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							"aria-pressed": shell === item,
							onClick: () => setShell(item),
							className: "h-9 rounded-full px-3 text-sm font-semibold " + (shell === item ? "bg-ink text-accent-ink" : "text-muted"),
							children: item === "linux" ? "Linux" : "Windows"
						}, item))
					})]
				}),
				windowMode === "closed" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => setWindowMode("open"),
					className: "mt-8 flex w-28 flex-col items-center gap-2 self-start rounded-card p-3 text-sm font-semibold",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "grid size-14 place-items-center rounded-card bg-ink text-accent-ink",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AudioLines, { className: "size-7" })
					}), "Imbalanced"]
				}) : null,
				windowMode === "min" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => setWindowMode("open"),
					className: "flex h-12 items-center gap-3 self-start rounded-full bg-surface px-4 text-sm font-semibold shadow-sm ring-1 ring-line",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(AudioLines, { className: "size-4 text-accent" }), "Imbalanced"]
				}) : null,
				windowMode === "open" || windowMode === "max" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "relative flex min-h-0 flex-1 flex-col overflow-hidden bg-surface shadow-sm ring-1 ring-line " + (maximized ? "min-h-screen rounded-none" : "rounded-card"),
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
							className: "flex h-12 shrink-0 items-center gap-3 border-b border-line px-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(AudioLines, { className: "size-4 text-accent" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "min-w-0 flex-1 truncate text-sm font-semibold",
									children: "Imbalanced"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											"aria-label": "Minimize",
											onClick: () => setWindowMode("min"),
											className: "grid size-9 place-items-center rounded-control text-muted hover:bg-bg",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Minus, { className: "size-4" })
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											"aria-label": maximized ? "Restore" : "Maximize",
											onClick: () => setWindowMode(maximized ? "open" : "max"),
											className: "grid size-9 place-items-center rounded-control text-muted hover:bg-bg",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Square, { className: "size-3.5" })
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											"aria-label": "Close",
											onClick: () => setWindowMode("closed"),
											className: "grid size-9 place-items-center rounded-control " + (shell === "windows" ? "hover:bg-accent hover:text-accent-ink" : "text-accent"),
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, { className: "size-4" })
										})
									]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mx-auto flex w-full max-w-xl flex-col",
								children: [
									phase === "pick" || phase === "bad" || phase === "reading" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											onDragOver: (event) => {
												event.preventDefault();
												setDragOver(true);
											},
											onDragLeave: () => setDragOver(false),
											onDrop: (event) => {
												event.preventDefault();
												setDragOver(false);
												const file = event.dataTransfer.files[0];
												if (file) ingest(file);
											},
											className: "flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors " + (dragOver ? "border-accent bg-bg" : "border-line bg-bg"),
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileAudio, {
													className: "mb-4 size-8 text-accent",
													strokeWidth: 2
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "text-lg font-semibold",
													children: "Drop an audio file"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "mt-2 max-w-xs text-sm leading-relaxed text-muted",
													children: "WAV, MP3, FLAC, Ogg, M4A. Imbalanced reads the length and tags, then estimates the shrink."
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
													type: "file",
													accept: "audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac,.aiff",
													className: "sr-only",
													onChange: (event) => {
														const file = event.target.files?.[0];
														if (file) ingest(file);
														event.target.value = "";
													}
												})
											]
										}),
										phase === "reading" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
											className: "mt-4 text-center text-sm text-muted",
											children: "Reading audio and tags…"
										}) : null,
										phase === "bad" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
											className: "mt-4 rounded-control bg-bg px-4 py-3 text-sm text-warn",
											role: "alert",
											children: error
										}) : null,
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => void ingest(makeSampleFile()),
											className: "mt-4 h-12 w-full rounded-control bg-ink text-sm font-semibold text-accent-ink",
											children: "Try the sample clip"
										})
									] }) : null,
									track && (phase === "review" || phase === "working") ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex flex-col gap-4",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
												className: "rounded-card bg-bg p-5 ring-1 ring-line",
												children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
														className: "text-xs font-semibold uppercase tracking-wider text-muted",
														children: "Loaded"
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
														className: "mt-2 truncate text-2xl font-semibold",
														children: track.tags.title || track.fileName
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dl", {
														className: "mt-4 grid grid-cols-2 gap-3 text-sm",
														children: [
															/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
																className: "text-muted",
																children: "File"
															}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
																className: "truncate font-medium",
																children: track.fileName
															})] }),
															/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
																className: "text-muted",
																children: "Length"
															}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
																className: "font-medium",
																children: formatDuration(track.duration)
															})] }),
															/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
																className: "text-muted",
																children: "Now"
															}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
																className: "font-medium",
																children: formatBytes(track.bytes)
															})] }),
															/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
																className: "text-muted",
																children: "Rate"
															}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", {
																className: "font-medium",
																children: [
																	(track.sampleRate / 1e3).toFixed(1),
																	" kHz · ",
																	track.channels === 1 ? "mono" : "stereo"
																]
															})] }),
															track.tags.artist ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
																className: "text-muted",
																children: "Artist"
															}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
																className: "truncate font-medium",
																children: track.tags.artist
															})] }) : null,
															track.tags.album ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
																className: "text-muted",
																children: "Album"
															}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
																className: "truncate font-medium",
																children: track.tags.album
															})] }) : null,
															track.tags.year ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
																className: "text-muted",
																children: "Year"
															}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
																className: "font-medium",
																children: track.tags.year
															})] }) : null
														]
													})
												]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
												className: "rounded-card bg-bg p-5 ring-1 ring-line",
												children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
														className: "flex items-baseline justify-between gap-3",
														children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
															className: "text-lg font-semibold",
															children: "How hard to shrink"
														}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
															className: "text-sm font-semibold text-good",
															children: savedRatio > 2 ? `about ${savedRatio}% smaller` : "already compact"
														})]
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
														className: "mt-1 text-sm text-muted",
														children: [
															"About ",
															formatBytes(estimate),
															" as a ",
															quality.channels === 1 ? "mono" : "stereo",
															" ",
															(quality.sampleRate / 1e3).toFixed(quality.sampleRate % 1e3 === 0 ? 0 : 1),
															" kHz WAV.",
															savedRatio > 2 ? " Uncompressed sources shrink the most." : " Already-compressed files may not get smaller as WAV."
														]
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
														className: "mt-4 grid gap-2",
														children: QUALITIES.map((item) => {
															const active = item.id === quality.id;
															return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
																type: "button",
																"aria-pressed": active,
																onClick: () => setQualityId(item.id),
																className: "rounded-control px-4 py-3 text-left ring-1 transition-colors " + (active ? "bg-ink text-accent-ink ring-ink" : "bg-surface text-ink ring-line"),
																children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
																	className: "block text-sm font-semibold",
																	children: item.label
																}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
																	className: "mt-0.5 block text-sm " + (active ? "opacity-80" : "text-muted"),
																	children: item.hint
																})]
															}, item.id);
														})
													})
												]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "flex flex-col gap-2 sm:flex-row",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													onClick: reset,
													disabled: phase === "working",
													className: "h-12 flex-1 rounded-control bg-surface text-sm font-semibold ring-1 ring-line disabled:opacity-50",
													children: "Start over"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													onClick: () => setAskSave(true),
													disabled: phase === "working",
													className: "h-12 flex-1 rounded-control bg-accent text-sm font-semibold text-accent-ink disabled:opacity-60",
													children: phase === "working" ? "Rendering…" : "Choose where to save"
												})]
											}),
											error ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
												className: "text-sm text-warn",
												role: "alert",
												children: error
											}) : null
										]
									}) : null,
									phase === "done" && track ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "rounded-card bg-bg p-6 ring-1 ring-line",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "grid size-12 place-items-center rounded-full bg-good text-accent-ink",
												children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
													className: "size-6",
													strokeWidth: 2.5
												})
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
												className: "mt-4 text-2xl font-semibold",
												children: "Exported"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
												className: "mt-2 break-all text-sm leading-relaxed text-muted",
												children: [
													savedAs,
													" · ",
													formatBytes(savedBytes),
													savedBytes < track.bytes ? ` · ${Math.round((1 - savedBytes / track.bytes) * 100)}% smaller than the original` : " · PCM render is larger than an already-compressed source. Use a tighter preset."
												]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
												className: "mt-2 text-sm text-muted",
												children: "The shell recorded that path. This preview still hands the file to your downloads, because a browser cannot write into a real home folder."
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
												type: "button",
												onClick: reset,
												className: "mt-6 inline-flex h-12 items-center gap-2 rounded-control bg-ink px-5 text-sm font-semibold text-accent-ink",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { className: "size-4" }), "Shrink another"]
											})
										]
									}) : null
								]
							})
						}),
						askSave ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "absolute inset-0 z-10 flex items-end justify-center bg-ink/40 p-4 sm:items-center",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								role: "dialog",
								"aria-labelledby": "save-title",
								className: "w-full max-w-md rounded-card bg-surface p-5 shadow-sm ring-1 ring-line",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
										id: "save-title",
										className: "text-lg font-semibold",
										children: "Save exported audio"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "mt-1 text-sm text-muted",
										children: shell === "linux" ? "Home folders on this machine." : "User folders on this PC."
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "mt-4 grid gap-2",
										children: folders.map((item) => {
											const active = item.id === folder.id;
											return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
												type: "button",
												"aria-pressed": active,
												onClick: () => setFolderId(item.id),
												className: "flex items-center gap-3 rounded-control px-3 py-3 text-left ring-1 " + (active ? "bg-ink text-accent-ink ring-ink" : "bg-bg ring-line"),
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Folder, { className: "size-4 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "block text-sm font-semibold",
													children: item.label
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "block text-xs " + (active ? "opacity-80" : "text-muted"),
													children: item.path
												})] })]
											}, item.id);
										})
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
										className: "mt-4 block text-sm font-semibold",
										htmlFor: "place",
										children: ["File name", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											id: "place",
											value: place,
											onChange: (event) => setPlace(event.target.value),
											className: "mt-2 h-12 w-full rounded-control bg-bg px-3 text-sm font-medium ring-1 ring-line outline-none"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "mt-2 truncate text-xs text-muted",
										children: joinPath(folder.path, place || "audio.wav")
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "mt-4 flex gap-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => setAskSave(false),
											className: "h-12 flex-1 rounded-control bg-bg text-sm font-semibold ring-1 ring-line",
											children: "Cancel"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => void confirm(),
											className: "h-12 flex-1 rounded-control bg-accent text-sm font-semibold text-accent-ink",
											children: "Save"
										})]
									})
								]
							})
						}) : null
					]
				}) : null
			]
		})
	});
}
function Home() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Imbalanced, {});
}
//#endregion
export { Home as component };
