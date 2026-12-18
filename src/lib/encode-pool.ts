type EncodeJob = {
  resolve: (data: Uint8Array) => void;
  reject: (error: Error) => void;
};

type EncodeResponse = {
  id: number;
  mp3?: ArrayBuffer;
  error?: string;
};

/**
 * A fixed pool of encoder workers. Each worker handles one song at a time.
 * The pool size is the thread setting.
 */
export function createEncodePool(size: number) {
  const threads = Math.max(1, Math.floor(size) || 1);
  const workers: Worker[] = [];
  const idle: Worker[] = [];
  const waiters: Array<(worker: Worker) => void> = [];
  const jobs = new Map<number, EncodeJob>();
  const jobByWorker = new Map<Worker, number>();
  let nextId = 1;
  let closed = false;

  function remove(worker: Worker) {
    const index = workers.indexOf(worker);
    if (index >= 0) workers.splice(index, 1);
    const idleIndex = idle.indexOf(worker);
    if (idleIndex >= 0) idle.splice(idleIndex, 1);
  }

  function release(worker: Worker) {
    if (closed || !workers.includes(worker)) {
      worker.terminate();
      return;
    }
    const waiter = waiters.shift();
    if (waiter) waiter(worker);
    else idle.push(worker);
  }

  function spawn(): Worker {
    const worker = new Worker(new URL("./mp3-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<EncodeResponse>) => {
      const { id, mp3, error } = event.data;
      const job = jobs.get(id);
      jobs.delete(id);
      jobByWorker.delete(worker);
      if (job) {
        if (error || !mp3) job.reject(new Error(error || "encode failed"));
        else job.resolve(new Uint8Array(mp3));
      }
      release(worker);
    };
    worker.onerror = () => {
      const id = jobByWorker.get(worker);
      jobByWorker.delete(worker);
      if (id !== undefined) {
        jobs.get(id)?.reject(new Error("encoder thread stopped"));
        jobs.delete(id);
      }
      remove(worker);
      worker.terminate();
      if (!closed && waiters.length > 0) {
        const waiter = waiters.shift();
        if (waiter) waiter(spawn());
      }
    };
    workers.push(worker);
    return worker;
  }

  function acquire(): Promise<Worker> {
    if (closed) return Promise.reject(new Error("encoder pool is closed"));
    const free = idle.pop();
    if (free) return Promise.resolve(free);
    if (workers.length < threads) return Promise.resolve(spawn());
    return new Promise((resolve) => waiters.push(resolve));
  }

  return {
    encode(
      left: Int16Array,
      right: Int16Array,
      channels: 1 | 2,
      sampleRate: number,
      kbps: number,
      algorithm = "lame",
      meta?: { title?: string; artist?: string; album?: string },
    ): Promise<Uint8Array> {
      return acquire().then(
        (worker) =>
          new Promise<Uint8Array>((resolve, reject) => {
            const id = nextId;
            nextId += 1;
            jobs.set(id, { resolve, reject });
            jobByWorker.set(worker, id);
            const leftCopy = left.buffer.slice(left.byteOffset, left.byteOffset + left.byteLength);
            const rightCopy = right.buffer.slice(
              right.byteOffset,
              right.byteOffset + right.byteLength,
            );
            try {
              worker.postMessage(
                { id, algorithm, channels, sampleRate, kbps, meta, left: leftCopy, right: rightCopy },
                [leftCopy, rightCopy],
              );
            } catch (error) {
              jobs.delete(id);
              jobByWorker.delete(worker);
              release(worker);
              reject(error instanceof Error ? error : new Error("encode failed"));
            }
          }),
      );
    },
    terminate() {
      closed = true;
      for (const job of jobs.values()) job.reject(new Error("encoder pool closed"));
      jobs.clear();
      jobByWorker.clear();
      waiters.length = 0;
      for (const worker of workers) worker.terminate();
      workers.length = 0;
      idle.length = 0;
    },
  };
}

export type EncodePool = ReturnType<typeof createEncodePool>;
