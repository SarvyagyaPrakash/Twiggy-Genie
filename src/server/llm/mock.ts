import type { LanguageModelV3GenerateResult, LanguageModelV3StreamResult } from "@ai-sdk/provider";
import { MockLanguageModelV3, simulateReadableStream } from "ai/test";

export function isMockLlmEnabled(): boolean {
  const raw = process.env.GENIE_MOCK_LLM?.trim().toLowerCase();
  const enabled = raw === "1" || raw === "true";
  if (!enabled) return false;
  const hasVercel = Boolean(process.env.VERCEL?.trim());
  const hasVercelEnv = Boolean(process.env.VERCEL_ENV?.trim());
  const isProdWithoutHarness =
    process.env.NODE_ENV === "production" && process.env.E2E_LOCAL_HARNESS !== "1";
  if (hasVercel || hasVercelEnv || isProdWithoutHarness) {
    throw new Error("GENIE_MOCK_LLM is not allowed in production or Vercel environments.");
  }
  return true;
}

export function createScriptedMockModel(
  steps: Array<
    (callIndex: number) => LanguageModelV3GenerateResult | Promise<LanguageModelV3GenerateResult>
  >
): MockLanguageModelV3 {
  let index = 0;
  return new MockLanguageModelV3({
    provider: "mock",
    modelId: "mock-genie-v1",
    doGenerate: async () => {
      const fn = steps[Math.min(index, steps.length - 1)];
      const cur = index;
      index += 1;
      return fn(cur);
    },
    doStream: async () => {
      const fn = steps[Math.min(index, steps.length - 1)];
      const cur = index;
      index += 1;
      const res = await fn(cur);
      const chunks: Array<Record<string, unknown>> = [{ type: "stream-start", warnings: [] }];
      for (const part of res.content) {
        if (part.type === "text") {
          chunks.push({ type: "text-start", id: "t1" });
          chunks.push({ type: "text-delta", id: "t1", delta: part.text });
          chunks.push({ type: "text-end", id: "t1" });
        } else if (part.type === "tool-call") {
          chunks.push(part);
        }
      }
      chunks.push({
        type: "finish",
        finishReason: res.finishReason,
        usage: res.usage,
      });
      return {
        stream: simulateReadableStream({ chunks }) as LanguageModelV3StreamResult["stream"],
      };
    },
  });
}

export function mockTextResult(text: string): LanguageModelV3GenerateResult {
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: "stop", raw: "stop" },
    usage: {
      inputTokens: { total: 40, noCache: 40, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 12, text: 12, reasoning: 0 },
    },
    warnings: [],
  };
}
