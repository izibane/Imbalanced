import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changelog,
  compareTags,
  parseGitLog,
  previousTag,
  releaseNotes,
} from "./release-notes.mjs";

test("previous tag is the newest version tag other than this release", () => {
  assert.equal(previousTag(["v0.1.0", "v0.1.10", "v0.1.2", "v0.1.4"], "v0.1.4"), "v0.1.10");
  assert.equal(previousTag(["v0.1.3"], "v0.1.4"), "v0.1.3");
  assert.equal(previousTag([], "v0.1.0"), null);
  assert.ok(compareTags("v0.1.9", "v0.1.10") < 0);
});

test("changelog lines are commit, author, and commit id", () => {
  const notes = changelog(
    [
      { subject: "Stamp the app version", author: "Mark", sha: "4c890d6" },
      { subject: "Fix the zip\nheader", author: "Ada", sha: "fbca524" },
    ],
    "v0.1.3",
  );
  assert.equal(
    notes,
    [
      "Changes since v0.1.3.",
      "",
      "- Stamp the app version - Mark - 4c890d6",
      "- Fix the zip header - Ada - fbca524",
      "",
    ].join("\n"),
  );
});

test("an empty range still names the previous tag", () => {
  assert.match(changelog([], "v0.1.3"), /Changes since v0\.1\.3\.\n\nNo commits in this range\.\n/);
  assert.match(changelog([], null), /start of the repository/);
});

test("git log records split on the field separators", () => {
  const text = "4c890d6\x1fMark\x1fStamp the app version\x1efbca524\x1fAda\x1fFix the zip\x1e";
  assert.deepEqual(parseGitLog(text), [
    { sha: "4c890d6", author: "Mark", subject: "Stamp the app version" },
    { sha: "fbca524", author: "Ada", subject: "Fix the zip" },
  ]);
});

test("release notes use the supplied log and skip the tag being published", () => {
  const notes = releaseNotes({
    version: "0.1.4",
    tags: ["v0.1.3", "v0.1.4"],
    log: [{ subject: "Bump version", author: "Mark", sha: "916d612" }],
  });
  assert.match(notes, /Changes since v0\.1\.3\./);
  assert.match(notes, /- Bump version - Mark - 916d612/);
});
