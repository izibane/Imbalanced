import { encodeFormat } from "./codecs";

type EncodeRequest = {
  id: number;
  algorithm?: string;
  channels: 1 | 2;
  sampleRate: number;
  kbps: number;
  meta?: { title?: string; artist?: string; album?: string };
  left: ArrayBuffer;
  right: ArrayBuffer;
};

type WorkerScope = {
  onmessage: ((event: MessageEvent<EncodeRequest>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, algorithm, sampleRate, kbps, meta, left, right } = event.data;
  void (async () => {
    try {
      const mp3 = await encodeFormat(
        algorithm ?? "lame",
        new Int16Array(left),
        new Int16Array(right),
        sampleRate,
        kbps,
        meta,
      );
      const copy = mp3.buffer.slice(
        mp3.byteOffset,
        mp3.byteOffset + mp3.byteLength,
      ) as ArrayBuffer;
      scope.postMessage({ id, mp3: copy }, [copy]);
    } catch (error) {
      scope.postMessage({
        id,
        error: error instanceof Error ? error.message : "encode failed",
      });
    }
  })();
};
