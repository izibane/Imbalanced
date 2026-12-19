import assert from "node:assert/strict";
import test from "node:test";
import {
  clampCompare,
  clampEncoder,
  clampPieceKiB,
  clampThreads,
  defaultSettings,
  defaultThreads,
  pieceBytes,
  PIECE_REVISION,
  resolvePieceKiB,
} from "./settings.ts";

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
  assert.equal(settings.pieceKiB, 2048);
  assert.equal(settings.pieceRevision, PIECE_REVISION);
  assert.equal(settings.encoder, "lame");
  assert.equal(settings.compare, false);
});

test("piece size stays inside 64–2048 KiB and defaults to 2048", () => {
  assert.equal(clampPieceKiB(undefined), 2048);
  assert.equal(clampPieceKiB("nope"), 2048);
  assert.equal(clampPieceKiB(1), 64);
  assert.equal(clampPieceKiB(256), 256);
  assert.equal(clampPieceKiB(300), 320);
  assert.equal(clampPieceKiB(9_999_999), 2048);
  assert.equal(pieceBytes(9_999_999), 2048 * 1024);
  assert.equal(pieceBytes(256), 256 * 1024);
  assert.equal(resolvePieceKiB(256, undefined), 2048);
  assert.equal(resolvePieceKiB(64, undefined), 64);
  assert.equal(resolvePieceKiB(2048, undefined), 2048);
  assert.equal(resolvePieceKiB(256, PIECE_REVISION), 256);
  assert.equal(resolvePieceKiB(undefined, undefined), 2048);
});

test("an unknown encoder stays on LAME", () => {
  assert.equal(clampEncoder("lame"), "lame");
  assert.equal(clampEncoder("opus"), "opus");
  assert.equal(clampEncoder("flac"), "flac");
  assert.equal(clampEncoder("other"), "lame");
  assert.equal(clampEncoder(undefined), "lame");
  assert.equal(clampCompare(true), true);
  assert.equal(clampCompare("yes"), false);
});
