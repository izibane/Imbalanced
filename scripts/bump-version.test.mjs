import assert from "node:assert/strict";
import { test } from "node:test";
import { bumpPatch, nextVersion, replaceFirstVersion, replaceJsonVersions } from "./bump-version.mjs";

test("a release start moves the patch forward", () => {
  assert.equal(bumpPatch("0.1.1"), "0.1.2");
  assert.equal(bumpPatch("0.1.9"), "0.1.10");
  assert.equal(nextVersion("0.1.1", []), "0.1.2");
});

test("an existing tag is skipped so the release can still be published", () => {
  assert.equal(nextVersion("0.1.1", ["v0.1.2"]), "0.1.3");
  assert.equal(nextVersion("0.1.1", ["v0.1.2", "v0.1.3"]), "0.1.4");
});

test("version text replacements leave the rest of the file alone", () => {
  const json = '{\n  "name": "app",\n  "version": "0.1.1",\n  "versionName": "keep"\n}\n';
  assert.equal(
    replaceJsonVersions(json, "0.1.2", 1),
    '{\n  "name": "app",\n  "version": "0.1.2",\n  "versionName": "keep"\n}\n',
  );
  const lock = '{\n  "version": "0.1.1",\n  "packages": { "": { "version": "0.1.1", "dependencies": { "x": { "version": "1.0.0" } } } }\n}\n';
  const updated = replaceJsonVersions(lock, "0.1.2", 2);
  assert.match(updated, /"version": "0.1.2"/);
  assert.match(updated, /"version": "1.0.0"/);
  assert.equal(updated.match(/"version": "0.1.2"/g).length, 2);
  assert.equal(
    replaceFirstVersion('[package]\nversion = "0.1.1"\n\n[dependencies]\nversion = "2"\n', "0.1.2", /(^version = ")[^"]+(")/m),
    '[package]\nversion = "0.1.2"\n\n[dependencies]\nversion = "2"\n',
  );
});

test("a version that is not major.minor.patch is refused", () => {
  assert.throws(() => bumpPatch("1.2"), /0\.1\.1/);
  assert.throws(() => bumpPatch("dev"), /0\.1\.1/);
});
