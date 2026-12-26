import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import { AppError } from "@/server/contracts/errors";
import {
  classifyProviderError,
  extractRetryAfterMs,
  getModelTpmLimit,
  getServerCooldownMs,
  isCircuitOpen,
  openCircuit,
  parseTpmLimitFromError,
  recordModelTpmLimit,
} from "@/server/llm/circuit";
import { createScriptedMockModel, isMockLlmEnabled, mockTextResult } from "@/server/llm/mock";

export interface ProviderSpec {
  provider: "groq" | "google" | "openrouter" | "mock";
  model: string;
  // Paid-tier list price in USD per 1M tokens (used only for estimated cost reporting)
  listInputUsdPer1M: number;
  listOutputUsdPer1M: number;
  defaultTpmLimit?: number;
}

// Verified via scripts/llm-probe.ts on 2026-12-23 against our 12 MCP tool schemas.
export const DEFAULT_PROVIDER_CHAIN: readonly ProviderSpec[] = [
  {
    provider: "google",
    model: "gemini-flash-lite-latest",
    listInputUsdPer1M: 0.1,
    listOutputUsdPer1M: 0.4,
    defaultTpmLimit: 250_000,
  },
  {
    provider: "groq",
    model: "openai/gpt-oss-120b",
    listInputUsdPer1M: 0.15,
    listOutputUsdPer1M: 0.6,
    defaultTpmLimit: 8_000,
  },
  {
    provider: "groq",
    model: "qwen/qwen3.8-27b",
    listInputUsdPer1M: 0.2,
    listOutputUsdPer1M: 0.6,
    defaultTpmLimit: 8_000,
  },
  {
    provider: "groq",
    model: "openai/gpt-oss-20b",
    listInputUsdPer1M: 0.075,
    listOutputUsdPer1M: 0.3,
    defaultTpmLimit: 8_000,
  },
  {
    provider: "google",
    model: "gemini-2.5-flash",
    listInputUsdPer1M: 0.3,
    listOutputUsdPer1M: 2.5,
    defaultTpmLimit: 250_000,
  },
  {
    provider: "openrouter",
    model: "recursive/flint-v1.1:free",
    listInputUsdPer1M: 0.0,
    listOutputUsdPer1M: 0.0,
    defaultTpmLimit: 32_000,
  },
];

export function estimateListCostUsd(
  spec: ProviderSpec,
  promptTokens: number,
  completionTokens: number
): number {
  return (
    (promptTokens * spec.listInputUsdPer1M + completionTokens * spec.listOutputUsdPer1M) / 1_000_000
  );
}

export function resolveProviderChain(providerFilter = "auto"): ProviderSpec[] {
  if (isMockLlmEnabled()) {
    return [
      {
        provider: "mock",
        model: "mock-genie-v1",
        listInputUsdPer1M: 0,
        listOutputUsdPer1M: 0,
      },
    ];
  }

  const available = DEFAULT_PROVIDER_CHAIN.filter((spec) => {
    if (spec.provider === "google") return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
    if (spec.provider === "groq") return Boolean(process.env.GROQ_API_KEY);
    if (spec.provider === "openrouter") return Boolean(process.env.OPENROUTER_API_KEY);
    return false;
  });

  if (providerFilter === "auto") return available;
  return available.filter(
    (s) => s.provider === providerFilter || `${s.provider}:${s.model}` === providerFilter
  );
}

export function instantiateLanguageModel(spec: ProviderSpec): LanguageModel {
  if (spec.provider === "mock") {
    return createScriptedMockModel([() => mockTextResult("Mock Genie ready.")]);
  }
  if (spec.provider === "google") {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? "",
    });
    return google(spec.model);
  }
  if (spec.provider === "groq") {
    const groq = createGroq({ apiKey: process.env.GROQ_API_KEY ?? "" });
    return groq(spec.model);
  }
  const openrouter = createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY ?? "" });
  return openrouter(spec.model);
}

export interface FailoverResult<T> {
  result: T;
  spec: ProviderSpec;
  failovers: number;
}

export async function runWithProviderFailover<T>(
  candidates: readonly ProviderSpec[],
  invoke: (spec: ProviderSpec, model: LanguageModel) => Promise<T>,
  buildModel: (spec: ProviderSpec) => LanguageModel = instantiateLanguageModel,
  estimatedPromptTokens?: number
): Promise<FailoverResult<T>> {
  const openSkipped: ProviderSpec[] = [];
  let failovers = 0;
  let retryAfterSeconds = 60;

  const tryList = async (list: readonly ProviderSpec[]) => {
    for (const spec of list) {
      const knownTpm = getModelTpmLimit(spec.provider, spec.model) ?? spec.defaultTpmLimit;
      if (estimatedPromptTokens && knownTpm && estimatedPromptTokens > knownTpm) {
        failovers += 1;
        continue;
      }

      try {
        const result = await invoke(spec, buildModel(spec));
        return { result, spec, failovers };
      } catch (err) {
        const kind = classifyProviderError(err);
        if (kind === "non_retryable") {
          throw err;
        }
        failovers += 1;

        const parsedTpm = parseTpmLimitFromError(err);
        if (parsedTpm) {
          recordModelTpmLimit(spec.provider, spec.model, parsedTpm);
        }

        if (kind === "oversized_413") {
          if (!parsedTpm && estimatedPromptTokens && estimatedPromptTokens > 1000) {
            recordModelTpmLimit(spec.provider, spec.model, estimatedPromptTokens - 500);
          }
          continue;
        }

        const cooldown =
          kind === "rate_limit_429" ? (extractRetryAfterMs(err) ?? 60_000) : getServerCooldownMs();
        retryAfterSeconds = Math.max(retryAfterSeconds, Math.ceil(cooldown / 1000));
        openCircuit(
          spec.provider,
          spec.model,
          err instanceof Error ? err.message : String(err),
          cooldown
        );
      }
    }
    return null;
  };

  const ready: ProviderSpec[] = [];
  for (const spec of candidates) {
    if (isCircuitOpen(spec.provider, spec.model)) {
      openSkipped.push(spec);
    } else {
      ready.push(spec);
    }
  }

  const firstAttempt = await tryList(ready);
  if (firstAttempt) return firstAttempt;

  // If every ready candidate failed, give open-circuit candidates one last chance before failing.
  if (openSkipped.length > 0 && ready.length === 0) {
    const fallbackAttempt = await tryList(openSkipped);
    if (fallbackAttempt) return fallbackAttempt;
  }

  throw new AppError(
    503,
    "GENIE_BUSY",
    "Genie is resting right now because free AI limits are busy. Please use Quick Order below.",
    { retry_after_seconds: retryAfterSeconds, quick_order: true }
  );
}
