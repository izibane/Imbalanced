import assert from "node:assert/strict";
import test from "node:test";
import { exportNotice, routeExportNotice, type ExportNotice } from "./notify.ts";

const notice: ExportNotice = { title: "Imbalanced", body: "2 songs finished. album.zip" };

test("the notice names the batch and the file", () => {
  assert.deepEqual(exportNotice(1, "north-room.mp3"), {
    title: "Imbalanced",
    body: "1 song finished. north-room.mp3",
  });
  assert.deepEqual(exportNotice(3, " imbalanced.zip "), {
    title: "Imbalanced",
    body: "3 songs finished. imbalanced.zip",
  });
});

test("android is asked first and a failure does not throw", async () => {
  const android = await routeExportNotice(notice, {
    android: true,
    notifyAndroid: async () => true,
    notifyDesktop: async () => {
      throw new Error("desktop should not run");
    },
  });
  assert.equal(android, "android");

  const denied = await routeExportNotice(notice, {
    android: true,
    notifyAndroid: async () => false,
    notifyDesktop: async () => true,
  });
  assert.equal(denied, "skipped");

  const broken = await routeExportNotice(notice, {
    android: false,
    notifyAndroid: async () => true,
    notifyDesktop: async () => {
      throw new Error("no notification daemon");
    },
  });
  assert.equal(broken, "skipped");
});

test("desktop is used when this is not the Android app", async () => {
  const sent = await routeExportNotice(notice, {
    android: false,
    notifyAndroid: async () => false,
    notifyDesktop: async () => true,
  });
  assert.equal(sent, "desktop");
});
