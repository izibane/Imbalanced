#!/usr/bin/env node
/**
 * Move the app version forward by one patch: 0.1.1 becomes 0.1.2.
 * If that tag is already published, keep going until the tag is free.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function bumpPatch(version) {
  const parts = String(version).trim().split(".");
  if (parts.length < 3 || parts.some((part) => !/^\d+$/.test(part))) {
    throw new Error(`version must look like 0.1.1, got ${version}`);
  }
  const next = parts.map((part) => Number(part));
  next[2] += 1;
  return next.join(".");
}

/** First free patch after `current`. Tags may be `v0.1.2` or `0.1.2`. */
export function nextVersion(current, existingTags = []) {
  const taken = new Set(
    existingTags.map((tag) => String(tag).trim().replace(/^v/, "")).filter(Boolean),
  );
  let version = bumpPatch(current);
  while (taken.has(version)) version = bumpPatch(version);
  return version;
}

export function replaceFirstVersion(text, version, pattern) {
  let done = false;
  return text.replace(pattern, (match, before, after) => {
    if (done) return match;
    done = true;
    return `${before}${version}${after}`;
  });
}

export function replaceJsonVersions(text, version, count) {
  let seen = 0;
  return text.replace(/("version"\s*:\s*")[^"]+(")/g, (match, before, after) => {
    seen += 1;
    if (seen <= count) return `${before}${version}${after}`;
    return match;
  });
}

function gitTags(root) {
  try {
    return execFileSync("git", ["tag", "--list", "v*"], { cwd: root, encoding: "utf8" })
      .split("\n")
      .map((tag) => tag.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Write the next version into the files the shells and the APK read. */
export function writeNextVersion(root, tags = gitTags(root)) {
  const packagePath = join(root, "package.json");
  const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
  const version = nextVersion(packageJson.version, tags);
  writeFileSync(packagePath, replaceJsonVersions(readFileSync(packagePath, "utf8"), version, 1));

  const lockPath = join(root, "package-lock.json");
  writeFileSync(lockPath, replaceJsonVersions(readFileSync(lockPath, "utf8"), version, 2));

  const tauriPath = join(root, "src-tauri", "tauri.conf.json");
  writeFileSync(tauriPath, replaceJsonVersions(readFileSync(tauriPath, "utf8"), version, 1));

  const cargoPath = join(root, "src-tauri", "Cargo.toml");
  writeFileSync(
    cargoPath,
    replaceFirstVersion(readFileSync(cargoPath, "utf8"), version, /(^version = ")[^"]+(")/m),
  );

  const lockCargo = join(root, "src-tauri", "Cargo.lock");
  const cargoLock = readFileSync(lockCargo, "utf8").replace(
    /(name = "imbalanced"\nversion = ")[^"]+(")/,
    `$1${version}$2`,
  );
  writeFileSync(lockCargo, cargoLock);
  return version;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${writeNextVersion(process.cwd())}\n`);
}
