import assert from "node:assert/strict";
import test from "node:test";
import { clampThreads, defaultSettings } from "./settings.ts";

test("clampThreads stays inside 1..cores", () => {
  assert.equal(clampThreads(0, 4), 1);
  assert.equal(clampThreads(2.9, 4), 2);
  assert.equal(clampThreads(8, 4), 4);
  assert.equal(clampThreads("nope", 4), 4);
  assert.equal(clampThreads(1, 1), 1);
});

test("the default settings use the Iris theme and every reported core", () => {
  const settings = defaultSettings(4);
  assert.equal(settings.theme, "iris");
  assert.equal(settings.mode, "dark");
  assert.equal(settings.threads, 4);
});
