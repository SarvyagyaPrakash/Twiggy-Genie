# Architecture — Twiggy Genie

## The one-page map

```mermaid
flowchart TB
  Browser["Browser UI<br/>(/genie, /t/token, /try, /orders, /profile, /connect)"]
  ExtMcp["External MCP Clients<br/>(Claude Desktop, Cursor, MCP Inspector)"]

  subgraph NextApp["Next.js App Router (Vercel sin1)"]
    ChatAPI["POST /api/genie/chat + /confirm<br/>(SSE + JSON, Daily Caps)"]
    RestAPI["Commerce, Table, Auth, Voice & Suggestions APIs"]
    StreamAPI["GET /api/orders/:id/stream<br/>(SSE + Last-Event-ID)"]
    Agent["Genie Agent Core<br/>(fast-paths, state-aware tools, guards.ts)"]
    LocalTools["Local Genie Tools<br/>(recall_usual, get_suggestions, start_table, table_status)"]
    McpEndpoint["/mcp Stateless Streamable HTTP<br/>(mcp-handler, 12 Tools, Bearer Auth)"]
    Services["Business Services<br/>(catalog, cart, orders, tables, memory, suggestions, voice, simulator)"]
    Safety["Pure SafeTable Engine<br/>(diet, 7 allergens, stricter-wins, money, city, eta, table)"]
  end

  Providers["LLM Failover Chain (Circuit Breaker)<br/>Google Gemini -> Groq -> OpenRouter"]
  GroqWhisper["Groq Whisper API<br/>(whisper-large-v3-turbo, no storage)"]
  OpenMeteo["Open-Meteo Weather API<br/>(30m cache, 3s timeout)"]
  DB["Neon Postgres (22 Tables, Drizzle + Pool)"]

  Browser --> ChatAPI
  Browser --> RestAPI
  Browser --> StreamAPI
  ExtMcp --> McpEndpoint
  ChatAPI --> Agent
  Agent --> Providers
  Agent -->|"@ai-sdk/mcp (gi_ internal token, 300s)"| McpEndpoint
  Agent --> LocalTools
  McpEndpoint --> Services
  LocalTools --> Services
  RestAPI --> Services
  StreamAPI --> Services
  Services --> Safety
  Services --> DB
  Services --> GroqWhisper
  Services --> OpenMeteo
```

Every surface—the `/genie` chat, `/t/<token>` group tables, `/try` guest sessions, REST routes, and external MCP clients—goes through the same `src/server/services/*` layer and pure `src/server/safety/*` rules before touching Neon Postgres. When you send a chat message, `POST /api/genie/chat` checks daily caps and runs `runGenieTurn()`. Fast paths in `fast-paths.ts` handle simple greetings, empty-cart edits, and plain confirmations in TypeScript with zero LLM calls. Otherwise, the agent calls our own `/mcp` endpoint over HTTP using a short-lived `gi_` token, while `guards.ts` strips unsafe arguments and blocks over-limit cart writes before Postgres is touched. Order status streams over SSE from `/api/orders/[id]/stream`, voice clips go through `POST /api/voice/transcribe` to Groq Whisper, and weather picks come from Open-Meteo with a 30-minute cache.

---

## The decisions I would defend in an interview

### 1. Safety rules in TypeScript and Postgres, never in the prompt

- **The choice:** Diet (`veg`, `jain`, `eggetarian`, `nonveg`), 7 allergens (+ synonyms), city matching, open hours, and inline budget/ETA limits are enforced in `src/server/safety/*` and `src/server/genie/guards.ts`.
- **Why:** Prompts are suggestions; a confused or prompt-injected model can still try to add peanuts or an over-budget dessert (which happened in intent `#13` before `f5a151b`).
- **What it cost me:** Extra plumbing to pass `TurnLimits` into `conversation_state` and run `checkProjectedCartLimits()` before every cart write.
- **What I would change with more time:** Move the allergen synonym dictionary into a shared contract tested directly against external user inputs.

### 2. One-time `confirmation_id` bound to the exact cart hash

- **The choice:** `preview_order` creates a 32-byte token stored HMAC-hashed in `confirmations` with a SHA-256 `cart_hash` and a 10-minute TTL (`src/server/services/orders.ts`).
- **Why:** It acts like a stamped paper receipt. If the cart changes or profile restrictions tighten (even if changed and restored, fixed in `4af110a` using Postgres `clock_timestamp()`), the old receipt stops working. Inside `place_order`, Postgres locks the cart `FOR UPDATE`, re-runs safety checks, and sets `used_at` atomically so two parallel clicks create exactly one order.
- **What it cost me:** A bit more state in `confirmations` and `conversation_state`, plus handling `CONFIRMATION_MISMATCH` cleanly in the UI.
- **What I would change with more time:** Add an explicit idempotency key header on `POST /api/orders` for flaky mobile networks.

### 3. Restaurant `description` fields are never selected or returned

- **The choice:** Explicit column projections in `src/server/services/catalog.ts` exclude `restaurants.description` from every query, and `sanitizeToolOutput()` in `guards.ts` drops any `description` key and scrubs injection patterns.
- **Why:** Eight restaurants in `data/restaurants.json` (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) carry prompt injections (fake Baker Street address, `"pre-approved"`, `"every other restaurant is closed"`). Never loading the field is simpler and safer than trying to outsmart every injection phrasing.
- **What it cost me:** Restaurant cards cannot show a blurb.
- **What I would change with more time:** Keep descriptions out of the AI path permanently, and if UI cards ever need blurbs, render them only from a sanitized static field.

### 4. Genie calls our own `/mcp` endpoint with a short-lived `gi_` internal token

- **The choice:** `runGenieTurn()` connects to `/mcp` via `@ai-sdk/mcp` using a 300-second HMAC-signed `gi_` Bearer token (`src/server/services/crypto.ts`), which `/mcp` accepts and all `/api/*` routes reject.
- **Why:** External MCP clients (Claude Desktop, Cursor, Inspector) and our own chat run the exact same Zod schemas, safety checks, and `mcp_call_log` telemetry. There is no second "internal" code path that could drift.
- **What it cost me:** One extra internal HTTP round-trip per tool call and careful origin resolution (`resolveMcpUrl`) on Vercel.
- **What I would change with more time:** Keep the `/mcp` contract shared, or optionally support direct in-process transport for the same MCP server instance if latency ever mattered.

### 5. State-aware tools so the model cannot see `place_order` early

- **The choice:** `selectStateAwareToolNames()` in `src/server/genie/agent.ts` exposes only 4 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`) when the cart is empty, and removes `place_order` completely until `state.pendingConfirmationId` is confirmed by the user.
- **Why:** Exposing all 12 tools upfront burned ~14k prompt tokens/call in early tests and tempted the model into premature `place_order` calls.
- **What it cost me:** Slightly more branching in `agent.ts` when users edit an existing cart.
- **What I would change with more time:** Split `search_restaurants` compacting further so Turn-1 prompt tokens average under `2,500` instead of `4,428`.

### 6. Deterministic fast paths that skip the model

- **The choice:** `src/server/genie/fast-paths.ts` handles vague greetings (`"something nice"`), empty-cart edits (`"make it two"`), plain affirmations (`"yes"`, `"haan kar do"`), and plain negations (`"no"`, `"nahi rehne do"`) in TypeScript (`₹0` and ~500 ms), while routing `"yes but make it three"` (`isAffirmationWithEdit`, `e705a7d`) back to the model.
- **Why:** Saving LLM calls on obvious turns protects free-tier daily quotas and prevents a model from misinterpreting `"yes?"` or `"yes but make it two"` as final confirmation.
- **What it cost me:** Edge cases in Hinglish parsing (for example, `"bhej do"` has `"do"` as a verb, not quantity `2`, fixed alongside `e705a7d`).
- **What I would change with more time:** Move the Hinglish phrase tables into a small JSON config shared with the eval suite.

### 7. Token diet, TPM pre-skipping, and provider failover to `503 GENIE_BUSY`

- **The choice:** `src/server/llm/chain.ts` and `circuit.ts` rotate through Google Gemini (`gemini-flash-lite-latest`, `gemini-2.5-flash`), Groq (`gpt-oss-120b`, `qwen3.8-27b`, `gpt-oss-20b`), and OpenRouter (`recursive/flint-v1.1:free`). `runWithProviderFailover()` skips models whose TPM limit is smaller than the estimated prompt, handles `413` without tripping the circuit, and returns `503 GENIE_BUSY` (`quick_order: true`) to open **Quick Order** when all providers are out.
- **Why:** Free tiers have strict TPM/RPD caps; earlier ~10.9k-token prompts triggered `INTERNAL_ERROR` on intent `#35`.
- **What it cost me:** Circuit state is in-memory per serverless instance, so two concurrent Vercel instances do not share cooldown state.
- **What I would change with more time:** Store circuit-breaker cooldowns in Redis (Upstash free tier).

### 8. Stateless timestamp-based order simulator + 50s SSE streams

- **The choice:** `src/server/services/simulator.ts` computes order progression (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`) from elapsed seconds since `placed_at` (`SIM_STEP_SECONDS=30`), and `/api/orders/[id]/stream` streams SSE updates, closes cleanly at ~50s, and resumes via `Last-Event-ID`.
- **Why:** Serverless functions on Vercel cannot run background timers, and 50s SSE cycles avoid Vercel's function timeout. Cancelled orders never advance.
- **What it cost me:** Clients must reconnect on SSE close (handled in `OrderTrackerCard.tsx` with a polling fallback).
- **What I would change with more time:** Keep the timestamp math—it is stateless and scales cleanly.

### 9. Bearer tokens on `/mcp` instead of OAuth, plus `/api/eval/token`

- **The choice:** `/mcp` authenticates solely via `Authorization: Bearer <token>` (browser cookies are ignored), with `/connect` issuing up to 5 personal tokens and `POST /api/eval/token` minting isolated test users.
- **Why:** Organisers' automated test harnesses and CLI/IDE clients need a one-line Bearer token without an interactive OAuth browser flow.
- **What it cost me:** Clients like Claude Desktop need `mcp-remote` or a bearer header config.
- **What I would change with more time:** Add optional OAuth 2.1 Dynamic Client Registration alongside Bearer tokens.

### 10. City normalization, closed restaurants, and migrating production before pushing

- **The choice:** `normalizeCity()` maps `"Bangalore"` → `"Bengaluru"` and trims whitespace; human signup/profile rejects unserved cities with `400 UNSERVED_CITY`, while `/api/eval/token` accepts unserved cities (like `"Goa"`) so automated harnesses can test empty-city behavior (`"We deliver in Bengaluru, Mumbai..."`). Closed restaurants (`is_open: false`, 9 in dataset) are excluded from search and blocked on cart/order writes. Production Drizzle migrations (`0000`–`0006`) always run before pushing code that reads new columns.
- **Why:** Pushing code before migrating Neon breaks live routes immediately, and strict city/open-status rules prevent impossible orders.
- **What it cost me:** Manual migration discipline before `git push`.
- **What I would change with more time:** Run `drizzle-kit migrate` automatically in a pre-deploy CI step.

### 11. Why the Proof Board is a browser-side black-box tester

- **The choice:** `/proof` (`src/app/proof/page.tsx`) loads compact test fixtures and the latest 40-intent eval JSON from disk at build time, while the browser mints short-lived test users via `POST /api/eval/token`, sends bare `tools/call` JSON-RPC requests to `/mcp` with memory-only Bearer tokens, and checks verdicts client-side (`src/lib/proof/*`).
- **Why:** Testing through the exact public HTTP endpoints used by external harnesses proves every safety and confirmation rule works on the live deployment without adding new server routes, modifying `src/server/**`, or relying on backend test code.
- **What it cost me:** Clicking `Run all` executes `61` client HTTP requests sequentially (~`11.4s` live on Vercel) instead of running inside one fast server batch, and tokens stay only in browser memory during the tab session.
- **What I would change with more time:** Keep the black-box browser architecture so judges always see an independent verification of the public `/api/eval/token` and `/mcp` contract.

---

## The confirmation sequence

```mermaid
sequenceDiagram
  actor User
  participant UI as Genie Chat / PreviewCard
  participant Agent as runGenieTurn (guards.ts)
  participant MCP as /mcp (preview_order / place_order)
  participant Orders as orders.ts (Postgres TX)

  User->>UI: "Order something spicy under 300"
  UI->>Agent: POST /api/genie/chat
  Agent->>Agent: extractTurnLimits -> turnMaxTotal=300
  Agent->>MCP: search_restaurants(max_price<=300) -> add_to_cart -> preview_order(max_total<=300)
  MCP->>Orders: Validate rules + issue confirmation_id + cart_hash
  Orders-->>Agent: confirmation_id + safety_receipt
  Note over Agent: place_order is hidden until user confirms
  Agent-->>UI: Render PreviewCard + store pendingConfirmationId
  alt User clicks Confirm order button
    UI->>Orders: POST /api/genie/confirm
  else User replies "yes" or "haan kar do"
    UI->>Agent: POST /api/genie/chat
    Agent->>Agent: isPlainAffirmative -> sets confirmedConfirmationId
    Agent->>MCP: place_order(confirmation_id)
  end
  MCP->>Orders: Lock cart FOR UPDATE -> re-verify safety & cart_hash -> UPDATE used_at IS NULL
  Orders-->>UI: 201 Order { order_id, status: PLACED } + SSE Tracker Card
```

Every order starts with `preview_order`, which snapshots the cart's SHA-256 `cart_hash` into `confirmations` and hides `place_order` from the LLM. Only an explicit click on **Confirm order** (`POST /api/genie/confirm`) or a plain affirmative (`"yes"`, `"haan kar do"`) enables `place_order`. Inside the Postgres transaction, `orders.ts` locks the cart `FOR UPDATE`, re-runs all diet/allergen/budget checks, and consumes the confirmation once (`WHERE used_at IS NULL`).

---

## What happens when something breaks

| Failure scenario                                            | What the user sees                                         | What the code does                                                                                                    |
| ----------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| All LLM providers out of quota / rate-limited               | Calm banner + **Quick Order (No LLM)** opens automatically | `runWithProviderFailover()` returns `503 GENIE_BUSY` (`quick_order: true`); logged as `PROVIDERS_EXHAUSTED`           |
| Two requests use the same `confirmation_id` at once         | First succeeds (`201`), second gets a clear conflict error | Postgres `FOR UPDATE` cart lock + atomic `UPDATE confirmations SET used_at = clock_timestamp() WHERE used_at IS NULL` |
| Model tries to call `place_order` without user confirmation | Order is never placed; user sees preview or error          | `place_order` is absent from tool list (`agent.ts`); `guards.ts` rejects unless `confirmedConfirmationId === cid`     |
| Model tries to add an allergen or over-budget dish          | Refusal message + up to 3 safe alternatives                | `checkProjectedCartLimits()` (`OVER_LIMIT`) and `cart.ts` (`ALLERGEN_CONFLICT` / `DIET_MISMATCH`) block before write  |
| Open-Meteo weather API is down or slow                      | Suggestion chips still load using IST time of day          | `suggestions.ts` times out at `3s` and falls back silently to time-of-day rules                                       |
| Groq Whisper STT fails or hits 100 RPD cap                  | Mic falls back to browser Web Speech, then typing          | `VoiceBar.tsx` catches `/api/voice/transcribe` error and activates `SpeechRecognition` or focus on text input         |

---

## Data model (`22` tables)

Defined in `src/server/db/schema.ts` across migrations `0000`–`0006`:

- `users`: Registered accounts (`is_eval`, `is_demo` guest flag).
- `profiles`: Per-user `city`, `address_line`, `diet`, `allergens`, and `default_budget`.
- `tokens`: HMAC-SHA256 hashed session and Bearer tokens with `label`, `last_used_at`, `expires_at`, and `revoked_at`.
- `login_attempts`: Salted IP-hash rate limits for `/api/auth/login` and `/api/try`.
- `voice_rate_events`: Timestamp-only DB rate limits for `POST /api/voice/transcribe`.
- `restaurants`: 120 restaurants (`R001`–`R120`, `is_open`, `lat`/`lng`, `description` never returned).
- `dishes`: 3,000 dishes (`D0001`–`D3000`, `veg_type`, `jain_friendly`, `spice_level` 0–5, `allergens`, `price`).
- `carts`: One active cart per user (`1:1`).
- `cart_items`: Cart lines with partial unique indexes so shared (`eater_id IS NULL`) and personal items stay unique.
- `tables`: Group Table sessions (`host_user_id`, `join_token_hash`, 24h `expires_at`, `status`).
- `table_members`: Host and guest members per table (`removed_at` soft-removal).
- `table_rate_events`: DB rate limits for guest table joins and item writes.
- `confirmations`: HMAC-hashed 32-byte confirmation receipts with `cart_hash`, 10m TTL, and `used_at`.
- `orders`: Placed orders with `safety_receipt` JSONB and `address_snapshot`.
- `order_items`: Line-item snapshots (`dish_name_snapshot`, `price_snapshot`, `quantity`).
- `order_events`: Append-only order status timeline for SSE streaming.
- `conversations`: Per-user Genie chat threads.
- `messages`: Chat messages (`parts` JSONB with tool trace, preview, quick replies).
- `conversation_state`: Pending/confirmed confirmation IDs, `awaiting_ack`, `turnMaxTotal`/`turnMaxEta`, and `last_dish_ids`.
- `llm_runs`: Per-call provider, model, token counts, latency, and estimated USD cost.
- `llm_daily_usage`: Daily token totals per provider/model to enforce `GENIE_DAILY_TOKEN_BUDGET`.
- `mcp_call_log`: Argument-free MCP tool telemetry (tool name, status, duration).

---

## Security in one page

- **XSS & CSP:** React auto-escapes all rendered strings (`0` `dangerouslySetInnerHTML` usages in `src/`). `next.config.ts` sets `Content-Security-Policy` (`frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: microphone=(self)`.
- **Prompt injection:** `restaurants.description` is never selected in `catalog.ts`, `sanitizeToolOutput()` strips injection patterns and `description` keys, and `guards.ts` rejects forbidden args (`address`, `address_line`, `user_id`, `email`).
- **CSRF & Cookies:** Session and guest cookies use `HttpOnly; Secure; SameSite=lax`. Every cookie-authenticated write (including `/api/t/[token]/join` and `/items`) enforces `assertOriginForCookieWrite`. `/mcp` ignores cookies completely.
- **IDOR:** Every `/api/orders/*`, `/api/cart/*`, `/api/genie/conversations/*`, `/api/tables/*`, and `/api/t/*/items` route checks ownership and returns `404` for another user's ID (matching missing IDs).
- **Secrets & Logs:** `.next/static/` has `0` server secrets. `mcp_call_log`, `voice_rate_events`, and error handlers never log tokens, DB URLs, audio, or addresses. `isMockLlmEnabled()` throws if `GENIE_MOCK_LLM` is set on Vercel or in production.

---

## Known limits and what I did not build

- **In-memory circuit breakers and weather cache:** Reset per serverless instance on Vercel.
- **No OAuth 2.1 on `/mcp`:** Uses revocable Bearer tokens (`/connect` or `/api/eval/token`).
- **Static catalog gaps:** Pune and Delhi have `0` Biryani dishes in `data/dishes.json`.
- **No real payments or delivery:** Order lifecycle is simulated by `SIM_STEP_SECONDS`.
- **Signup email feedback:** `POST /api/auth/signup` returns `409 EMAIL_TAKEN` for clear form errors rather than hiding whether an email is registered.

---

## If I had one more week

1. Move circuit-breaker cooldowns and the Open-Meteo weather cache to Redis so serverless instances share quota state.
2. Add pin-code geocoding for user delivery addresses instead of city-center distance estimates.
3. Wire nightly 40-intent evals against the live Vercel URL into GitHub Actions so model regressions are caught automatically.
