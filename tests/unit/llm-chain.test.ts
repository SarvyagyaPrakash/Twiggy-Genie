import { generateText } from "ai";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PROVIDER_CHAIN,
  estimateListCostUsd,
  runWithProviderFailover,
} from "@/server/llm/chain";
import { isCircuitOpen, resetCircuitBreakers } from "@/server/llm/circuit";
import { createScriptedMockModel, isMockLlmEnabled, mockTextResult } from "@/server/llm/mock";

describe("unit: LLM provider chain, circuit breaker, and mock guard", () => {
  const prevMock = process.env.GENIE_MOCK_LLM;
  const prevVercelEnv = process.env.VERCEL_ENV;

  afterEach(() => {
    resetCircuitBreakers();
    process.env.GENIE_MOCK_LLM = prevMock;
    process.env.VERCEL_ENV = prevVercelEnv;
  });

  it("fails over on 429 and opens circuit breaker for the rate-limited model", async () => {
    const candidates = DEFAULT_PROVIDER_CHAIN.slice(0, 2);
    const called: string[] = [];

    const out = await runWithProviderFailover(
      candidates,
      async (spec, model) => {
        called.push(`${spec.provider}:${spec.model}`);
        if (spec.model === candidates[0].model) {
          const err = Object.assign(new Error("429 Too Many Requests"), { statusCode: 429 });
          throw err;
        }
        return generateText({ model, prompt: "hi" });
      },
      () => createScriptedMockModel([() => mockTextResult("hello from backup")])
    );

    expect(called).toEqual([
      `${candidates[0].provider}:${candidates[0].model}`,
      `${candidates[1].provider}:${candidates[1].model}`,
    ]);
    expect(out.failovers).toBe(1);
    expect(out.spec.model).toBe(candidates[1].model);
    expect(out.result.text).toBe("hello from backup");
    expect(isCircuitOpen(candidates[0].provider, candidates[0].model)).toBe(true);
  });

  it("does not swallow non-retryable 400 errors", async () => {
    const candidates = DEFAULT_PROVIDER_CHAIN.slice(0, 2);
    await expect(
      runWithProviderFailover(
        candidates,
        async () => {
          throw Object.assign(new Error("Invalid schema"), { statusCode: 400 });
        },
        () => createScriptedMockModel([() => mockTextResult("unreachable")])
      )
    ).rejects.toThrow("Invalid schema");
  });

  it("refuses GENIE_MOCK_LLM in production", () => {
    process.env.GENIE_MOCK_LLM = "1";
    process.env.VERCEL_ENV = "production";
    expect(() => isMockLlmEnabled()).toThrow("GENIE_MOCK_LLM is not allowed in production.");
  });

  it("computes estimated list-price USD cost from token counts", () => {
    const cost = estimateListCostUsd(DEFAULT_PROVIDER_CHAIN[0], 2000, 500);
    expect(cost).toBeCloseTo(0.0004, 6);
  });
});
