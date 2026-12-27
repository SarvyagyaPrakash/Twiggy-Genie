<h1 align="center">
  <img src="docs/logo.png" alt="" width="102" height="102" align="absmiddle" />
  Twiggy Genie
</h1>

<p align="center">
  <img src="docs/banner.svg" alt="Twiggy Genie — SafeTable ordering with a guardrailed AI assistant and a 12-tool MCP server" width="100%" />
</p>

<p align="center">
  <a href="https://twiggy-genie-sooty.vercel.app"><b>Live app</b></a> ·
  <a href="https://twiggy-genie-sooty.vercel.app/try"><b>Try as guest</b></a> ·
  <a href="docs/MCP.md"><b>MCP docs</b></a> ·
  <a href="ARCHITECTURE.md"><b>Architecture</b></a> ·
  <a href="docs/EVALS.md"><b>Evals</b></a>
</p>

<p align="center">
  <img alt="Version 1.0.0" src="https://img.shields.io/badge/version-1.0.0-0f766e?style=flat-square" />
  <img alt="MIT License" src="https://img.shields.io/badge/license-MIT-0f766e?style=flat-square" />
  <img alt="12 MCP tools" src="https://img.shields.io/badge/MCP-12%20tools-0f766e?style=flat-square" />
  <img alt="Node 22 or newer" src="https://img.shields.io/badge/Node-22%2B-334155?style=flat-square" />
</p>

I built Twiggy Genie in five days around one rule: an AI that orders food must never put peanuts into a peanut-allergic person's cart, and it must never place an order you did not confirm. The LLM can search and suggest dishes, while plain TypeScript and Postgres transactions enforce every diet, allergy, budget, and confirmation check.

- **What it is:** A food-ordering web app (`/genie`), a 12-tool remote MCP server (`/mcp`), and a REST API (`/api/*`) across 6 Indian cities (120 restaurants, 3,000 dishes).
- **The rules I refuse to break:** Diet (`veg`, `jain`, `eggetarian`, `nonveg`), 7 allergens, and city/open-hours checks live in `src/server/safety/`. Cart writes check inline budget and ETA limits before hitting Postgres (`src/server/genie/guards.ts`). Restaurant `description` fields (8 of which carry prompt injections) are never selected or shown to the model (`src/server/services/catalog.ts`). `place_order` is hidden from the model until you confirm and locked behind a one-time `confirmation_id` in `src/server/services/orders.ts`.
- **How a food order flows:** You ask in English, Hinglish, or voice → Genie calls `/mcp` to search safe dishes, blocks any over-limit cart write, and shows a preview card → you click **Confirm order** or reply `"yes"` / `"haan kar do"` to place it.

**In 3 sentences:** Ask for "something spicy under ₹300, no peanuts, arriving in 30 minutes" in English, Hinglish, or voice across 6 Indian cities (120 restaurants, 3,000 dishes). The chat app calls our own 12-tool MCP server over HTTP and issues a one-time `confirmation_id`—like a stamped paper receipt tied to your exact basket—so nothing can be ordered until you say yes. It runs on free-tier Gemini, Groq, and OpenRouter models with a zero-LLM Quick Order backup, live SSE tracking, weather picks, and Group Table links (order progress is simulated, with no real kitchens or payments, and it costs ₹0 with no card attached anywhere).

**Jump to:** [Try it live](#try-it-live) · [What you get](#what-you-get) · [Quick start](#quick-start) · [Configuration](#configuration) · [Using it](#using-it) · [Tests and evals](#tests-evals-and-checks) · [How I used AI](#how-i-used-ai) · [Contributing](#contributing)

---

## Try it live

No clone, no keys, nothing to install.

1. **Order as a guest.** Open [twiggy-genie-sooty.vercel.app/try](https://twiggy-genie-sooty.vercel.app/try), pick a city, diet, and allergens, and you are in Genie in about 20 seconds.
2. **Mint an eval token and connect an MCP client.**

   ```bash
   curl -sS -X POST https://twiggy-genie-sooty.vercel.app/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":600}'
   ```

   Grab `token` from the response and export it:

   ```bash
   export TWIGGY_TOKEN="<token-from-response>"
   ```

   Point your MCP client at `/mcp` (Cursor format below; Claude Desktop and Claude Code snippets are in [docs/MCP.md](docs/MCP.md)):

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

3. **Check that the server and database are awake.**

   ```bash
   curl -sS https://twiggy-genie-sooty.vercel.app/api/health
   ```

4. **Try to break it.** Open [twiggy-genie-sooty.vercel.app/proof](https://twiggy-genie-sooty.vercel.app/proof) to run 12 live safety, confirmation, and isolation attacks against `/mcp`, inspect where each requirement lives, and view the latest 40-intent eval run.

| Home                                                 | Genie chat, safety receipt, suggestions, and Quick Order                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| ![Twiggy Genie home page](docs/screenshots/home.png) | ![Genie chat with cart and safety receipt](docs/screenshots/genie-preview.png) |

---

## What you get

`/genie` streams replies over SSE (with `?mode=json` for scripts), prints every MCP tool call with its duration, and turns a cart into a preview card with a safety receipt before asking for confirmation. It also includes:

- **Guest sessions** at `/try` so anyone can test diet and allergen rules without signing up.
- **Quick Order (No LLM)** on `/genie`, using the same safety services when free-tier model quotas run out.
- **Voice input** via server-side Groq Whisper (`whisper-large-v3-turbo` on `POST /api/voice/transcribe`, max 1 MB / 20s, Devanagari-to-Hinglish normalization), falling back to browser Web Speech (`SpeechRecognition`) and typing, with a 1.5s cancelable preview before sending.
- **Suggestion chips** using IST time of day and Open-Meteo weather (three safe picks per session).
- **Preference memory** (`recall_usual`) and safe reorder from `/orders`.
- **Live order tracking** over SSE with `Last-Event-ID` resume and a polling fallback.
- **Group Table Mode** via a 24-hour share link (`/t/<token>`) for up to 8 members and 20 items per member, re-checking every person's diet and allergens when restrictions change.

### Feature status

| Area                                   | Status | Implementation notes                                                                                                                 |
| -------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| SafeTable rules & Commerce API         | Done   | Pure rules in `src/server/safety/*`, transactional confirmation lock in `src/server/services/orders.ts`                              |
| Stateless MCP server (`/mcp`)          | Done   | `12` typed tools (`v1.0.0`), Bearer token auth, `/connect` token management                                                          |
| Genie chat (`/genie`, G1/G2/G3)        | Done   | `@ai-sdk/mcp` (`gi_` internal token), deterministic guards, SSE tracking, `recall_usual`                                             |
| Hinglish & Voice input                 | Done   | Hinglish fast-paths + Groq `whisper-large-v3-turbo` STT (`POST /api/voice/transcribe`) → Web Speech → typing (Chrome/Safari/Firefox) |
| Weather suggestions & Group Table mode | Done   | IST + Open-Meteo `30m` cache; `/t/<token>` 24h guest share links tested live across sessions                                         |
| Proof Board (`/proof`)                 | Done   | Browser black-box tester running 12 MCP attacks (`POST /api/eval/token` + `/mcp`), requirements map, and build-time 40-intent viewer |

**The remote MCP server (`/mcp`):** Speaks Streamable HTTP with Bearer auth (`Authorization: Bearer <token>`) and exposes 12 tools: `get_profile`, `search_restaurants`, `get_menu`, `view_cart`, `add_to_cart`, `update_cart_item`, `remove_from_cart`, `clear_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. The web chat calls `/mcp` with a 5-minute `gi_` internal token so first-party chat and external AI clients share the same schemas, guards, and argument-free logs. `/connect` issues personal tokens after sign-in (up to 5 active). Full schemas live in [docs/MCP.md](docs/MCP.md).

**Safety rules outside the prompt:** Every dish passes through `src/server/safety/` before it reaches a model or a cart:

- Diets: `veg`, `jain`, `eggetarian`, `nonveg` — stricter rules win when a group table shares a dish.
- Allergens: seven canonical allergens (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) plus synonym normalization.
- Constraints: integer rupee totals, city matching, `is_open` checks, prep + travel ETA, and inline budget caps like `"under 150"` or `"300 ke andar"`.
- Isolation: restaurant `description` fields are stripped at query time, and `sanitizeToolOutput()` scrubs injected instructions before model context.
- Confirmation: previews create a 10-minute `confirmation_id` tied to a SHA-256 `cart_hash`; placement re-checks safety and consumes the receipt once inside a `FOR UPDATE` transaction.

**Free-tier operations:** Failover runs across Google Gemini, Groq, and OpenRouter with an in-process circuit breaker, a `500,000` tokens/day global ceiling, and a scripted mock model (`GENIE_MOCK_LLM=1`, refused in production) for local and CI tests.

---

## How an order gets through

```mermaid
flowchart LR
  Ask["You: spicy veg under ₹300,<br/>no peanuts"] --> Plan["Genie plans a cart"]
  Plan --> Tools["search_restaurants → add_to_cart → preview_order"]
  Tools --> Check{"SafeTable checks<br/>diet · allergens · budget<br/>city · open status · ETA"}
  Check -->|blocked| Safe["Refusal or safe alternatives"]
  Check -->|pass| Receipt["Safety receipt +<br/>confirmation ID (10 min)"]
  Receipt --> Confirm["You click Confirm order<br/>or say yes / haan kar do"]
  Confirm --> Place["place_order<br/>locked transaction"]
```

A preview always waits for a human. `place_order` is removed from the model's tool list until a confirmation exists, and `src/server/genie/guards.ts` rejects it unless `state.confirmedConfirmationId` matches. When it runs, `src/server/services/orders.ts` locks the cart row `FOR UPDATE`, re-verifies safety against the current `cart_hash`, marks the confirmation `used_at`, creates the order, and clears the cart. Sequence diagrams for the confirmation gate and provider failover are in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Quick start

### Prerequisites

- **Node.js 22 or newer** with npm (CI builds on Node 22).
- **A Neon Postgres database** (`@neondatabase/serverless`) and its pooled `DATABASE_URL`.
- **One free-tier LLM key for Genie chat:** Google AI Studio, Groq, or OpenRouter. Quick Order, REST APIs, and MCP tools work without any LLM key.
- **Playwright Chromium** only if running `npm run e2e`: `npx playwright install chromium`.

### Setup

```bash
git clone https://github.com/SarvyagyaPrakash/Twiggy-Genie.git
cd Twiggy-Genie
npm install
cp .env.example .env.local
```

Fill in `DATABASE_URL`, `AUTH_SECRET` (e.g. `openssl rand -hex 32`), and at least one model key in `.env.local`, then run:

```bash
npm run db:migrate      # applies Drizzle migrations 0000–0006
npm run db:seed         # 120 restaurants, 3,000 dishes
npm run db:seed:demo    # optional: 3 demo accounts and past orders
npm run db:counts       # optional: verify seeded row counts
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `curl http://localhost:3000/api/health` returns `"db":"ok"` once Postgres is reachable. A `DATABASE_URL` exported in your shell overrides `.env.local`.

---

## Configuration

All variables are listed in [`.env.example`](.env.example):

| Variable                       | Needed for            | Notes                                                                                                                                  |
| ------------------------------ | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                 | Always                | Neon Postgres pooled connection string.                                                                                                |
| `AUTH_SECRET`                  | Always                | Random 32+ character secret for HMAC-SHA256 hashing of session/bearer tokens, confirmation IDs, and internal `gi_` tokens.             |
| `GOOGLE_GENERATIVE_AI_API_KEY` | One of these for chat | Google AI Studio key; chain uses `gemini-flash-lite-latest` and `gemini-2.5-flash`.                                                    |
| `GROQ_API_KEY`                 | One of these for chat | Groq key; LLM chain uses `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`, and voice STT uses `whisper-large-v3-turbo`. |
| `OPENROUTER_API_KEY`           | One of these for chat | OpenRouter key; chain ends with `recursive/flint-v1.1:free`.                                                                           |
| `SIM_STEP_SECONDS`             | No                    | Simulated order progression step in seconds. Default `30`.                                                                             |
| `GENIE_DAILY_TOKEN_BUDGET`     | No                    | Global LLM token ceiling per day across providers. Default `500000`; when hit, chat falls back to Quick Order.                         |
| `GENIE_MOCK_LLM`               | Tests only            | Set to `"1"` for the scripted mock model in local/CI runs. Refused when `VERCEL_ENV=production`.                                       |

Weather suggestions use [Open-Meteo](https://open-meteo.com/) with no key, a 3-second timeout, and a 30-minute per-city cache.

---

## Demo accounts

`npm run db:seed:demo` creates three demo accounts (password `DemoUser#2026`) with delivered order history so Reorder and `recall_usual` work out of the box:

| Email                     | City      | Diet     | Allergens       | Default budget |
| ------------------------- | --------- | -------- | --------------- | -------------- |
| `demo.veg@twiggy.test`    | Bengaluru | `veg`    | `["peanut"]`    | ₹600           |
| `demo.jain@twiggy.test`   | Mumbai    | `jain`   | `["dairy"]`     | ₹800           |
| `demo.nonveg@twiggy.test` | Chennai   | `nonveg` | `["shellfish"]` | ₹1000          |

---

## Using it

| Route               | What's there                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| `/try`              | 20-second guest session: city, diet, allergens; no signup.                                                  |
| `/genie`            | Chat, tool trace, suggestions, voice bar, Quick Order panel, preview/confirm flow, and Group Table host UI. |
| `/orders`           | Past orders, live status stream, and safe reorder.                                                          |
| `/profile`          | City, address, diet, allergens, and default budget.                                                         |
| `/login`, `/signup` | Email/password accounts with 7-day `HttpOnly` cookie sessions.                                              |
| `/connect`          | Personal MCP Bearer tokens (up to 5 active) and client config snippets.                                     |
| `/proof`            | Public black-box Proof Board: 12 live MCP attack checks, requirements map, and 40-intent eval viewer.       |
| `/t/<token>`        | Public guest view of a group table; the host sees the same link in Genie.                                   |
| `/mcp`              | Stateless Streamable HTTP MCP endpoint. Bearer auth only; browser cookies are ignored.                      |
| `/api/health`       | App and database health check.                                                                              |

**Getting a local token:**

```bash
curl -sS -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"jain","allergens":["dairy"],"city":"Mumbai","budget":800}'
```

Use the returned token as `TWIGGY_TOKEN` against `http://localhost:3000/mcp`.

---

## Tests, evals, and checks

```bash
# Static checks, unit tests, and production build (no secrets or DB needed)
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run build

# Full Vitest suite (unit + integration; integration reads .env.local and needs the seeded DB)
npm test

# Playwright guest flow and 375px audit (needs npm run build and seeded DB; starts :3115 with mock LLM)
npm run e2e

# MCP scripts against a running server (default http://127.0.0.1:3000)
export TWIGGY_TOKEN="<token>"   # mcp:smoke needs this; mcp:e2e mints its own tokens
npm run mcp:smoke -- http://127.0.0.1:3000
npm run mcp:e2e -- http://127.0.0.1:3000

# LLM evals against a running server with real provider keys
npm run eval -- --url http://127.0.0.1:3000 --intents all --delay-ms 2500
npm run eval -- --url http://127.0.0.1:3000 --file evals/hinglish.json
```

### The scoreboard, honestly

The latest full live run is recorded in [`evals/results/2026-12-26T16-57-06.json`](evals/results/2026-12-26T16-57-06.json) (commit `1a06e75`, `2026-12-26`, against `https://twiggy-genie-sooty.vercel.app`): **31/40 (77.5%)** passed with **0 constraint violations**, `2.52` avg tool calls (`p95 = 8`), `35` model calls, `4,428` avg prompt tokens per model call, `4,423 ms` median latency (`26,790 ms` p95), and **₹0** actual spend (`$0.027787` estimated list-price equivalent).

Why the 9 remaining intents did not pass:

- **6 `agent_failure`:** Four (`#1`, `#2`, `#22`, `#36`) listed matching options on Turn 1 without calling `preview_order`, and two hit transient runtime errors (`#17` `fetch failed`, `#20` `INTERNAL_ERROR`).
- **0 `provider_exhausted`:** Failover (`28` total switches across Gemini, Groq, and OpenRouter) kept every turn alive.
- **3 `data_limited`:** `#5` (Pune paneer biryani), `#15` (Delhi chicken biryani), and `#29` (Pune chicken biryani). `data/dishes.json` has `0` Biryani dishes in Pune and Delhi, so the agent refused/asked rather than substituting another dish (`0` violations). Excluding those 3 dataset gaps, pass rate is `31/37 (83.8%)`.

| Check                                 | Last recorded result                                                                                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                            | `25` files, `157/157` tests passing sequentially (`--fileParallelism=false`, `2026-12-27`)                                                                       |
| `npm run mcp:e2e`                     | `24/24` scenarios passing locally and against `https://twiggy-genie-sooty.vercel.app` (`2026-12-27`)                                                             |
| `npm run e2e`                         | `2/2` Playwright E2E specs (`genie.spec.ts` + `proof.spec.ts`) plus `375px` audit across 8 routes + `/proof`, zero overflow (`16.8s`, `2026-12-27`)              |
| Proof Board (`/proof`)                | Live `vercel.app` (`658e7cd`, `2026-12-27`): **12/12 attacks blocked** in `11.4s` (`61` requests, `0` console errors)                                            |
| Token diet (`token-breakdown.ts`)     | `6,879 → 5,589` total prompt tokens (`1,720 → 1,397` avg, `1,749` max) on a 4-step mock order; `MAX_TOOL_CALLS_PER_TURN = 8` (`548e7ce`)                         |
| 40-intent eval (`data/intents.json`)  | Live `vercel.app` (`1a06e75`, `2026-12-26`): **31/40 (77.5%)**, **0 violations** (`agent_failure=6`, `provider_exhausted=0`, `data_limited=3`; `#13`/`#35` PASS) |
| Hinglish eval (`evals/hinglish.json`) | `10/10`, **0 constraint violations** (`evals/results/step9-hinglish.md`)                                                                                         |
| `npm audit --omit=dev`                | `0` vulnerabilities (`2026-12-27`)                                                                                                                               |

### What broke on the way

- **Intent `#13` dessert over budget (`7574675` → `f5a151b`):** `"a dessert under 150"` added a ₹400 dessert to the cart; `preview_order` refused it, but the ₹400 item stayed in the cart. I added `extractTurnLimits()` and `checkProjectedCartLimits()` so `add_to_cart` and `update_cart_item` block over-limit writes before touching Postgres.
- **~10,910 prompt tokens/call hitting free-tier TPM caps (`548e7ce`, `de40214`):** Pruning Turn-1 tools to 4, compacting tool results, trimming history to 6 messages, and skipping models whose TPM cap is smaller than the prompt cut live avg prompt tokens to `4,428` and mapped exhaustion to `503 GENIE_BUSY` (opening Quick Order).
- **Post-preview restore bug (`4af110a`):** Changing and restoring a cart quantity or profile restriction could leave an old confirmation valid. I switched invalidation to Postgres `clock_timestamp()` comparisons and added `15a`–`15e` integration tests.
- **`spice_level: 0` in `data/dishes.json` (`79c5d4e`):** Zod validation during seeding caught `0` spice dishes against our initial `1–5` check constraint, fixed in `0001_white_nightcrawler.sql`.

### Feature status

| Feature                                   | Status & Notes                                                                                                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Token diet & `503 GENIE_BUSY`             | Active (`scripts/token-breakdown.ts`: `1,425` avg prompt tokens on 4-step mock; TPM pre-skip; `503 GENIE_BUSY` opens Quick Order)               |
| Budget & ETA cart-write guard             | Active (`extractTurnLimits` + `checkProjectedCartLimits` blocks `OVER_LIMIT` with up to 3 alternatives before `add_to_cart`/`update_cart_item`) |
| Mid-preview edit fast-paths               | Active (vague-opening skips non-empty carts, pending previews, and edit words; `"yes but make it three"` clears preview and calls model)        |
| Guest `/api/try` DB rate limit            | Active (`20`/hr per salted IP hash, `300`/hr global in `login_attempts`; `/api/eval/token` unaffected)                                          |
| Mock LLM refusal rule                     | Active (`GENIE_MOCK_LLM` refused whenever `VERCEL`, `VERCEL_ENV`, or `NODE_ENV=production` without `E2E_LOCAL_HARNESS=1`)                       |
| Guest table `Origin` check                | Active (`assertOriginForCookieWrite` on `/api/t/[token]/join` and `/items` `POST`/`PATCH`/`DELETE`; foreign/missing `Origin` returns `403`)     |
| Groq Whisper STT + fallback               | Verified with mock transcriber (unit + integration), live `401`/`400` checks, and live Chrome/Safari/Firefox browser mic testing                |
| Data-limited intents (`#5`, `#15`, `#29`) | Verified `0` Biryani dishes in Pune and Delhi in `data/dishes.json`; classified as `data_limited` in `scripts/eval.ts`                          |

### Releases

- **`v1.0.0`** — Initial Part 3 live release on Vercel (`0e8bb27`, `2026-12-25`).
- **`v1.1.0`** — Part 3 audit-fix release: token diet, `503 GENIE_BUSY`, cart-write budget/ETA guard, fast-path edit fixes, `/api/try` rate limit, mock refusal, guest table `Origin` checks, and seeded demo `DELIVERED` history (`1a06e75`, `2026-12-26`).

---

## Limits worth knowing

- **It's a simulation.** Orders advance on a timer (`SIM_STEP_SECONDS`) with no real kitchens or payments.
- **Free tiers have edges.** Provider quotas, the 500k/day cap, and in-memory circuit breakers reset per serverless instance. USD figures in evals are list-price estimates — actual spend is ₹0 with no billing card attached anywhere.
- **Catalog gaps.** Pune and Delhi have zero Biryani dishes in `data/dishes.json` (`#5`, `#15`, `#29` in the 40-intent eval).
- **Voice transcription & privacy.** Recording uses `MediaRecorder` (up to 20s / 1 MB; MP4 on Safari, WebM/OGG on Chrome/Firefox). Audio goes to `POST /api/voice/transcribe` and Groq (`whisper-large-v3-turbo`, free tier 100 RPD / 10 RPM; DB caps 10/15m guests, 20/15m users) and is never stored or logged. Failures fall back to browser Web Speech and typing. Voice never places an order on its own.
- **No OAuth on `/mcp`.** Access uses revocable Bearer tokens; Group Table links expire after 24 hours.
- **Email uniqueness is visible.** Signup returns `409 EMAIL_TAKEN` for clear form feedback.

---

## How I used AI

I planned the build and prompts with **Claude** and wrote the implementation with **Antigravity** as the coding agent; at runtime, the app calls free-tier **Gemini**, **Groq**, and **OpenRouter** models. The coding agent generated the initial scaffolding, services, tests, and UI components, while I reviewed diffs, directed the architecture, and caught issues through testing and audits — including the `spice_level: 0` constraint mismatch (`79c5d4e`), the post-preview restore bug (`4af110a`), and the intent `#13` cart-write budget leak (`f5a151b`). Every step is logged in [`docs/AI_USAGE.md`](docs/AI_USAGE.md), and I can explain every part of the codebase.

---

## Contributing

1. Fork the repo and branch from `main`.
2. Add or update tests for safety rules, API contracts, or MCP behavior.
3. Run checks before pushing:

   ```bash
   npm run format
   npm run lint
   npm run typecheck
   npm run test:unit
   npm run build
   ```

CI (`.github/workflows/ci.yml`) runs `npm ci`, lint, typecheck, format check, unit tests, and production build on Node 22 for every push to `main` and every PR.

---

## License

MIT © 2026 Sarvyagya Prakash. See [LICENSE](LICENSE).

---

## Credits

- Weather data by [Open-Meteo.com](https://open-meteo.com/) (no API key required; attribution shown in the app footer).
- The 120-restaurant / 3,000-dish catalog and 40-intent eval set come from the India AI Open, Round 2, AI Engineer (Build) brief described in [`data/README.md`](data/README.md).
- Built with Next.js 16, React 19, the Vercel AI SDK, `@modelcontextprotocol/server` and `mcp-handler`, Drizzle ORM, Neon Postgres, and Tailwind CSS 4. Hosted on Vercel (`sin1`).

---

## Going deeper

| Document                                                                    | What's inside                                                                                                  |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [ARCHITECTURE.md](ARCHITECTURE.md)                                          | System diagram, 22-table data model, confirmation gate and failover sequences, key trade-offs, security model. |
| [docs/MCP.md](docs/MCP.md)                                                  | All 12 tools with inputs, outputs, and errors; token options and client setup.                                 |
| [docs/EVALS.md](docs/EVALS.md)                                              | Metric definitions, baseline-to-fix history, Hinglish and 40-intent results.                                   |
| [docs/PART3_VERIFICATION.md](docs/PART3_VERIFICATION.md)                    | Latest automated and live verification log.                                                                    |
| [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md)                                  | One-page speaking notes, demo script, and trade-offs.                                                          |
| [docs/LEARNING.md](docs/LEARNING.md) / [docs/AI_USAGE.md](docs/AI_USAGE.md) | Learning log and an honest account of how AI tooling was used.                                                 |
