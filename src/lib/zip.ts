const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bytesOf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}
function dosTime(date: Date): { time: number; day: number } {
  const time =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

/** Bit 11: filename and comment are UTF-8. Windows Explorer requires this for non-ASCII names. */
const UTF8_NAME = 0x0800;

function uniqueZipName(raw: string, used: Set<string>): string {
  let name = raw.replace(/\\/g, "/").replace(/^\/+/, "") || "audio.mp3";
  const base = name;
  let n = 2;
  while (used.has(name)) {
    const dot = base.lastIndexOf(".");
    name = dot > 0 ? `${base.slice(0, dot)}-${n}${base.slice(dot)}` : `${base}-${n}`;
    n += 1;
  }
  used.add(name);
  return name;
}

function storedParts(
  name: string,
  data: Uint8Array,
  offset: number,
  now: { time: number; day: number },
): { local: Uint8Array; central: Uint8Array } {
  const nameBytes = new TextEncoder().encode(name);
  const size = data.length;
  const crc = crc32(data);
  const local = new Uint8Array(30 + nameBytes.length);
  const view = new DataView(local.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, UTF8_NAME, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, now.time, true);
  view.setUint16(12, now.day, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true);
  local.set(nameBytes, 30);

  const central = new Uint8Array(46 + nameBytes.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(8, UTF8_NAME, true);
  cv.setUint16(10, 0, true);
  cv.setUint16(12, now.time, true);
  cv.setUint16(14, now.day, true);
  cv.setUint32(16, crc, true);
  cv.setUint32(20, size, true);
  cv.setUint32(24, size, true);
  cv.setUint16(28, nameBytes.length, true);
  cv.setUint16(30, 0, true);
  cv.setUint16(32, 0, true);
  cv.setUint32(42, offset, true);
  central.set(nameBytes, 46);
  return { local, central };
}

function endOfCentral(count: number, centralSize: number, offset: number): Uint8Array {
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return end;
}

/**
 * ZIP of already-compressed bytes. Stored, not deflated.
 *
 * Local and central headers must both say method 0. Writing the DOS time at
 * offset 8 puts that time in the local compression-method field, and Windows
 * Explorer then refuses the archive (0x80004005).
 */
export function zipStored(files: { name: string; data: Uint8Array }[]): Blob {
  const now = dosTime(new Date());
  const locals: ArrayBuffer[] = [];
  const centrals: ArrayBuffer[] = [];
  let offset = 0;
  const used = new Set<string>();

  for (const file of files) {
    const name = uniqueZipName(file.name, used);
    const built = storedParts(name, file.data, offset, now);
    locals.push(bytesOf(built.local), bytesOf(file.data));
    centrals.push(bytesOf(built.central));
    offset += built.local.length + file.data.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.byteLength, 0);
  return new Blob([...locals, ...centrals, bytesOf(endOfCentral(files.length, centralSize, offset))], {
    type: "application/zip",
  });
}

/**
 * Same stored ZIP, written one song at a time so the finished songs do not
 * all stay in memory until the end.
 */
export function createStoredZip(write: (chunk: Uint8Array) => Promise<void>) {
  const now = dosTime(new Date());
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const used = new Set<string>();
  let chain = Promise.resolve();

  function enqueue(task: () => Promise<void>): Promise<void> {
    const run = chain.then(task);
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  return {
    add(name: string, data: Uint8Array): Promise<void> {
      return enqueue(async () => {
        const unique = uniqueZipName(name, used);
        const built = storedParts(unique, data, offset, now);
        await write(built.local);
        await write(data);
        centrals.push(built.central);
        offset += built.local.length + data.length;
      });
    },
    close(): Promise<void> {
      return enqueue(async () => {
        let centralSize = 0;
        for (const central of centrals) {
          await write(central);
          centralSize += central.length;
        }
        await write(endOfCentral(centrals.length, centralSize, offset));
      });
    },
  };
}
