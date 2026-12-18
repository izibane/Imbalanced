import assert from "node:assert/strict";
import test from "node:test";
import { formatElapsed } from "./elapsed.ts";

test("elapsed time is minutes and seconds", () => {
  assert.equal(formatElapsed(0), "0:00");
  assert.equal(formatElapsed(12_400), "0:12");
  assert.equal(formatElapsed(724_000), "12:04");
  assert.equal(formatElapsed(3_661_000), "1:01:01");
});
