export type RequirementStatus = "Working" | "Partly tested" | "Not done";

export interface RequirementRow {
  code: string;
  requirement: string;
  status: RequirementStatus;
  statusNote: string;
  readmeArea: string;
  readmeStatus: string;
  liveLabel: string;
  liveHref: string;
  codePaths: readonly string[];
}

export const REQUIREMENT_ROWS: readonly RequirementRow[] = [
  {
    code: "M1",
    requirement:
      "Signup, login, 20s guest session, and profile (city, address, diet, allergens, budget)",
    status: "Working",
    statusNote: "Per-user profiles, carts, and orders isolated in Postgres.",
    readmeArea: "SafeTable rules & Commerce API",
    readmeStatus: "Done",
    liveLabel: "Try Guest",
    liveHref: "/try",
    codePaths: [
      "src/app/api/auth/signup/route.ts",
      "src/app/api/auth/login/route.ts",
      "src/app/api/try/route.ts",
      "src/app/api/profile/route.ts",
    ],
  },
  {
    code: "M2",
    requirement:
      "Commerce API: filters, ETA (prep + travel), menus, carts, closed-kitchen block, order simulator",
    status: "Working",
    statusNote: "120 restaurants, 3,000 dishes, 5-stage deterministic simulator.",
    readmeArea: "SafeTable rules & Commerce API",
    readmeStatus: "Done",
    liveLabel: "Orders",
    liveHref: "/orders",
    codePaths: [
      "src/server/services/catalog.ts",
      "src/server/services/cart.ts",
      "src/server/services/orders.ts",
      "src/server/services/simulator.ts",
    ],
  },
  {
    code: "M3",
    requirement:
      "Remote Streamable HTTP MCP server (/mcp) with Bearer auth and confirmation-gated place_order",
    status: "Working",
    statusNote: "12 typed Zod schemas, verified with MCP Inspector and 24-scenario trap suite.",
    readmeArea: "Stateless MCP server (`/mcp`)",
    readmeStatus: "Done",
    liveLabel: "Connect AI",
    liveHref: "/connect",
    codePaths: [
      "src/app/mcp/route.ts",
      "src/server/mcp/register.ts",
      "src/server/mcp/auth.ts",
      "src/server/mcp/tools/orders.ts",
    ],
  },
  {
    code: "M4",
    requirement:
      "Genie agent using MCP tools with multi-turn edits, 1 question when vague, preview before yes",
    status: "Working",
    statusNote: "Calls /mcp over short-lived gi_ token with deterministic fast-paths.",
    readmeArea: "Genie chat (`/genie`, G1/G2/G3)",
    readmeStatus: "Done",
    liveLabel: "Genie Chat",
    liveHref: "/genie",
    codePaths: [
      "src/server/genie/agent.ts",
      "src/server/genie/fast-paths.ts",
      "src/server/genie/state.ts",
    ],
  },
  {
    code: "M5",
    requirement:
      "Guardrails in server code: allergens, diet, > ₹2,000 acknowledgement, injection isolation",
    status: "Working",
    statusNote: "Verified live on this Proof Board across 12 isolated browser tests.",
    readmeArea: "SafeTable rules & Commerce API",
    readmeStatus: "Done",
    liveLabel: "Try attacks",
    liveHref: "#attacks",
    codePaths: [
      "src/server/safety/allergens.ts",
      "src/server/safety/diet.ts",
      "src/server/safety/money.ts",
      "src/server/genie/guards.ts",
    ],
  },
  {
    code: "M6",
    requirement:
      "End-to-end eval harness (40 intents) reporting success, violations, tool calls, latency, cost",
    status: "Working",
    statusNote: "31/40 live run (0 violations; 3 dataset-limited biryani gaps in Pune/Delhi).",
    readmeArea: "40-intent eval (`data/intents.json`)",
    readmeStatus:
      "Live `vercel.app` (`1a06e75`, `2026-12-26`): **31/40 (77.5%)**, **0 violations** (`agent_failure=6`, `provider_exhausted=0`, `data_limited=3`; `#13`/`#35` PASS)",
    liveLabel: "Eval results",
    liveHref: "#evals",
    codePaths: [
      "scripts/eval.ts",
      "data/intents.json",
      "docs/EVALS.md",
      "evals/results/2026-12-26T16-57-06.json",
    ],
  },
  {
    code: "G1",
    requirement: "Streaming chat replies with readable tool-call trace badges and live cart panel",
    status: "Working",
    statusNote: "Streams SSE trace, text, and done events in Genie.",
    readmeArea: "Genie chat (`/genie`, G1/G2/G3)",
    readmeStatus: "Done",
    liveLabel: "Genie Chat",
    liveHref: "/genie",
    codePaths: [
      "src/app/api/genie/chat/route.ts",
      "src/components/genie/ToolTraceList.tsx",
      "src/components/genie/CartPanel.tsx",
    ],
  },
  {
    code: "G2",
    requirement: "Preference memory from past orders (recall_usual and safe one-click reorder)",
    status: "Working",
    statusNote: "Demo accounts seeded with delivered history for testing recall_usual.",
    readmeArea: "Genie chat (`/genie`, G1/G2/G3)",
    readmeStatus: "Done",
    liveLabel: "Orders",
    liveHref: "/orders",
    codePaths: [
      "src/server/services/memory.ts",
      "src/server/genie/local-tools.ts",
      "src/app/api/orders/[id]/reorder/route.ts",
    ],
  },
  {
    code: "G3",
    requirement: "Live order status pushed into the chat over Server-Sent Events (SSE)",
    status: "Working",
    statusNote: "Progresses Placed to Delivered with Last-Event-ID resume and polling fallback.",
    readmeArea: "Genie chat (`/genie`, G1/G2/G3)",
    readmeStatus: "Done",
    liveLabel: "Genie Chat",
    liveHref: "/genie",
    codePaths: [
      "src/app/api/orders/[id]/stream/route.ts",
      "src/server/services/order-stream.ts",
      "src/components/genie/OrderTrackerCard.tsx",
    ],
  },
  {
    code: "Bonus 1",
    requirement: "Hinglish & Hindi ordering fast-paths plus 10-intent Hinglish eval suite",
    status: "Working",
    statusNote: "10/10 Hinglish intents pass with 0 violations.",
    readmeArea: "Hinglish & Voice input",
    readmeStatus: "Done",
    liveLabel: "Genie Chat",
    liveHref: "/genie",
    codePaths: [
      "src/server/genie/fast-paths.ts",
      "evals/hinglish.json",
      "tests/unit/hinglish.test.ts",
    ],
  },
  {
    code: "Bonus 2",
    requirement:
      "Voice input (Groq Whisper STT with browser Web Speech fallback and spoken replies)",
    status: "Partly tested",
    statusNote:
      "Mock STT, 401/400 live checks, and Chrome mic verified; Safari MP4 path unautomated.",
    readmeArea: "Hinglish & Voice input",
    readmeStatus: "Done",
    liveLabel: "Genie Chat",
    liveHref: "/genie",
    codePaths: [
      "src/app/api/voice/transcribe/route.ts",
      "src/server/services/voice.ts",
      "src/components/genie/VoiceBar.tsx",
      "src/lib/voice.ts",
    ],
  },
  {
    code: "Bonus 3",
    requirement: "IST time-of-day and live Open-Meteo weather food suggestions",
    status: "Working",
    statusNote: "3 safe picks shown in Genie with 30-minute per-city weather cache.",
    readmeArea: "Weather suggestions & Group Table mode",
    readmeStatus: "Done",
    liveLabel: "Genie Chat",
    liveHref: "/genie",
    codePaths: ["src/server/services/suggestions.ts", "src/app/api/suggestions/route.ts"],
  },
  {
    code: "Bonus 4",
    requirement:
      "Group Table shared cart mode (/t/<token>) with per-guest allergen/diet enforcement",
    status: "Working",
    statusNote: "24h share links, 8-member limit, CSRF origin checks, and table conflict tests.",
    readmeArea: "Weather suggestions & Group Table mode",
    readmeStatus: "Done",
    liveLabel: "Genie Chat",
    liveHref: "/genie",
    codePaths: [
      "src/server/services/tables.ts",
      "src/app/t/[token]/page.tsx",
      "src/components/genie/TableHostPanel.tsx",
    ],
  },
  {
    code: "Names",
    requirement:
      "Required names kept verbatim: POST /api/eval/token, /mcp, search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order",
    status: "Working",
    statusNote: "Verified live in MCP tools/list and automated mcp:smoke checks.",
    readmeArea: "Stateless MCP server (`/mcp`)",
    readmeStatus: "Done",
    liveLabel: "API Health",
    liveHref: "/api/health",
    codePaths: [
      "src/app/api/eval/token/route.ts",
      "src/app/mcp/route.ts",
      "src/server/mcp/tools/read.ts",
      "src/server/mcp/tools/cart.ts",
      "src/server/mcp/tools/orders.ts",
    ],
  },
];
