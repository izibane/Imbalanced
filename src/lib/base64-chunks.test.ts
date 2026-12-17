import assert from "node:assert/strict";
import test from "node:test";
import { base64Chunks } from "./base64-chunks.ts";

test("chunked base64 decodes back to the original bytes", () => {
  const bytes = new Uint8Array(300_000);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = i & 0xff;
  const chunks = base64Chunks(bytes, 64 * 1024);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length < 100_000));
  const restored = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk, "base64")));
  assert.deepEqual(new Uint8Array(restored), bytes);
});
