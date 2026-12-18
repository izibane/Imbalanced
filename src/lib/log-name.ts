/** `imbalance-20261218T224912Z.log` — UTC in the file name, and safe on Windows. */
export function logFileName(date = new Date()): string {
  const stamp = date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return `imbalance-${stamp}.log`;
}

export function describeError(error: unknown): string {
  if (error instanceof Error) {
    const extra = error.stack ? ` ${error.stack.split("\n")[1]?.trim() ?? ""}` : "";
    return `${error.name}: ${error.message}${extra}`.trim();
  }
  return String(error);
}
