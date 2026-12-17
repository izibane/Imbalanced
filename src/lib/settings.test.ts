import assert from "node:assert/strict";
import test from "node:test";
import { clampThreads, defaultSettings, defaultThreads } from "./settings.ts";

test("clampThreads stays inside 1..cores", () => {
  assert.equal(clampThreads(0, 4), 1);
  assert.equal(clampThreads(2.9, 4), 2);
  assert.equal(clampThreads(8, 4), 4);
  assert.equal(clampThreads("nope", 4), 2);
  assert.equal(clampThreads(1, 1), 1);
});

test("the default leaves two cores free and keeps at least one thread", () => {
  assert.equal(defaultThreads(2), 1);
  assert.equal(defaultThreads(4), 2);
  assert.equal(defaultThreads(8), 6);
  assert.equal(defaultThreads(1), 1);
  const settings = defaultSettings(8);
  assert.equal(settings.theme, "iris");
  assert.equal(settings.mode, "dark");
  assert.equal(settings.threads, 6);
});
