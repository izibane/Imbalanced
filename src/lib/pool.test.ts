import assert from "node:assert/strict";
import test from "node:test";
import { mapPool } from "./pool.ts";

test("mapPool keeps order and caps how many jobs run at once", async () => {
  let active = 0;
  let peak = 0;
  const items = [1, 2, 3, 4, 5, 6];
  const out = await mapPool(items, 2, async (value) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 20));
    active -= 1;
    return value * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12]);
  assert.equal(peak, 2);
  assert.equal(active, 0);
});

test("mapPool runs a single job when concurrency is 1", async () => {
  const seen: number[] = [];
  await mapPool([1, 2, 3], 1, async (value) => {
    seen.push(value);
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
  assert.deepEqual(seen, [1, 2, 3]);
});

test("mapPool on an empty list resolves to an empty list", async () => {
  const out = await mapPool<number, number>([], 4, async (value) => value);
  assert.deepEqual(out, []);
});
