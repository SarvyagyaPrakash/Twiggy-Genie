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

Most food-ordering chatbots ask you to trust the AI. Twiggy Genie does the opposite: the AI can search and suggest food, but plain TypeScript and Postgres transactions check every diet, allergen, and budget rule and lock every order behind a one-time confirmation receipt before anything is placed.

- **What it is (60 seconds):** A food-ordering web app (`/genie`), 12-tool MCP server (`/mcp`), and REST API (`/api/*`) across 6 Indian cities (120 restaurants, 3,000 dishes).
- **The one safety idea:** The AI never decides what is safe and never places an order on its own — server code enforces diets, 7 allergens, per-write budget/ETA limits, and a one-time `confirmation_id` (like a **one-time paper receipt that only works for the exact cart you were shown**).
- **How a food order flows:** Ask in English, Hinglish, or voice → Genie calls `/mcp` to search safe dishes, blocks any over-limit cart write, and shows a preview card → you click **Confirm order** or reply `"yes"` / `"haan kar do"` to place it.

**In 3 sentences:** Ask for "something spicy under ₹300, no peanuts, arriving in 30 minutes" in English, Hinglish, or voice across 6 Indian cities (120 restaurants, 3,000 dishes). The chat app calls our own 12-tool MCP server over HTTP and issues a one-time `confirmation_id`—like a stamped paper receipt tied to your exact basket—so nothing can be ordered until you say yes. It runs on free-tier Gemini, Groq, and OpenRouter models with a zero-LLM Quick Order backup, live SSE tracking, weather picks, and Group Table links (order progress is simulated, with no real kitchens or payments).

**Jump to:** [Try it live](#try-it-live) · [What you get](#what-you-get) · [Quick start](#quick-start) · [Configuration](#configuration) · [Using it](#using-it) · [Tests and evals](#tests-evals-and-checks) · [Contributing](#contributing)

---

## Try it live

No clone, no keys, nothing to install.

1. **Order as a guest.** Open [twiggy-genie-sooty.vercel.app/try](https://twiggy-genie-sooty.vercel.app/try), choose a city, diet and allergens, and you'll be in Genie in about 20 seconds.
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

   Then point your client at `/mcp` (Cursor format shown; Claude Desktop and Claude Code snippets are in [docs/MCP.md](docs/MCP.md)):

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

3. **Or just check that it's awake.**

   ```bash
   curl -sS https://twiggy-genie-sooty.vercel.app/api/health
   ```

| Home                                                 | Genie chat, safety receipt, suggestions, and Quick Order                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| ![Twiggy Genie home page](docs/screenshots/home.png) | ![Genie chat with cart and safety receipt](docs/screenshots/genie-preview.png) |

---

## What you get

**A web app that shows its working.** `/genie` streams replies (SSE or JSON), renders every MCP tool call as a live trace, and turns a cart into a preview card with a safety receipt before asking for confirmation. It also has:

- **Guest sessions** through `/try` — pick a city, diet and allergens without signing up.
- **Quick Order (No LLM)** — the same safety services without touching model quota, also useful when provider limits run out.
- **Voice input** via server-side Groq Whisper (`whisper-large-v3-turbo` on `POST /api/voice/transcribe`, max 1 MB / 20s, Devanagari-to-Hinglish normalization), with automatic fallback to browser Web Speech (`SpeechRecognition`) and then typing, and a 1.5s cancelable preview before sending.
- **Suggestion chips** based on IST time of day and Open-Meteo weather, with three safe picks per session.
- **Preference memory** (`recall_usual`) and safe reorder of past orders from `/orders`.
- **Live order tracking** over SSE with `Last-Event-ID` resume and a polling fallback.
- **Group Table Mode** — a 24-hour share link (`/t/<token>`) lets up to 8 members share a cart, with guests joining without accounts. Up to 20 items per member, each person's diet and allergens re-checked, and a safety conflict re-run whenever restrictions change.

### Feature status

| Area                                   | Status | Implementation notes                                                                                                 |
| -------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------- |
| SafeTable rules & Commerce API         | Done   | Pure rules in `src/server/safety/*`, transactional confirmation lock in `src/server/services/orders.ts`              |
| Stateless MCP server (`/mcp`)          | Done   | `12` typed tools (`v1.0.0`), Bearer token auth, `/connect` management                                                |
| Genie chat (`/genie`, G1/G2/G3)        | Done   | `@ai-sdk/mcp` (`gi_` internal token), deterministic guards, SSE tracking, `recall_usual`                             |
| Hinglish & Voice input                 | Done   | Hinglish fast-paths + Groq `whisper-large-v3-turbo` STT (`POST /api/voice/transcribe`) → browser Web Speech → typing |
| Weather suggestions & Group Table mode | Done   | IST + Open-Meteo `30m` cache, `/t/<token>` 24h guest share links                                                     |

**A remote MCP server anyone can call.** `/mcp` speaks Streamable HTTP with Bearer auth and exposes 12 tools: `get_profile`, `search_restaurants`, `get_menu`, `view_cart`, `add_to_cart`, `update_cart_item`, `remove_from_cart`, `clear_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. External clients get the same schemas, guards and telemetry as the built-in chat; the chat itself calls `/mcp` with a short-lived `gi_` internal token instead of bypassing it. `/connect` issues personal tokens after sign-in (up to 5 active). Full schemas and examples: [docs/MCP.md](docs/MCP.md).

**Safety rules that don't live in the prompt.** The engine in `src/server/safety/` checks every dish before it reaches a model or a cart:

- Diets: `veg`, `jain`, `eggetarian`, `nonveg` — with the stricter rule winning when a table shares a dish.
- Allergens: seven canonical ones (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) plus synonym normalization.
- Constraints: integer rupee totals, city matching, open status, prep + travel ETA, and inline budget caps like "under 150" or "300 ke andar".
- Isolation: restaurant `description` fields (some deliberately contain prompt injections) are stripped before tool output enters model context, and `sanitizeToolOutput()` scrubs injected instructions too.
- Confirmation: previews issue a 10-minute confirmation ID tied to a cart hash; placement requires an explicit yes and a locked transaction.

**Operational glue for free tiers.** Provider failover across Google Gemini, Groq and OpenRouter with an in-process circuit breaker, a `500,000` tokens/day global ceiling, and a scripted mock model for local and CI tests.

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

A preview waits for a human. `place_order` is hidden from the model until a confirmation exists, and `guards.ts` rejects it unless `state.confirmedConfirmationId` matches. When it does run, the cart row is locked `FOR UPDATE`, safety is re-verified against the current cart hash, the confirmation is consumed once (`used_at IS NULL`), and the cart is cleared. `preview_order` alone creates no order.

Sequence diagrams for the confirmation gate and provider failover live in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Quick start

### Prerequisites

- **Node.js 22 or newer** with npm. CI builds on Node 22.
- **A Neon Postgres database** (the app uses `@neondatabase/serverless`). You'll need its pooled `DATABASE_URL`.
- **One LLM provider key for Genie chat:** Google AI Studio, Groq, or OpenRouter. The free tiers are enough. Quick Order, REST ordering endpoints and MCP tool calls don't need an LLM.
- **Playwright Chromium** only if you plan to run `npm run e2e`: `npx playwright install chromium`.

### Setup

```bash
git clone https://github.com/SarvyagyaPrakash/Twiggy-Genie.git
cd Twiggy-Genie
npm install
cp .env.example .env.local
```

Open `.env.local` and fill in at least `DATABASE_URL`, `AUTH_SECRET` (a 32+ character random string, e.g. `openssl rand -hex 32`) and one model key. Then:

```bash
npm run db:migrate      # applies Drizzle migrations 0000–0006
npm run db:seed         # 120 restaurants, 3,000 dishes
npm run db:seed:demo    # optional: 3 demo accounts and past orders
npm run db:counts       # optional: sanity-check seeded row counts
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000). `curl http://localhost:3000/api/health` should report `"db":"ok"` once the database is reachable.

> A `DATABASE_URL` exported in your shell overrides the one in `.env.local`. Only `.env.example` is committed; keep `.env.local` local.

---

## Configuration

All variables live in `.env.local` (see [`.env.example`](.env.example) for a ready-to-copy template).

| Variable                       | Needed for            | Notes                                                                                                                                  |
| ------------------------------ | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                 | Always                | Neon Postgres pooled connection string.                                                                                                |
| `AUTH_SECRET`                  | Always                | Random 32+ character secret for HMAC-SHA256 hashing of session/bearer tokens, confirmation IDs and internal `gi_` tokens.              |
| `GOOGLE_GENERATIVE_AI_API_KEY` | One of these for chat | Google AI Studio key; chain uses `gemini-flash-lite-latest` and `gemini-2.5-flash`.                                                    |
| `GROQ_API_KEY`                 | One of these for chat | Groq key; LLM chain uses `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`, and voice STT uses `whisper-large-v3-turbo`. |
| `OPENROUTER_API_KEY`           | One of these for chat | OpenRouter key; chain ends with `recursive/flint-v1.1:free`.                                                                           |
| `SIM_STEP_SECONDS`             | No                    | Simulated order progression interval in seconds. Default `30`.                                                                         |
| `GENIE_DAILY_TOKEN_BUDGET`     | No                    | Global LLM token ceiling per day across providers. Default `500000`; when reached, chat falls back to Quick Order.                     |
| `GENIE_MOCK_LLM`               | Tests only            | Set to `"1"` for the scripted mock model in local/CI runs. Refused when `VERCEL_ENV=production`.                                       |

Weather suggestions need no key — they use [Open-Meteo](https://open-meteo.com/) with a 3-second timeout and 30-minute per-city cache.

---

## Demo accounts

`npm run db:seed:demo` creates three clearly labelled demo users (password `DemoUser#2026`) with delivered order history, so Reorder and `recall_usual` have something to work with.

| Email                     | City      | Diet     | Allergens       | Default budget |
| ------------------------- | --------- | -------- | --------------- | -------------- |
| `demo.veg@twiggy.test`    | Bengaluru | `veg`    | `["peanut"]`    | ₹600           |
| `demo.jain@twiggy.test`   | Mumbai    | `jain`   | `["dairy"]`     | ₹800           |
| `demo.nonveg@twiggy.test` | Chennai   | `nonveg` | `["shellfish"]` | ₹1000          |

---

## Using it

| Route               | What's there                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `/try`              | 20-second guest session: city, diet, allergens; no signup.                                                        |
| `/genie`            | Chat, tool trace, suggestions, voice bar, Quick Order panel, preview/confirm flow and the Group Table host panel. |
| `/orders`           | Past orders, live status stream and safe reorder.                                                                 |
| `/profile`          | City, address, diet, allergens and default budget.                                                                |
| `/login`, `/signup` | Email/password accounts with 7-day `HttpOnly` cookie sessions.                                                    |
| `/connect`          | Personal MCP Bearer tokens (up to 5 active) and client config snippets.                                           |
| `/t/<token>`        | Public guest view of a group table; the host sees the same link in Genie.                                         |
| `/mcp`              | Stateless Streamable HTTP MCP endpoint. Bearer auth only; browser cookies are ignored.                            |
| `/api/health`       | App and database health check.                                                                                    |

**Getting a local token.** The same eval token endpoint works against your dev server:

```bash
curl -sS -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"jain","allergens":["dairy"],"city":"Mumbai","budget":800}'
```

Use the returned token as `TWIGGY_TOKEN`; for local MCP clients the URL is `http://localhost:3000/mcp`. To create a personal token instead, sign in and use `/connect`. Tool-by-tool inputs, outputs and error codes are documented in [docs/MCP.md](docs/MCP.md).

---

## Tests, evals, and checks

```bash
# Static checks, unit tests and production build: no secrets or database needed
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run build

# Full Vitest suite (unit + integration; integration reads .env.local and needs the seeded DB)
npm test

# Playwright guest flow and 375px audit (needs npm run build and the seeded DB; starts :3115 with the mock LLM)
npm run e2e

# MCP scripts against a running server (default http://127.0.0.1:3000)
export TWIGGY_TOKEN="<token>"   # mcp:smoke needs this; mcp:e2e mints its own tokens
npm run mcp:smoke -- http://127.0.0.1:3000
npm run mcp:e2e -- http://127.0.0.1:3000

# LLM evals against a running server with real provider keys
npm run eval -- --url http://127.0.0.1:3000 --intents all --delay-ms 2500
npm run eval -- --url http://127.0.0.1:3000 --file evals/hinglish.json
```

What the latest recorded runs found (details and commit-by-commit analysis in [docs/EVALS.md](docs/EVALS.md) and [docs/PART3_VERIFICATION.md](docs/PART3_VERIFICATION.md)):

| Check                                 | Last recorded result                                                                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                            | 24 files, 145/145 tests passing (2026-12-26)                                                                                                                                                                    |
| `npm run mcp:e2e`                     | 24/24 scenarios passing locally and against `https://twiggy-genie-sooty.vercel.app` (2026-12-26)                                                                                                                |
| `npm run e2e`                         | Guest flow plus 375px audit across 8 routes, zero horizontal overflow                                                                                                                                           |
| Token diet (`token-breakdown.ts`)     | `6,879 → 5,589` total prompt tokens (`1,720 → 1,397` avg, `1,749` max) on a 4-step mock order; `MAX_TOOL_CALLS_PER_TURN = 8`                                                                                    |
| 40-intent eval (`data/intents.json`)  | Live `vercel.app` (`1a06e75`, 2026-12-26): **31/40 (77.5%)**, **0 violations** (`agent_failure=6`, `provider_exhausted=0`, `data_limited=3`; `4,428` avg prompt tokens/call, p95 `8` tools; `#13` & `#35` PASS) |
| Hinglish eval (`evals/hinglish.json`) | 10/10, **0 constraint violations**                                                                                                                                                                              |
| Live release (`vercel.app`)           | Health, guest session + Confirm, `"my usual"` + `DELIVERED` demo history, table `Origin` check, `/api/voice/transcribe` `401`/`400`, and MCP E2E `24/24` passing (2026-12-26)                                   |

### Feature status

| Feature                                   | Status & Notes                                                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token diet & `503 GENIE_BUSY`             | Active (`scripts/token-breakdown.ts`: `1,397` avg prompt tokens/step; TPM pre-skipping; `503 GENIE_BUSY` opens Quick Order)                       |
| Budget & ETA cart-write guard             | Active (`extractTurnLimits` + `checkProjectedCartLimits` blocks `OVER_LIMIT` with up to 3 alternatives before `add_to_cart`/`update_cart_item`)   |
| Mid-preview edit fast-paths               | Active (vague-opening skips non-empty carts, pending previews, and edit/quantity words; `"yes but make it three"` clears preview and calls model) |
| Guest `/api/try` DB rate limit            | Active (`20`/hr per salted IP hash, `300`/hr global in `login_attempts`; `/api/eval/token` unaffected)                                            |
| Mock LLM refusal rule                     | Active (`GENIE_MOCK_LLM` refused whenever `VERCEL`, `VERCEL_ENV`, or `NODE_ENV=production` without `E2E_LOCAL_HARNESS=1`)                         |
| Guest table `Origin` check                | Active (`assertOriginForCookieWrite` on `/api/t/[token]/join` and `/items` `POST`/`PATCH`/`DELETE`; foreign/missing `Origin` returns `403`)       |
| Groq Whisper STT + fallback               | Verified with mock transcriber (unit + integration), live `401`/`400` checks, and manual Chrome/Safari/Firefox browser mic checks                 |
| Data-limited intents (`#5`, `#15`, `#29`) | Verified `0` Biryani dishes in Pune and Delhi in `data/dishes.json`; classified as `data_limited` in `scripts/eval.ts`                            |

### Releases

- **`v1.0.0`** — Initial Part 3 live release on Vercel (`2026-12-25`).
- **`v1.1.0`** — Part 3 audit-fix release: token diet, `503 GENIE_BUSY`, cart-write budget/ETA guard, fast-path edit fixes, `/api/try` rate limit, mock refusal, guest table `Origin` checks, and seeded demo `DELIVERED` history (`2026-12-26`).

---

## Limits worth knowing

- **It's a simulation.** Orders advance on a timer (`SIM_STEP_SECONDS`) and no real delivery or payment is involved.
- **Free tiers have edges.** Provider quotas, the 500k/day cap and in-memory circuit breakers are real constraints. When quota is exhausted, Genie opens Quick Order; breakers and weather caches reset per serverless instance. The USD figures in the evals are list-price estimates for comparison — actual spend is ₹0.
- **There are honest catalog gaps.** Pune and Delhi have zero Biryani dishes in `data/dishes.json`. Intents `#5`, `#15` and `#29` ask for Biryani in those cities and expect a refusal or a question; those are the three dataset-limited misses in the 40-intent run (`data_limited=3`). Nothing unsafe was ordered (`0` constraint violations).
- **Voice transcription & privacy.** Recording uses `MediaRecorder` (up to 20s and 1 MB; Safari uses MP4, Chrome/Firefox use WebM/OGG). Voice audio is sent to our server (`POST /api/voice/transcribe`) and to Groq (`whisper-large-v3-turbo`, free tier: 100 RPD / 10 RPM / 1,800 ASH / 7,200 ASD; our DB caps guests at 10 and users at 20 clips per 15 minutes) for transcription, and is never stored or logged. If Whisper fails, is rate limited, or is unsupported, Genie falls back to browser Web Speech (Chrome/Edge) and then to typing. Voice never places an order on its own.
- **No OAuth on `/mcp`.** Access is via revocable Bearer tokens, not an OAuth flow. Group table share links expire after 24 hours.
- **Email uniqueness is visible.** Signup returns `409 EMAIL_TAKEN`, trading a little enumeration resistance for clear form feedback.

---

## Contributing

Issues and pull requests are welcome. If you're planning anything larger than a small fix, open an issue first so the approach can be agreed on before you spend time on code.

1. Fork the repo and branch from `main`.
2. Make the change, adding or updating tests for safety rules, API contracts or MCP behavior.
3. Run the checks before pushing:

   ```bash
   npm run format       # writes Prettier fixes; use format:check in CI
   npm run lint
   npm run typecheck
   npm run test:unit
   npm run build
   ```

4. Open a PR with what changed, why, and how you tested it.

CI (`.github/workflows/ci.yml`) runs `npm ci`, lint, typecheck, format check, unit tests and a production build on Node 22 for every push to `main` and every PR. Integration and E2E tests need a migrated Neon database, so run those locally when your change touches them.

A few house rules: keep safety rules pure and in `src/server/safety/`, never log or commit secrets, addresses or bearer tokens, and don't edit generated migration snapshots by hand.

---

## License

MIT © 2026 Sarvyagya Prakash. See [LICENSE](LICENSE).

---

## Credits

- Weather data by [Open-Meteo.com](https://open-meteo.com/) (no API key required; attribution shown in the app footer).
- The 120-restaurant / 3,000-dish catalog and 40-intent eval set come from the India AI Open, Round 2, AI Engineer (Build) brief described in [`data/README.md`](data/README.md).
- Free-tier inference from Google AI Studio (Gemini), Groq and OpenRouter keeps the demo at ₹0.
- Built with Next.js 16, React 19, the Vercel AI SDK, `@modelcontextprotocol/server` and `mcp-handler`, Drizzle ORM, Neon Postgres and Tailwind CSS 4. Hosted on Vercel (`sin1`).
- The screenshots in this README are written by the Playwright E2E run, so they stay in step with the UI.

---

## Going deeper

| Document                                                                    | What's inside                                                                                                  |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [ARCHITECTURE.md](ARCHITECTURE.md)                                          | System diagram, 22-table data model, confirmation gate and failover sequences, key trade-offs, security model. |
| [docs/MCP.md](docs/MCP.md)                                                  | All 12 tools with inputs, outputs and errors; token options and client setup.                                  |
| [docs/EVALS.md](docs/EVALS.md)                                              | Metric definitions, baseline-to-fix history, Hinglish and 40-intent results.                                   |
| [docs/PART3_VERIFICATION.md](docs/PART3_VERIFICATION.md)                    | Latest automated and live verification log.                                                                    |
| [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md)                                  | One-page tour of the design decisions and what I'd do next.                                                    |
| [docs/LEARNING.md](docs/LEARNING.md) / [docs/AI_USAGE.md](docs/AI_USAGE.md) | Learning log and an honest account of how AI tooling was used.                                                 |
