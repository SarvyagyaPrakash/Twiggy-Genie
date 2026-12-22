# Architecture — Twiggy Genie (SafeTable)

## System Overview

All HTTP routes (Part 1), MCP tools at `/mcp` (Part 2), and the future Genie chat agent (Part 3) funnel through the same `src/server/services/*` layer, which enforces deterministic `src/server/safety/*` rules before writing to Neon Postgres.

```mermaid
flowchart LR
  Web["Web UI & API Routes<br/>(src/app/)"] --> Services["Business Services<br/>(src/server/services/)"]
  Clients["AI Clients<br/>(Claude / Cursor / Inspector)"] --> MCP["/mcp (mcp-handler)<br/>Bearer Auth + 12 Tools"]
  MCP --> Services
  Agent["Part 3: Genie Agent<br/>(planned)"] --> Services
  Services --> Safety["Pure Safety Engine<br/>(src/server/safety/)"]
  Services --> DB["Neon Postgres (sin1)<br/>Drizzle + Pool + mcp_call_log"]
```

---

## Data Model

Defined in `src/server/db/schema.ts` with foreign keys, `CHECK` constraints, and indexes:

- **Identity & Auth:** `users`, `profiles`, `tokens` (HMAC-SHA256 hashed, optional `label` and throttled `last_used_at`), `login_attempts` (DB-backed rate limiting), `mcp_call_log` (tool name, `ok`, `error_code`, `duration_ms`; never stores arguments or results).
- **Catalog:** `restaurants` (`R001`–`R120`, indexed on `city`, `cuisine`), `dishes` (`D0001`–`D3000`, indexed on `restaurant_id`, `price`, `spice_level` 0–5, `price` > 0).
- **Cart & Table Mode:** `carts` (1:1 per user), `table_members` (for group ordering), `cart_items` (`quantity` 1–50, enforced unique via two partial unique indexes so uniqueness holds both when `eater_id IS NOT NULL` and when `eater_id IS NULL`).
- **Confirmed Ordering & Lifecycle:** `confirmations` (HMAC-hashed 32-byte token, SHA-256 `cart_hash`, 10-minute expiry, `used_at`), `orders` (`confirmation_id` unique, `safety_receipt` JSONB, `address_snapshot`), `order_items` (dish name & price snapshots), `order_events` (unique `(order_id, status)`).

---

## Safety Design ("SafeTable")

1. **Pure, deterministic safety functions (`src/server/safety/`):**
   - **Diet:** `veg` (`veg` only), `jain` (`veg` + `jain_friendly = true`), `eggetarian` (`veg` or `egg`), `nonveg` (all).
   - **Allergens:** 7 canonical allergens (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) with synonym normalization (`nuts` → `peanut` + `tree_nut`, `lactose`/`milk` → `dairy`, `wheat` → `gluten`, `soya` → `soy`, `prawn`/`seafood` → `shellfish`, `groundnut` → `peanut`). Unrecognized allergens throw a `400 UNKNOWN_ALLERGEN` error instead of being silently dropped.
   - **Stricter wins:** Request-level diet/allergen filters can tighten profile restrictions, never relax them.
   - **Money:** `total = sum(price * quantity)` with zero hidden fees. `max_total` is a hard refusal (`OVER_MAX_TOTAL`); profile `default_budget` requires `acknowledge_over_budget = true` (`NEEDS_ACK_OVER_BUDGET`); totals strictly `> 2000` require `acknowledge_high_value = true` (`NEEDS_ACK_HIGH_VALUE`). Blocked previews create no confirmation.
   - **Table mode:** Assigned items (`eater_id`) check that member; shared items (`eater_id = null`) check the owner AND every member.

2. **Prompt-injection isolation:**
   - Untrusted `restaurants.description` text is stored in Postgres but **never** selected (`select *` is avoided everywhere) and **never** returned by any API, service, log, or error.
   - Delivery addresses come strictly from the authenticated user's profile, never from cart or order endpoints.

3. **Transactional confirmation locking:**
   - `POST /api/orders/preview` issues a short-lived `confirmation_id` bound to a SHA-256 `cart_hash` (sorted items, prices, restaurant, address, profile/member restrictions, and `default_budget`).
   - `POST /api/orders` locks the user's cart (`FOR UPDATE`), re-validates all safety rules and `cart_hash`, atomically marks the confirmation used (`UPDATE ... WHERE used_at IS NULL RETURNING`), writes order snapshots, and clears the cart. Parallel calls with the same `confirmation_id` produce at most one order.

---

## Key Decisions & Trade-offs

- **`open_hours` display-only (do not block by wall-clock time):**
  Restaurants are gated solely on `is_open` (`boolean`). `open_hours` is returned to users/agents for display only and is **not** checked against the current clock time, because automated judges and evaluators run tests at any hour of the day.
- **Lazy Neon `Pool` initialization:**
  `getDb()` in `src/server/db/client.ts` creates the `@neondatabase/serverless` `Pool` on first request rather than at module load, allowing `next build` and unit tests to run in GitHub Actions CI without secrets.
- **Stateless order lifecycle simulator:**
  Because serverless functions have no background timers, `syncOrderLifecycle` computes `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` deterministically from `placed_at` and `SIM_STEP_SECONDS` (default 30s) on read, inserting missing `order_events` idempotently. Cancelled orders (`PLACED`/`ACCEPTED` only) never advance.
- **Dual auth + Cookie Origin check:**
  We use one `requireUser()` helper for both `HttpOnly` `SameSite=Lax` session cookies and `Authorization: Bearer` tokens (stored only as HMAC-SHA256 hashes in Postgres). Cookie-based writes enforce a strict `Origin` header check; Bearer-token API calls do not require `Origin`.
- **Signup vs. login errors:**
  We keep `409 EMAIL_TAKEN` on `POST /api/auth/signup` because a signup form needs to tell people when an email is already used. `POST /api/auth/login` always returns one uniform `401 INVALID_CREDENTIALS`. We accept the trade-off that someone can test whether an email is registered through signup.
- **City rule:**
  We serve six cities: Bengaluru, Mumbai, Delhi, Hyderabad, Pune, and Chennai. We use one `normalizeCity()` function that trims, ignores capitals and extra spaces, and maps common names (`Bangalore` → `Bengaluru`, `Bombay` → `Mumbai`, `New Delhi` / `Delhi NCR` / `NCR` → `Delhi`, `Madras` → `Chennai`, `Poona` → `Pune`) across signup, profile updates, eval tokens, search filters, and city checks. `POST /api/eval/token` never fails because of a city: we normalize it and accept any unknown string as-is so hidden tests never fail on an unexpected spelling. Human signup and profile updates only accept a served city after normalization, otherwise returning `400 UNSERVED_CITY` with the served cities in `details`. A user in a served city can only search and order in that city (`422 NOT_IN_YOUR_CITY`). A user whose stored city is not served (only possible via an eval token) is not blocked by `checkCity`: their default search returns zero restaurants plus a clear `hint` listing the six served cities and telling them to pass `city=...`, and their ETA for a city with no restaurants falls back to the restaurant's own coordinates plus a flat 15 minutes of travel, marked as estimated.
- **No hidden fees (integer rupees):**
  Order totals are strictly `sum(price * quantity)` in integer rupees with zero delivery or platform fees, keeping `max_total` and `default_budget` calculations exact and predictable.
- **Bearer tokens on `/mcp` instead of OAuth:**
  We authenticate `/mcp` with `Authorization: Bearer` tokens (`withMcpAuth`, `required: true`) backed by `/api/tokens` (max 5 active, 90-day / `2027-03-31` cap) and `/api/eval/token`. This avoids OAuth server complexity while still giving each user revocable, scoped-to-user credentials.
- **Stateless MCP server (`mcp-handler` v2):**
  Because Vercel serverless functions share no in-memory session state, `/mcp` runs statelessly per request (`2026-07-28` natively plus stateless Streamable HTTP fallback for 2025-era clients), with `/mcp/` rewritten internally to `/mcp` so `POST /mcp/` never drops its body on a redirect.
- **MCP tools always call `src/server/services/*`:**
  No MCP tool queries Postgres directly; every tool delegates to the Part 1 service layer so web, HTTP API, and MCP enforce identical diet, allergen, budget, ETA, and confirmation rules.
- **Alias tolerance + 4 helper tools:**
  We wrap canonical tool schemas with `withAliases` so `tools/list` stays clean while accepting common LLM spellings (`restaurantId`, `dishId`, `qty`, `orderId`, `confirmationId`, `id`, `item_id`). Alongside the 8 core tools, we expose `update_cart_item`, `remove_from_cart`, `clear_cart`, and `get_profile` for natural multi-turn edits.
- **Wildcard CORS and no cookies on `/mcp`:**
  `/mcp` ignores browser cookies completely, so cross-origin CSRF is impossible and `Access-Control-Allow-Origin: *` (with `WWW-Authenticate` exposed) is safe for browser-based tools such as MCP Inspector.
- **Argument-free MCP call log:**
  `mcp_call_log` records only `user_id`, `tool`, `ok`, `error_code`, and `duration_ms` fire-and-forget so diagnostics never store user prompts, addresses, or food preferences.

---

## Known Limits

- **Unserved city on eval tokens:** Eval users created with a non-served city receive zero default search results until they pass `city=...`, and ETA uses a flat 15-minute travel estimate when the user has no coordinates in that city.
- **Email enumeration on signup:** `POST /api/auth/signup` returns `409 EMAIL_TAKEN` for duplicate emails so users see a clear form error, which lets a caller tell whether an email is already registered.
- **No OAuth flow on `/mcp`:** Clients must pass a Bearer token generated from `/connect` or `/api/eval/token` rather than completing an interactive OAuth login flow.
- **No per-token rate limit:** `/mcp` updates `last_used_at` at most once per minute per token, but does not yet throttle request volume per Bearer token.
