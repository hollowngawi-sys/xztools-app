export function computePingStats(rawSamples: number[]): { medianMs: number; jitterMs: number } {
  const valid = rawSamples.filter((n) => Number.isFinite(n) && n >= 0);
  if (!valid.length) return { medianMs: 0, jitterMs: 0 };

  // Drop the first cold-handshake sample when we have enough pings
  const warm = valid.length >= 4 ? valid.slice(1) : valid;
  const sorted = [...warm].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];

  const deltas: number[] = [];
  for (let i = 1; i < warm.length; i++) {
    deltas.push(Math.abs(warm[i] - warm[i - 1]));
  }
  const jitterMs = deltas.length
    ? deltas.reduce((sum, d) => sum + d, 0) / deltas.length
    : 0;

  return { medianMs, jitterMs };
}

export function computeThroughputMbps(bytes: number, elapsedMs: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0 || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return 0;
  }
  const sec = Math.max(0.02, elapsedMs / 1000);
  return (bytes * 8) / sec / 1_000_000;
}

export function pickAdaptiveScale(mbps: number): number {
  if (mbps <= 45) return 50;
  if (mbps <= 95) return 100;
  if (mbps <= 230) return 250;
  if (mbps <= 480) return 500;
  return 1000;
}
