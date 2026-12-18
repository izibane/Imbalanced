import assert from "node:assert/strict";
import test from "node:test";
import { describeError, logFileName } from "./log-name.ts";

test("the log file name carries the UTC time", () => {
  const name = logFileName(new Date("2026-12-18T22:49:12.345Z"));
  assert.equal(name, "imbalance-20261218T224912Z.log");
});

test("an error keeps its name and message", () => {
  assert.match(describeError(new RangeError("out of memory")), /RangeError: out of memory/);
});
