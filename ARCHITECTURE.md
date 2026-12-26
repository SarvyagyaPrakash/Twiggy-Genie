# Architecture — Twiggy Genie (SafeTable, v1.0.0)

## System Overview

Every client surface—the `/genie` AI chat, guest `/t/<token>` group table pages, `/try` sessions, REST endpoints, and external MCP clients—routes through the shared `src/server/services/*` layer and pure `src/server/safety/*` checks before touching Neon Postgres.

```mermaid
flowchart TB
  Browser["Browser UI<br/>(/genie, /t/token, /try, /orders, /profile, /connect)"]
  ExtMcp["External MCP Clients<br/>(Claude Desktop, Cursor, MCP Inspector)"]

  subgraph NextApp["Next.js App Router (Vercel sin1)"]
    ChatAPI["POST /api/genie/chat + /confirm<br/>(SSE + JSON, Daily Caps)"]
    RestAPI["Commerce, Table, Auth, Voice & Suggestions APIs<br/>(/api/restaurants, /cart, /orders, /tables, /t, /voice/transcribe, /suggestions)"]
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

---

## Data Model (`22` Tables)

Defined in `src/server/db/schema.ts` across migrations `0000`–`0006`:

- **Identity & Access:** `users` (`is_eval`, `is_demo` guest flag), `profiles` (`diet`, `allergens`, `city`, `default_budget`, `address_line`), `tokens` (HMAC-SHA256 hashed, `session`/`bearer`, `label`, `last_used_at`, `revoked_at`), `login_attempts` (DB rate limiting), `voice_rate_events` (timestamp-only DB rate limiting for `POST /api/voice/transcribe`).
- **Catalog:** `restaurants` (`R001`–`R120`, `description` never selected/returned), `dishes` (`D0001`–`D3000`, `veg_type`, `jain_friendly`, `spice_level`, `allergens`, `price`).
- **Cart & Group Table Mode:** `carts` (`1:1` per user), `tables` (`host_user_id`, `join_token_hash`, `status`: `open`/`closed`/`ordered`, 24h `expires_at`), `table_members` (`table_id`, `kind`: `host`/`guest`, `removed_at`, `join_token_hash`), `table_rate_events` (`join`/`add` DB rate limits), `cart_items` (partial unique indexes for shared vs. personal lines).
- **Confirmed Ordering & Lifecycle:** `confirmations` (HMAC-hashed 32-byte token, SHA-256 `cart_hash`, 10-minute expiry, `used_at`), `orders` (`safety_receipt` JSONB, `address_snapshot`), `order_items`, `order_events`.
- **Genie Assistant & Observability:** `conversations`, `messages` (`parts` JSONB with trace, preview, quick replies), `conversation_state` (`pending_confirmation_id`, `pending_cart_hash`, `confirmed_confirmation_id`, `awaiting_ack`, `last_dish_ids`), `llm_runs`, `llm_daily_usage` (per-day/provider/model token totals for global cap enforcement), `mcp_call_log` (argument-free tool telemetry).

---

## Confirmation Gate Sequence

No model call can bypass human confirmation. Either the UI **Confirm order** button (`POST /api/genie/confirm`) or a plain affirmative (`"yes"`, `"haan kar do"`) triggers server-side placement:

```mermaid
sequenceDiagram
  actor User
  participant UI as Genie Chat / PreviewCard
  participant Agent as runGenieTurn (guards.ts)
  participant MCP as /mcp (preview_order / place_order)
  participant Orders as orders.ts (Postgres TX)

  User->>UI: "Order something spicy under 300"
  UI->>Agent: POST /api/genie/chat
  Agent->>Agent: extractMaxBudgetCap -> turnMaxTotal=300
  Agent->>MCP: search_restaurants(max_price<=300) -> add_to_cart -> preview_order(max_total<=300)
  MCP->>Orders: Validate rules + issue confirmation_id + cart_hash
  Orders-->>Agent: confirmation_id + safety_receipt
  Note over Agent: place_order is stripped from tool list; guard rejects without confirmed state
  Agent-->>UI: Render PreviewCard + store pendingConfirmationId
  alt User clicks Confirm order button
    UI->>Orders: POST /api/genie/confirm
  else User replies "yes" or "haan kar do"
    UI->>Agent: POST /api/genie/chat
    Agent->>Agent: isPlainAffirmative -> fast-path sets confirmedConfirmationId
    Agent->>MCP: place_order(confirmation_id)
  end
  MCP->>Orders: Lock cart FOR UPDATE -> re-verify safety & cart_hash -> UPDATE used_at IS NULL
  Orders-->>UI: 201 Order { order_id, status: PLACED } + SSE Tracker Card
```

---

## Provider Failover & Circuit Breaker Flow

```mermaid
flowchart LR
  Turn["runGenieTurn()"] --> Mock{"GENIE_MOCK_LLM=1?"}
  Mock -->|Yes (non-prod only)| Script["Scripted Mock Model"]
  Mock -->|No| Chain["Provider Chain<br/>1. google/gemini-flash-lite-latest<br/>2. groq/openai/gpt-oss-120b<br/>3. groq/qwen/qwen3.8-27b<br/>4. groq/openai/gpt-oss-20b<br/>5. google/gemini-2.5-flash<br/>6. openrouter/recursive/flint-v1.1:free"]
  Chain --> Circuit{"Circuit open /<br/>prompt > TPM?"}
  Circuit -->|Open or oversized| Next["Try next provider"]
  Circuit -->|Closed| Call["generateText(temp=0, steps<=8, tools<=8)"]
  Call -->|Success| Log["Record tokens in llm_runs & llm_daily_usage"]
  Call -->|413 oversized| Next
  Call -->|429/5xx/timeout| Trip["Open circuit (Retry-After or 60s/20s)"] --> Next
  Next -->|All tripped / daily cap hit| Banner["503 GENIE_BUSY / 429 QUOTA_EXHAUSTED -> Open Quick Order"]
```

---

## Key Decisions & Trade-offs

- **Own `/mcp` endpoint with `gi_` internal token vs. direct function calls:**  
  Genie calls `/mcp` over HTTP via `@ai-sdk/mcp` using a `300s` HMAC-signed internal Bearer token (`gi_`, accepted only by `/mcp`, rejected by browser/REST routes). This costs one internal HTTP hop per tool call, but guarantees external MCP clients and the first-party chat assistant execute the exact same `/mcp` auth, Zod contracts, and telemetry path.
- **State-aware tool pruning, token diet & 8-tool cap:**  
  Exposing every tool and full dish payloads inflated multi-step prompts (~10.9k tokens/turn in live eval). We expose only `search_restaurants`, `get_menu`, `add_to_cart`, and `preview_order` when the cart is empty, shorten tool descriptions, compact tool results sent to the model (`4×2` search, top-10 safe open `get_menu`, minimal cart/preview while keeping full typed data for UI/DB), trim history to 6 messages, and cap turns at `8` tool calls (`MAX_TOOL_CALLS_PER_TURN = 8`). On a 4-step mock order (`scripts/token-breakdown.ts`), prompt tokens dropped from `6,879` total (`1,720` avg) to `5,589` total (`1,397` avg, `1,749` max).
- **Deterministic fast paths & per-write budget/ETA guard:**  
  Vague greetings (`"something nice"`), empty-cart edits (`"make it two"`), plain confirmations (`"yes"`, `"haan kar do"`), and plain cancellations (`"no"`, `"nahi rehne do"`) run in TypeScript (`₹0`), while non-empty carts, pending previews, and affirmation+edits (`"yes but make it three"`) clear any pending preview and route to the model. `extractTurnLimits()` extracts budget, per-dish price, and ETA limits (English and Hinglish), persists them in `conversation_state`, clamps `search_restaurants`, and enforces `checkProjectedCartLimits()` (`OVER_LIMIT` + up to 3 safe in-city alternatives) before `add_to_cart` or `update_cart_item` reaches MCP.
- **Free-tier provider failover, TPM skipping & `503 GENIE_BUSY`:**  
  `runWithProviderFailover()` estimates prompt size and skips models whose cached/default TPM cap is smaller than the request, handles `413` without tripping the 60s circuit breaker, uses a 20s cooldown for `5xx`, and returns `503 GENIE_BUSY` (`retry_after_seconds`, `quick_order: true`, logged as `PROVIDERS_EXHAUSTED`) to open **Quick Order (No LLM)** cleanly. `isMockLlmEnabled()` refuses `GENIE_MOCK_LLM` whenever `VERCEL`, `VERCEL_ENV`, or `NODE_ENV=production` without `E2E_LOCAL_HARNESS=1`.
- **Group Table isolation, cookie auth & guest rate limits:**  
  Table share links (`/t/<token>`) use 32-byte random tokens stored hashed with a 24h TTL. Guests authenticate per table via an `HttpOnly; SameSite=Lax` cookie, and all state-changing table routes (`/api/t/[token]/join`, `/items` `POST`/`PATCH`/`DELETE`, and host `/api/tables/*`) enforce `assertOriginForCookieWrite`. `POST /api/try` enforces a Postgres-backed rate limit in `login_attempts` (`20`/hr per salted IP hash, `300`/hr global) without storing raw IPs or limiting `POST /api/eval/token`.
- **Open-Meteo weather with graceful fallback:**  
  City center coordinates come from average restaurant coordinates per city. Weather fetches time out at `3s` and cache for `30m`; failures fall back silently to IST time-of-day rules.
- **Optional Groq Whisper voice STT with browser fallback:**  
  `VoiceBar` records up to 20s / 1 MB via `MediaRecorder` (selecting `audio/webm;codecs=opus` on Chrome, `audio/mp4` on Safari, `audio/ogg;codecs=opus` on Firefox) and posts multipart audio to `POST /api/voice/transcribe` (session cookie or guest session + `Origin` check + DB rate limit in `voice_rate_events`). The server calls Groq's free-tier `whisper-large-v3-turbo` (`100` RPD / `10` RPM) with `language` (`en` or `hi`), a Roman-script Hinglish bias prompt, and `transliterateDevanagariToRoman()` when Hindi returns in Devanagari. Audio and transcripts are never stored or logged, transcripts pause for 1.5s with a cancel button before sending, and failures/rate-limits fall back automatically to browser `SpeechRecognition` and then typing.
- **Shared SafeTable rules (unchanged from Parts 1 & 2):**  
  Display-only `open_hours`, city alias normalization + `UNSERVED_CITY` for human signup/profile vs. lenient eval tokens, integer rupee totals, stateless timestamp-based order simulator + 50s SSE streams with `Last-Event-ID`, strict explicit-column selects hiding `restaurants.description`, and dual `Origin`-checked cookie / Bearer auth.

---

## Security Model & Known Limits

- **No XSS / Injection Execution:** React auto-escapes all chat, dish, and guest text (`0` `dangerouslySetInnerHTML` usages); `sanitizeToolOutput()` strips prompt-injection strings and `description` fields from tool output before it enters model context; `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Permissions-Policy: microphone=(self)` are enforced via `next.config.ts`.
- **Bundle & Log Hygiene:** `.next/static/` scans clean (`0` server secrets); `mcp_call_log`, `voice_rate_events`, table logs, and error responses never log or store database URLs, session/bearer/share tokens, voice audio, voice transcripts, or user addresses.
- **IDOR Isolation:** Every `/api/orders/*`, `/api/cart/*`, `/api/genie/conversations/*`, `/api/tables/*`, and `/api/t/*/items` mutation checks resource ownership (`404` or `403`).
- **Known Limits:** Free-tier circuit state is in-memory per serverless instance; Groq Whisper free tier caps at 100 RPD / 10 RPM and audio clips at 1 MB / 20s (sending audio to our server and Groq without storing it), falling back to browser Web Speech (Chrome/Edge) and typing; email uniqueness returns `409 EMAIL_TAKEN` on human signup; Pune and Delhi contain `0` Biryani dishes in the static catalog.
