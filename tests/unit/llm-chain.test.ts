import { generateText } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  const prevVercel = process.env.VERCEL;
  const prevHarness = process.env.E2E_LOCAL_HARNESS;

  afterEach(() => {
    resetCircuitBreakers();
    vi.unstubAllEnvs();
    process.env.GENIE_MOCK_LLM = prevMock;
    process.env.VERCEL_ENV = prevVercelEnv;
    process.env.VERCEL = prevVercel;
    process.env.E2E_LOCAL_HARNESS = prevHarness;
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

  it("fails over on model tool-call hallucination 400 and transient fetch errors", async () => {
    const candidates = DEFAULT_PROVIDER_CHAIN.slice(0, 3);
    const called: string[] = [];

    const out = await runWithProviderFailover(
      candidates,
      async (spec, model) => {
        called.push(spec.model);
        if (spec.model === candidates[0].model) {
          throw Object.assign(
            new Error(
              "Tool call validation failed: attempted to call tool 'commentary' which was not in request.tools"
            ),
            { statusCode: 400 }
          );
        }
        if (spec.model === candidates[1].model) {
          throw new TypeError("fetch failed");
        }
        return generateText({ model, prompt: "hi" });
      },
      () => createScriptedMockModel([() => mockTextResult("recovered on 3rd provider")])
    );

    expect(called).toEqual([candidates[0].model, candidates[1].model, candidates[2].model]);
    expect(out.failovers).toBe(2);
    expect(out.result.text).toBe("recovered on 3rd provider");
    expect(isCircuitOpen(candidates[0].provider, candidates[0].model)).toBe(true);
    expect(isCircuitOpen(candidates[1].provider, candidates[1].model)).toBe(true);
  });

  it("refuses GENIE_MOCK_LLM on Vercel, VERCEL_ENV, or production without E2E_LOCAL_HARNESS=1", () => {
    process.env.GENIE_MOCK_LLM = "1";

    process.env.VERCEL = "1";
    delete process.env.VERCEL_ENV;
    expect(() => isMockLlmEnabled()).toThrow("GENIE_MOCK_LLM is not allowed");

    delete process.env.VERCEL;
    process.env.VERCEL_ENV = "preview";
    expect(() => isMockLlmEnabled()).toThrow("GENIE_MOCK_LLM is not allowed");

    process.env.VERCEL_ENV = "production";
    expect(() => isMockLlmEnabled()).toThrow("GENIE_MOCK_LLM is not allowed");

    delete process.env.VERCEL_ENV;
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.E2E_LOCAL_HARNESS;
    expect(() => isMockLlmEnabled()).toThrow("GENIE_MOCK_LLM is not allowed");

    process.env.E2E_LOCAL_HARNESS = "1";
    expect(isMockLlmEnabled()).toBe(true);

    // Even with E2E_LOCAL_HARNESS=1, Vercel must still refuse
    process.env.VERCEL = "1";
    expect(() => isMockLlmEnabled()).toThrow("GENIE_MOCK_LLM is not allowed");

    process.env.GENIE_MOCK_LLM = "0";
    expect(isMockLlmEnabled()).toBe(false);
  });

  it("computes estimated list-price USD cost from token counts", () => {
    const cost = estimateListCostUsd(DEFAULT_PROVIDER_CHAIN[0], 2000, 500);
    expect(cost).toBeCloseTo(0.0004, 6);
  });

  it("skips models whose TPM limit is below estimated prompt tokens and handles 413 vs 503 GENIE_BUSY", async () => {
    const candidates = [
      { ...DEFAULT_PROVIDER_CHAIN[1], defaultTpmLimit: 8000 }, // groq 8k TPM
      { ...DEFAULT_PROVIDER_CHAIN[0], defaultTpmLimit: 250000 }, // gemini 250k TPM
    ];
    const called: string[] = [];

    const ok = await runWithProviderFailover(
      candidates,
      async (spec, model) => {
        called.push(spec.model);
        return generateText({ model, prompt: "hi" });
      },
      () => createScriptedMockModel([() => mockTextResult("handled big prompt")]),
      10_000
    );
    expect(called).toEqual([candidates[1].model]);
    expect(ok.failovers).toBe(1);

    // Exhausted providers return 503 GENIE_BUSY with quick_order: true
    await expect(
      runWithProviderFailover(
        [candidates[1]],
        async () => {
          throw Object.assign(new Error("429 rate limit"), { statusCode: 429 });
        },
        () => createScriptedMockModel([() => mockTextResult("unreachable")]),
        2000
      )
    ).rejects.toMatchObject({
      status: 503,
      code: "GENIE_BUSY",
      details: { quick_order: true },
    });

    // 413 records TPM limit without tripping 60s breaker
    resetCircuitBreakers();
    const c413 = [
      { ...DEFAULT_PROVIDER_CHAIN[0], defaultTpmLimit: 250000 },
      { ...DEFAULT_PROVIDER_CHAIN[4], defaultTpmLimit: 250000 },
    ];
    const res413 = await runWithProviderFailover(
      c413,
      async (spec, model) => {
        if (spec.model === c413[0].model) {
          throw Object.assign(new Error("Request too large. Limit 6000, Requested 7500"), {
            statusCode: 413,
          });
        }
        return generateText({ model, prompt: "hi" });
      },
      () => createScriptedMockModel([() => mockTextResult("ok after 413")]),
      7500
    );
    expect(res413.spec.model).toBe(c413[1].model);
    expect(isCircuitOpen(c413[0].provider, c413[0].model)).toBe(false);
  });
});
