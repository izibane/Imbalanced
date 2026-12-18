import { canStreamExport, deviceLogWhere, openDeviceWriter } from "@/lib/chunk-file";
import { logFileName } from "@/lib/log-name";

export type SessionLog = {
  name: string;
  where: string;
  line(text: string): Promise<void>;
  finish(): Promise<void>;
};

/**
 * One log per export. Android and the desktop app write
 * Documents/Imbalanced/imbalance-<UTC>.log as the lines happen. A browser tab
 * downloads that same file when the export ends.
 */
export async function openSessionLog(details: string[]): Promise<SessionLog> {
  const name = logFileName();
  const encoder = new TextEncoder();
  const device = canStreamExport() ? await openDeviceWriter(name, 32) : null;
  const memory: string[] = [];
  let chain = Promise.resolve();

  function write(text: string, flush: boolean): Promise<void> {
    const run = chain.then(async () => {
      if (device) {
        await device.write(encoder.encode(text));
        if (flush) await device.flush();
        return;
      }
      memory.push(text);
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  await write(`imbalance ${new Date().toISOString()}\n`, true);
  for (const detail of details) {
    await write(`${new Date().toISOString()} ${detail}\n`, true);
  }

  return {
    name,
    where: device ? deviceLogWhere(name) : name,
    async line(text: string) {
      await write(`${new Date().toISOString()} ${text}\n`, true);
    },
    async finish() {
      if (device) {
        await device.flush();
        return;
      }
      const blob = new Blob(memory, { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    },
  };
}
