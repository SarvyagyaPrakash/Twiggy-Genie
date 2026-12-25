# Twiggy Genie — SafeTable (`v1.0.0`)

An AI-assisted food ordering web app, stateless MCP server, and deterministic safety engine across 6 Indian cities (`120` restaurants, `3,000` dishes). Every dietary rule, allergen check, budget limit, and order confirmation is enforced in TypeScript and Postgres transactions—the language model can suggest, search, and prepare, but it can never place an order on its own or leak unsafe dishes.

**Live App:** [https://twiggy-genie-sooty.vercel.app](https://twiggy-genie-sooty.vercel.app)

---

## Try it in 30 seconds

1. **Instant Guest Session (no signup):** Visit [`/try`](https://twiggy-genie-sooty.vercel.app/try), pick your city, diet, and allergens, and start chatting on `/genie` in ~20 seconds.
2. **Eval Bearer Token (`curl`):**
   ```bash
   curl -sS -X POST https://twiggy-genie-sooty.vercel.app/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
   ```
3. **Connect any MCP Client (5-line config):**
   ```json
   {
     "mcpServers": {
       "twiggy-genie": {
         "url": "https://twiggy-genie-sooty.vercel.app/mcp",
         "headers": { "Authorization": "Bearer ${env:TWIGGY_TOKEN}" }
       }
     }
   }
   ```

---

## Screenshots

| Landing Page                                    | Genie Chat, Suggestions, Voice & Order Preview              |
| ----------------------------------------------- | ----------------------------------------------------------- |
| ![Twiggy Genie Home](docs/screenshots/home.png) | ![Twiggy Genie Preview](docs/screenshots/genie-preview.png) |

---

## Features & Honest Status

| Feature                                                                                                        | Status | Details                                                                         |
| -------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------- |
| SafeTable safety engine (diet, 7 canonical allergens + synonyms, stricter wins, budget, city, open check, ETA) | Done   | Pure functions in `src/server/safety/*` tested by 31 unit tests                 |
| Neon Postgres + Drizzle schema & migrations (`21` tables, 6 migrations)                                        | Done   | Seeded with `120` restaurants (`9` closed) and `3,000` dishes                   |
| Auth, guest try flow (`/try`), profile dropdown, & Bearer tokens (`/connect`)                                  | Done   | `HttpOnly; SameSite=Lax` cookies, HMAC-SHA256 tokens, `Origin` check            |
| Commerce API (`/api/restaurants/*`, `/api/cart/*`, `/api/orders/*`)                                            | Done   | Strips `description` everywhere; transactional confirmation locking             |
| Stateless Streamable HTTP MCP Server (`/mcp`, 12 tools, `v1.0.0`)                                              | Done   | Passes `24/24` `mcp:e2e` scenarios; zero nullable array schemas                 |
| Genie AI Chat (`/genie`, streaming SSE + JSON, live tool trace **G1**)                                         | Done   | Connects via `@ai-sdk/mcp` using short-lived `gi_` internal token               |
| Provider failover chain & Quick Order fallback (`₹0` free tiers)                                               | Done   | Google Gemini → Groq → OpenRouter with circuit breaker & 500k daily cap         |
| Preference memory & safe reorder (**G2**)                                                                      | Done   | `recall_usual`, `POST /api/orders/[id]/reorder`, typo-tolerant matching         |
| Live order status tracking (**G3**)                                                                            | Done   | `GET /api/orders/[id]/stream` SSE with `Last-Event-ID` & 3s polling fallback    |
| Hinglish (`evals/hinglish.json`) & Web Speech Voice (`VoiceBar`)                                               | Done   | Hindi affirmations/negations/quantities, `en-IN`/`hi-IN` mic, 1.5s cancel guard |
| IST time-of-day & Open-Meteo weather suggestions (`GET /api/suggestions`)                                      | Done   | 3 safe chips per session, 30-min cache, 3s timeout fallback                     |
| Group Table Mode (`/t/<token>` public guest view + host panel)                                                 | Done   | Max 8 members, 20 items/member, DB rate limits, shared-dish re-check            |

---

## Architecture Overview

```mermaid
flowchart LR
  UI["Web UI (/genie, /t/token, /try)"] --> API["Next.js App Routes (/api/*)"]
  Ext["MCP Clients (Claude / Cursor / Inspector)"] --> MCP["/mcp (12 Tools, v1.0.0)"]
  API --> Genie["Genie Agent + Deterministic Guards"]
  Genie -->|"@ai-sdk/mcp (gi_ token)"| MCP
  Genie --> Local["Local Tools (recall_usual, suggestions, tables)"]
  Genie --> LLM["Provider Chain (Gemini -> Groq -> OpenRouter)"]
  API --> Services["Shared Services (src/server/services/*)"]
  MCP --> Services
  Local --> Services
  Services --> Safety["Pure Safety Rules (src/server/safety/*)"]
  Services --> DB["Neon Postgres (21 Tables)"]
  Services --> Meteo["Open-Meteo Weather API"]
```

Full sequence and failover diagrams live in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Local Setup & Environment Variables

1. **Install dependencies (Node 22+ required):**
   ```bash
   npm install
   ```
2. **Copy `.env.example` to `.env.local` and fill in values (never commit `.env.local`):**
   ```bash
   cp .env.example .env.local
   ```

| Variable Name                  | Purpose                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                 | Neon Postgres pooled connection string. Any exported shell `DATABASE_URL` overrides `.env.local`.                               |
| `AUTH_SECRET`                  | Random 32+ character secret used for HMAC-SHA256 hashing of session/bearer tokens, confirmation IDs, and `gi_` internal tokens. |
| `SIM_STEP_SECONDS`             | Deterministic simulated order progression step interval in seconds (default `30`).                                              |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Google AI Studio free-tier API key (`gemini-flash-lite-latest`, `gemini-2.5-flash`).                                            |
| `GROQ_API_KEY`                 | Groq free-tier API key (`openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`).                                       |
| `OPENROUTER_API_KEY`           | OpenRouter free-tier API key (`recursive/flint-v1.1:free`).                                                                     |
| `GENIE_MOCK_LLM`               | Set to `"1"` only in local/CI automated tests to use the scripted mock model (refused if `VERCEL_ENV=production`).              |
| `GENIE_DAILY_TOKEN_BUDGET`     | Global daily token ceiling across LLM providers (defaults to `500000`).                                                         |

3. **Migrate and seed the database:**
   ```bash
   npm run db:migrate
   npm run db:seed
   npm run db:seed:demo
   ```
4. **Run the app:**
   ```bash
   npm run dev
   ```

---

## Demo Test Accounts (Seeded Demo Data)

Run `npm run db:seed:demo` to populate the 3 clearly labelled demo accounts (password `DemoUser#2026`, with sample past `DELIVERED` orders for trying **Reorder** and `recall_usual`):

| Email                     | City      | Diet     | Allergens       | Default Budget |
| ------------------------- | --------- | -------- | --------------- | -------------- |
| `demo.veg@twiggy.test`    | Bengaluru | `veg`    | `["peanut"]`    | ₹600           |
| `demo.jain@twiggy.test`   | Mumbai    | `jain`   | `["dairy"]`     | ₹800           |
| `demo.nonveg@twiggy.test` | Chennai   | `nonveg` | `["shellfish"]` | ₹1000          |

---

## Tests, Evals & MCP Scripts

```bash
npm run format:check
npm run lint
npm run typecheck
npm test                  # 23 Vitest files (131 unit + integration tests)
npm run build             # Builds production Next.js bundle without DB connection
npm run e2e               # Playwright headless smoke + 375px layout audit
npm run mcp:smoke -- http://127.0.0.1:3000
npm run mcp:e2e -- http://127.0.0.1:3000
npm run eval -- --url http://127.0.0.1:3000 --intents all --delay-ms 2500
npm run eval -- --url http://127.0.0.1:3000 --file evals/hinglish.json
```

---

## Eval Results Summary

Evaluated against real free-tier Gemini and Groq models on compiled local `next start` (`evals/results/`):

| Run                       | Date       | Commit                            | Dataset                      |               Success | Constraint Violations | Avg / p95 Tools | Median / p95 Latency | Cost (Actual / Est. List USD) |
| ------------------------- | ---------- | --------------------------------- | ---------------------------- | --------------------: | --------------------: | --------------: | -------------------: | ----------------------------- |
| Baseline                  | 2026-12-23 | `3c65151`                         | Intents `1..13`              |      `8/13` (`61.5%`) |                   `0` |     `4.46 / 17` |      `21.1s / 65.4s` | `₹0` / `$0.001105/task`       |
| Step 6 Fix                | 2026-12-23 | `3c65151`                         | Intents `1..13`              |     `12/13` (`92.3%`) |                   `0` |      `2.46 / 7` |      `17.8s / 37.9s` | `₹0` / `$0.000675/task`       |
| Hinglish Eval             | 2026-12-24 | `9b28a5d`                         | `evals/hinglish.json` (`10`) |      `10/10` (`100%`) |                   `0` |      `2.70 / 7` |       `6.5s / 24.7s` | `₹0` / `$0.000769/task`       |
| 40-Intent Run 1           | 2026-12-24 | `666d86a`                         | `data/intents.json` (`40`)   |     `34/40` (`85.0%`) |          `2` (budget) |     `3.42 / 10` |       `7.8s / 22.6s` | `₹0` / `$0.001021/task`       |
| **Final 40-Intent Run 2** | 2026-12-24 | `666d86a` + guard fix (`7574675`) | `data/intents.json` (`40`)   | **`37/40` (`92.5%`)** |               **`0`** |  **`2.42 / 4`** |       `9.7s / 19.4s` | **`₹0` / `$0.000690/task`**   |

Full iteration breakdown, failure analyses, and commit history live in [docs/EVALS.md](docs/EVALS.md).

---

## Honest Limits

- **Free-tier LLM quotas & latency:** Runs solely on free tiers (Google AI Studio, Groq, OpenRouter) capped at `500k` tokens/day by default. Estimated USD figures are list-price reference calculations only; real spend is `₹0`.
- **Dataset coverage:** Pune and Delhi have `0` Biryani dishes in `data/dishes.json`. In intents `#5`, `#15`, and `#29`, Genie refuses/asks instead of silently ordering another dish (`0` violations).
- **Browser speech support:** Web Speech voice input requires Chrome/Edge (`SpeechRecognition`/`webkitSpeechRecognition`). Firefox and unsupported browsers see a friendly notice and keep text chat working. Chrome sends speech audio to Google's recognizer; Twiggy Genie never stores audio.
- **Weather source:** [Weather data by Open-Meteo.com](https://open-meteo.com/) (free, no key, cached `30m` per city, `3s` timeout fallback to IST time-of-day only).
- **Table links & OAuth:** Group Table links (`/t/<token>`) expire after `24` hours; `/mcp` uses revocable Bearer tokens rather than interactive OAuth.

---

## Documentation & License

- Architecture & security model: [ARCHITECTURE.md](ARCHITECTURE.md)
- MCP Server tool reference: [docs/MCP.md](docs/MCP.md)
- Evaluations & hardening report: [docs/EVALS.md](docs/EVALS.md)
- Manual & automated verification log: [docs/PART3_VERIFICATION.md](docs/PART3_VERIFICATION.md)
- 1-page interview study sheet: [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md)
- Learning log: [docs/LEARNING.md](docs/LEARNING.md)
- Honest AI usage log: [docs/AI_USAGE.md](docs/AI_USAGE.md)
- License: [MIT License](LICENSE)
