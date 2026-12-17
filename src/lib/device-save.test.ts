import assert from "node:assert/strict";
import { test } from "node:test";
import { ANDROID_SAVE_LOCATION, deviceSavePath } from "./device-save.ts";

test("android exports land in Documents/Imbalanced", () => {
  assert.equal(ANDROID_SAVE_LOCATION, "Documents/Imbalanced");
  assert.equal(deviceSavePath("north-room.mp3"), "Imbalanced/north-room.mp3");
  assert.equal(deviceSavePath("album/one.mp3"), "Imbalanced/album_one.mp3");
  assert.equal(deviceSavePath("   "), "Imbalanced/imbalanced.mp3");
});
