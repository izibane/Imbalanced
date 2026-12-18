import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createStoredZip, zipStored } from "./zip.ts";

test("stored zip keeps method 0 so Windows Explorer can extract it", async () => {
  const payload = Uint8Array.from([0xff, 0xfb, 0x90, 0xc0, 0, 1, 2, 3, 4, 5]);
  const other = Uint8Array.from([9, 8, 7, 6, 5]);
  const blob = zipStored([
    { name: "Tag (v1) - Song.imbalanced.mp3", data: payload },
    { name: "café track.imbalanced.mp3", data: other },
  ]);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint16(6, true) & 0x0800, 0x0800);
  assert.equal(view.getUint16(8, true), 0);
  const localTime = view.getUint16(10, true);
  const localDate = view.getUint16(12, true);
  assert.notEqual(localDate, 0);

  let central = -1;
  for (let index = 0; index + 4 <= bytes.length; index += 1) {
    if (view.getUint32(index, true) === 0x02014b50) {
      central = index;
      break;
    }
  }
  assert.ok(central > 0);
  assert.equal(view.getUint16(central + 8, true) & 0x0800, 0x0800);
  assert.equal(view.getUint16(central + 10, true), 0);
  assert.equal(view.getUint16(central + 12, true), localTime);
  assert.equal(view.getUint16(central + 14, true), localDate);

  const dir = mkdtempSync(join(tmpdir(), "imbalanced-zip-"));
  const path = join(dir, "songs.zip");
  writeFileSync(path, bytes);
  execFileSync("unzip", ["-t", path], { stdio: "pipe" });
  const names = execFileSync(
    "python3",
    [
      "-c",
      "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); bad=z.testzip(); print('BAD' if bad else 'OK'); print('\\n'.join(z.namelist()))",
      path,
    ],
    {
      encoding: "utf8",
    },
  );
  assert.match(names, /^OK\n/);
  assert.match(names, /Tag \(v1\) - Song\.imbalanced\.mp3/);
  assert.match(names, /café track\.imbalanced\.mp3/);
  const extracted = execFileSync("unzip", ["-p", path, "Tag (v1) - Song.imbalanced.mp3"]);
  assert.deepEqual(new Uint8Array(extracted), payload);
});

test("a zip written one song at a time still extracts", async () => {
  const payload = Uint8Array.from([1, 2, 3, 4]);
  const parts: Uint8Array[] = [];
  const zip = createStoredZip(async (chunk) => {
    parts.push(chunk.slice());
  });
  await zip.add("one.mp3", payload);
  await zip.add("two.mp3", Uint8Array.from([9, 9]));
  await zip.close();
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint16(8, true), 0);
  const dir = mkdtempSync(join(tmpdir(), "imbalanced-zip-stream-"));
  const path = join(dir, "songs.zip");
  writeFileSync(path, bytes);
  execFileSync("unzip", ["-t", path], { stdio: "pipe" });
});
