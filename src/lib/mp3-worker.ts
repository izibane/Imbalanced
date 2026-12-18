import { encodeWith } from "./mp3-encode";

type EncodeRequest = {
  id: number;
  algorithm?: string;
  channels: 1 | 2;
  sampleRate: number;
  kbps: number;
  left: ArrayBuffer;
  right: ArrayBuffer;
};

type WorkerScope = {
  onmessage: ((event: MessageEvent<EncodeRequest>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, algorithm, channels, sampleRate, kbps, left, right } = event.data;
  try {
    const mp3 = encodeWith(
      algorithm ?? "lame",
      new Int16Array(left),
      new Int16Array(right),
      channels,
      sampleRate,
      kbps,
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
};
