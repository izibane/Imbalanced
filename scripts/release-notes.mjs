#!/usr/bin/env node
/**
 * Changelog for the GitHub release: one line per commit since the previous
 * version tag, as "message - author - commit".
 */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RECORD = "\x1e";
const FIELD = "\x1f";

export function compareTags(a, b) {
  const pa = a.replace(/^v/, "").split(".").map((part) => Number.parseInt(part, 10) || 0);
  const pb = b.replace(/^v/, "").split(".").map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Newest v* tag other than the release being published. */
export function previousTag(tags, currentTag) {
  const versions = tags.filter((tag) => /^v\d/.test(tag) && tag !== currentTag);
  versions.sort(compareTags);
  return versions.at(-1) ?? null;
}

export function parseGitLog(text) {
  return String(text)
    .split(RECORD)
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [sha = "", author = "", subject = ""] = record.split(FIELD);
      return { sha: sha.trim(), author: author.trim(), subject: subject.trim() };
    })
    .filter((commit) => commit.sha);
}

export function oneLine(subject) {
  const line = String(subject).replace(/\s+/g, " ").trim();
  return line || "(no message)";
}

/** Release notes. `since` is the previous tag, or null for the whole history. */
export function changelog(commits, since) {
  const header = since ? `Changes since ${since}.` : "Changes since the start of the repository.";
  const body = commits.length
    ? commits.map((commit) => `- ${oneLine(commit.subject)} - ${commit.author || "unknown"} - ${commit.sha}`).join("\n")
    : "No commits in this range.";
  return `${header}\n\n${body}\n`;
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

export function commitsSince(since) {
  const range = since ? `${since}..HEAD` : "HEAD";
  const text = git(["log", "--no-merges", `--pretty=format:%h%x1f%an%x1f%s%x1e`, range]);
  return parseGitLog(text);
}

export function releaseNotes({ version, tags, log }) {
  const current = `v${version}`;
  const since = previousTag(tags, current);
  return changelog(log ?? commitsSince(since), since);
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

function main() {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  const tags = git(["tag", "--list", "v*"])
    .split("\n")
    .map((tag) => tag.trim())
    .filter(Boolean);
  process.stdout.write(releaseNotes({ version, tags }));
}

if (isMainModule()) {
  main();
}
