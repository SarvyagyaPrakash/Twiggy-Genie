const DEFAULT_COOLDOWN_MS = 60_000;
const SERVER_ERROR_COOLDOWN_MS = 20_000;

interface CircuitEntry {
  openUntil: number;
  lastError: string;
}

const breakers = new Map<string, CircuitEntry>();
const modelTpmLimits = new Map<string, number>();

export type ProviderErrorKind = "oversized_413" | "rate_limit_429" | "server_5xx" | "non_retryable";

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

export function getModelTpmLimit(provider: string, model: string): number | null {
  return modelTpmLimits.get(circuitKey(provider, model)) ?? null;
}

export function recordModelTpmLimit(provider: string, model: string, tpmLimit: number): void {
  if (!Number.isFinite(tpmLimit) || tpmLimit <= 0) return;
  const key = circuitKey(provider, model);
  const existing = modelTpmLimits.get(key);
  modelTpmLimits.set(key, existing ? Math.min(existing, tpmLimit) : tpmLimit);
}

export function parseTpmLimitFromError(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const record = err as Record<string, unknown>;
  const headers = (record.responseHeaders ?? record.headers) as Record<string, string> | undefined;
  const headerTpm = headers?.["x-ratelimit-limit-tokens"];
  if (headerTpm) {
    const n = Number(headerTpm);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const msg = typeof record.message === "string" ? record.message : "";
  const match =
    msg.match(/\bTPM[^0-9]{0,20}Limit\s*[:=]?\s*(\d{3,7})/i) ??
    msg.match(/\bLimit\s+(\d{3,7}),\s*Requested\s+\d+/i);
  if (match) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

export function resetCircuitBreakers(): void {
  breakers.clear();
  modelTpmLimits.clear();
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

export function classifyProviderError(err: unknown): ProviderErrorKind {
  if (!err || typeof err !== "object") return "non_retryable";
  const record = err as Record<string, unknown>;
  const status = typeof record.statusCode === "number" ? record.statusCode : undefined;
  const msg = typeof record.message === "string" ? record.message.toLowerCase() : "";
  const name = typeof record.name === "string" ? record.name : "";

  if (
    status === 413 ||
    msg.includes("413") ||
    msg.includes("request too large") ||
    msg.includes("tokens per minute") ||
    msg.includes("context length exceeded")
  ) {
    return "oversized_413";
  }

  if (
    status === 429 ||
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("rate-limited") ||
    msg.includes("quota")
  ) {
    return "rate_limit_429";
  }

  if (
    (status !== undefined && status >= 500 && status < 600) ||
    name === "AbortError" ||
    name === "TimeoutError" ||
    msg.includes("high demand") ||
    msg.includes("temporarily unavailable") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("fetch failed") ||
    msg.includes("econnreset") ||
    msg.includes("econnrefused") ||
    msg.includes("socket") ||
    msg.includes("tool call validation failed") ||
    msg.includes("not in request.tools") ||
    msg.includes("tool_use_failed") ||
    msg.includes("failed to call a function")
  ) {
    return "server_5xx";
  }

  return "non_retryable";
}

export function isRetryableProviderError(err: unknown): boolean {
  return classifyProviderError(err) !== "non_retryable";
}

export function getServerCooldownMs(): number {
  return SERVER_ERROR_COOLDOWN_MS;
}
