import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createMCPClient } from "@ai-sdk/mcp";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText, stepCountIs } from "ai";

function loadEnvLocal(): void {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (!m) continue;
    const key = m[1].trim();
    const val = m[2].trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

interface ProbeRow {
  provider: string;
  model: string;
  supportsTools: boolean;
  answeredCorrectly: boolean;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  rateLimit: string;
  note: string;
}

async function listGroqModels(apiKey: string): Promise<string[]> {
  const res = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { data?: Array<{ id: string; active?: boolean }> };
  const ids = (data.data ?? [])
    .filter((m) => m.active !== false)
    .map((m) => m.id)
    .filter((id) => /llama|qwen|gpt-oss|kimi|deepseek/i.test(id) && !/guard|whisper|tts/i.test(id));
  // Prefer fast/capable tool-calling models first
  return ids.slice(0, 5);
}

async function listGoogleModels(apiKey: string): Promise<string[]> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
  };
  const ids = (data.models ?? [])
    .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter(
      (id) =>
        /gemini/i.test(id) &&
        /flash/i.test(id) &&
        !/image|tts|audio|live|thinking-exp|computer-use|robotics/i.test(id)
    );
  // Put stable/lite models up front
  const preferred = [
    ...ids.filter((id) => /2\.5-flash-lite|2\.0-flash-lite/i.test(id)),
    ...ids.filter((id) => /2\.5-flash$|2\.0-flash$/i.test(id)),
    ...ids,
  ];
  return [...new Set(preferred)].slice(0, 4);
}

async function listOpenRouterFreeModels(apiKey: string): Promise<string[]> {
  const res = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    data?: Array<{ id: string; supported_parameters?: string[] }>;
  };
  const ids = (data.data ?? [])
    .filter((m) => m.id.endsWith(":free") && (m.supported_parameters ?? []).includes("tools"))
    .map((m) => m.id);
  const preferred = [...ids.filter((id) => /qwen|llama|gemini|mistral|gpt-oss/i.test(id)), ...ids];
  return [...new Set(preferred)].slice(0, 4);
}

async function startLocalServer(port: number): Promise<() => void> {
  const proc = spawn("npx", ["next", "start", "-p", String(port)], {
    stdio: "ignore",
    env: { ...process.env },
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) {
        return () => {
          proc.kill("SIGTERM");
        };
      }
    } catch {
      // wait for server
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  proc.kill("SIGTERM");
  throw new Error("Local server failed to start for llm-probe");
}

function formatRateHeaders(headers: Record<string, string> | undefined): string {
  if (!headers) return "-";
  const picked = Object.entries(headers)
    .filter(([k]) => /ratelimit|retry-after/i.test(k))
    .slice(0, 3)
    .map(([k, v]) => `${k.replace(/^x-ratelimit-/i, "")}=${v}`);
  return picked.length > 0 ? picked.join(", ") : "-";
}

async function probeModel(
  provider: string,
  modelId: string,
  model: Parameters<typeof generateText>[0]["model"],
  tools: Awaited<ReturnType<Awaited<ReturnType<typeof createMCPClient>>["tools"]>>
): Promise<ProbeRow> {
  const t0 = Date.now();
  try {
    const res = await generateText({
      model,
      tools,
      stopWhen: stepCountIs(2),
      system:
        "You are a concise food-ordering assistant. Use search_restaurants when asked to find food.",
      prompt: "Find vegetarian restaurants in Bengaluru with dishes under 300 rupees.",
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(20_000),
    });
    const calledSearch = res.steps.some((s) =>
      (s.toolCalls ?? []).some((tc) => tc.toolName === "search_restaurants")
    );
    const hasText = res.text.trim().length > 0;
    const rateLimit = formatRateHeaders(res.response?.headers);
    return {
      provider,
      model: modelId,
      supportsTools: calledSearch,
      answeredCorrectly: calledSearch && hasText,
      latencyMs: Date.now() - t0,
      promptTokens: res.totalUsage?.inputTokens ?? 0,
      completionTokens: res.totalUsage?.outputTokens ?? 0,
      rateLimit,
      note: calledSearch ? "ok" : "no tool call",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      provider,
      model: modelId,
      supportsTools: false,
      answeredCorrectly: false,
      latencyMs: Date.now() - t0,
      promptTokens: 0,
      completionTokens: 0,
      rateLimit: "-",
      note: msg.replace(/\s+/g, " ").slice(0, 80),
    };
  }
}

async function main(): Promise<void> {
  loadEnvLocal();
  const port = 3111;
  const baseUrl = process.env.PROBE_BASE_URL || `http://127.0.0.1:${port}`;
  const stopServer = process.env.PROBE_BASE_URL ? () => {} : await startLocalServer(port);

  try {
    const tokRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" }),
    });
    const { token } = (await tokRes.json()) as { token: string };

    const mcpClient = await createMCPClient({
      transport: {
        type: "http",
        url: `${baseUrl}/mcp`,
        headers: { Authorization: `Bearer ${token}` },
      },
    });
    const tools = await mcpClient.tools();

    const rows: ProbeRow[] = [];

    if (process.env.GROQ_API_KEY) {
      const groq = createGroq({ apiKey: process.env.GROQ_API_KEY });
      const models = await listGroqModels(process.env.GROQ_API_KEY);
      for (const m of models) {
        rows.push(await probeModel("groq", m, groq(m), tools));
      }
    }

    if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      const google = createGoogleGenerativeAI({
        apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
      });
      const models = await listGoogleModels(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
      for (const m of models) {
        rows.push(await probeModel("google", m, google(m), tools));
      }
    }

    if (process.env.OPENROUTER_API_KEY) {
      const openrouter = createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY });
      const models = await listOpenRouterFreeModels(process.env.OPENROUTER_API_KEY);
      for (const m of models) {
        rows.push(await probeModel("openrouter", m, openrouter(m), tools));
      }
    }

    await mcpClient.close();

    console.log(
      "\nProvider | Model | Tools | Correct | Latency (ms) | Prompt Tok | Out Tok | Rate Limit | Note"
    );
    console.log("---|---|---|---|---|---|---|---|---");
    for (const r of rows) {
      console.log(
        `${r.provider} | ${r.model} | ${r.supportsTools} | ${r.answeredCorrectly} | ${r.latencyMs} | ${r.promptTokens} | ${r.completionTokens} | ${r.rateLimit} | ${r.note}`
      );
    }
  } finally {
    stopServer();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
