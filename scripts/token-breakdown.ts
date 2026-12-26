import type { LanguageModelV3CallOptions, LanguageModelV3GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV3 } from "ai/test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { runGenieTurn } from "../src/server/genie/agent";
import { emptyConversationState } from "../src/server/genie/state";
import { createEvalToken } from "../src/server/services/auth";
import { getProfile } from "../src/server/services/profile";

async function startLocalServer(port: number): Promise<() => Promise<void>> {
  const child = spawn("npx", ["next", "start", "-p", String(port)], {
    stdio: "ignore",
    env: process.env,
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) {
        return async () => {
          child.kill("SIGTERM");
        };
      }
    } catch {
      // keep waiting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  child.kill("SIGTERM");
  throw new Error("Timed out waiting for local server.");
}

function loadEnvLocal() {
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (!m) continue;
    const key = m[1].trim();
    const val = m[2].trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

function estTokens(val: unknown): number {
  const text = typeof val === "string" ? val : JSON.stringify(val ?? "");
  return Math.ceil(text.length / 4);
}

interface CallRow {
  call: number;
  system: number;
  tools: number;
  history: number;
  toolResults: number;
  total: number;
}

function measureCallOptions(callNum: number, opts: LanguageModelV3CallOptions): CallRow {
  let systemChars = 0;
  let historyChars = 0;
  let toolResultsChars = 0;

  for (const msg of opts.prompt ?? []) {
    if (msg.role === "system") {
      systemChars += JSON.stringify(msg.content).length;
    } else if (msg.role === "tool") {
      toolResultsChars += JSON.stringify(msg.content).length;
    } else {
      historyChars += JSON.stringify(msg.content).length;
    }
  }

  const toolsTokens = estTokens(opts.tools ?? []);
  const system = Math.ceil(systemChars / 4);
  const history = Math.ceil(historyChars / 4);
  const toolResults = Math.ceil(toolResultsChars / 4);
  return {
    call: callNum,
    system,
    tools: toolsTokens,
    history,
    toolResults,
    total: system + toolsTokens + history + toolResults,
  };
}

async function main() {
  const port = 3199;
  const stopServer = await startLocalServer(port);
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const { token } = await createEvalToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    const profRes = await fetch(`${baseUrl}/api/profile`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const profJson = (await profRes.json()) as {
      data: {
        user_id: string;
        city: string;
        diet: string;
        allergens: string[];
        default_budget: number | null;
      };
    };
    const profile = await getProfile(profJson.data.user_id);

    const rows: CallRow[] = [];
    let stepIdx = 0;

    const scriptedSteps: Array<() => LanguageModelV3GenerateResult> = [
      () => ({
        content: [
          {
            type: "tool-call",
            toolCallId: "c1",
            toolName: "search_restaurants",
            input: JSON.stringify({ min_spice: 3, max_price: 300, max_eta: 30 }),
          },
        ],
        finishReason: { unified: "tool-calls", raw: "tool-calls" },
        usage: {
          inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 20, text: 0, reasoning: 0 },
        },
        warnings: [],
      }),
      () => ({
        content: [
          {
            type: "tool-call",
            toolCallId: "c2",
            toolName: "add_to_cart",
            input: JSON.stringify({ dish_id: "D0001", quantity: 1 }),
          },
        ],
        finishReason: { unified: "tool-calls", raw: "tool-calls" },
        usage: {
          inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 20, text: 0, reasoning: 0 },
        },
        warnings: [],
      }),
      () => ({
        content: [
          {
            type: "tool-call",
            toolCallId: "c3",
            toolName: "preview_order",
            input: JSON.stringify({ max_total: 300, max_eta: 30 }),
          },
        ],
        finishReason: { unified: "tool-calls", raw: "tool-calls" },
        usage: {
          inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 20, text: 0, reasoning: 0 },
        },
        warnings: [],
      }),
      () => ({
        content: [
          {
            type: "text",
            text: "Preview ready: Mysore Masala Dosa for ₹343. Say yes to place.",
          },
        ],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 20, text: 20, reasoning: 0 },
        },
        warnings: [],
      }),
    ];

    const spyModel = new MockLanguageModelV3({
      provider: "mock",
      modelId: "spy-breakdown",
      doGenerate: async (opts) => {
        const idx = Math.min(stepIdx, scriptedSteps.length - 1);
        rows.push(measureCallOptions(stepIdx + 1, opts));
        stepIdx += 1;
        return scriptedSteps[idx]();
      },
    });

    const convId = "00000000-0000-0000-0000-000000000001";
    await runGenieTurn(
      {
        profile: {
          userId: profile.user_id,
          city: profile.city,
          diet: profile.diet,
          allergens: profile.allergens,
          defaultBudget: profile.default_budget,
        },
        conversationId: convId,
        message: "order something spicy under 300 that arrives in 30 minutes, no peanuts",
        history: [
          { role: "user", content: "hi" },
          { role: "assistant", content: "What kind of food would you like?" },
        ],
        state: emptyConversationState(convId),
        cartItemCount: 0,
        mcpUrl: `${baseUrl}/mcp`,
      },
      {
        model: spyModel,
        skipDbLog: true,
      }
    );

    console.log("\nCall | System | Tools | History | Tool Results | Total Est Tokens");
    console.log("---|---|---|---|---|---");
    for (const r of rows) {
      console.log(
        `${r.call} | ${r.system} | ${r.tools} | ${r.history} | ${r.toolResults} | ${r.total}`
      );
    }
    const sum = rows.reduce((s, r) => s + r.total, 0);
    const avg = rows.length ? Math.round(sum / rows.length) : 0;
    const max = Math.max(...rows.map((r) => r.total));
    console.log(`\nSummary: calls=${rows.length}, avg=${avg}, max=${max}, total=${sum}`);
  } finally {
    await stopServer();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
