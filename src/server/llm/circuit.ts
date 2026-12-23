const DEFAULT_COOLDOWN_MS = 60_000;

interface CircuitEntry {
  openUntil: number;
  lastError: string;
}

const breakers = new Map<string, CircuitEntry>();

export function circuitKey(provider: string, model: string): string {
  return `${provider}:${model}`;
}

export function isCircuitOpen(provider: string, model: string, now = Date.now()): boolean {
  const entry = breakers.get(circuitKey(provider, model));
  if (!entry) return false;
  if (now >= entry.openUntil) {
    breakers.delete(circuitKey(provider, model));
    return false;
  }
  return true;
}

export function openCircuit(
  provider: string,
  model: string,
  reason: string,
  cooldownMs = DEFAULT_COOLDOWN_MS,
  now = Date.now()
): void {
  breakers.set(circuitKey(provider, model), {
    openUntil: now + Math.max(1_000, cooldownMs),
    lastError: reason.slice(0, 200),
  });
}

export function resetCircuitBreakers(): void {
  breakers.clear();
}

export function extractRetryAfterMs(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const record = err as Record<string, unknown>;
  const headers = (record.responseHeaders ?? record.headers) as Record<string, string> | undefined;
  const retryAfter = headers?.["retry-after"] ?? headers?.["Retry-After"];
  if (!retryAfter) return null;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 120_000);
  }
  return null;
}

export function isRetryableProviderError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as Record<string, unknown>;
  const status = typeof record.statusCode === "number" ? record.statusCode : undefined;
  if (status === 429 || (status !== undefined && status >= 500 && status < 600)) {
    return true;
  }
  const name = typeof record.name === "string" ? record.name : "";
  if (name === "AbortError" || name === "TimeoutError") return true;
  const msg = typeof record.message === "string" ? record.message.toLowerCase() : "";
  return (
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("rate-limited") ||
    msg.includes("high demand") ||
    msg.includes("temporarily unavailable") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("quota") ||
    msg.includes("503") ||
    msg.includes("502")
  );
}
