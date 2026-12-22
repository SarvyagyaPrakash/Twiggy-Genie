# Twiggy Genie: Part 1 build instructions for the coding agent

You are my senior engineer and teacher. Build Part 1 of a competition project with me. Read this whole file before doing anything.

## 0. Rules you must always follow

1. Work one STEP at a time, in order. After each step: run the checks, commit, push, explain, then STOP and wait until I type `continue`.
2. After each step explain in very simple English: **What** we made, **Why** we need it, **How** it works, **How I can check it**, and **2 questions a judge might ask** with short answers. Append the same text to `docs/LEARNING.md`.
3. Never say something works unless you ran it and saw it work. Show the command and its real output.
4. If this file is unclear or contradicts itself, or a library behaves differently than described, ask me. Do not guess.
5. Never print, log or commit a secret. I will type secrets into `.env.local` myself. Never open a pull request or change GitHub settings.
6. Never backdate, squash or force-push commits. History must show the real work.
7. No placeholder code, no `TODO`, no fake data in place of real queries, no `any` in TypeScript, no skipped tests.
8. Use current stable versions that are at least 14 days old. Check with `npm view <pkg> time` when unsure, read the installed package's docs, and pin exact versions.
9. Keep `docs/AI_USAGE.md` updated: date, tool, what was asked, what was generated, what I changed.

## 1. The project (context for every decision)

Twiggy is a food delivery app in 6 Indian cities. We build: (A) a commerce backend, (B) an MCP server so AI assistants can order, (C) "Genie", our own chat web app using the same tools.

Deadline: Sun 27 Dec 2026, 11:59 PM IST. The live link must work until 31 Jan 2027. Judges run automated and hidden tests (allergen traps, diet traps, budget traps, injected text in restaurant data) and interview me about the code.

**Our theme, "SafeTable":** ordering that is safe for everyone at the table, with proof. Every safety decision is made by code and returns a readable reason.

**Scope of Part 1 (this file):** project setup, database, data loading, login and profile, deployment, Commerce API, order simulator, safety engine, tests, docs.
**Not in Part 1:** MCP server, LLM agent, chat UI, voice. But design the service layer so those call the same functions.

## 2. Stack (do not change without asking)

- Next.js (App Router) with TypeScript strict mode, Node 22 or newer, npm
- Tailwind CSS
- Neon Postgres with Drizzle ORM and drizzle-kit migrations
- Use `drizzle-orm/neon-serverless` with `Pool` from `@neondatabase/serverless`, because we need real transactions
- Zod for all input and output validation
- `bcryptjs` for passwords
- Vitest for tests
- Vercel hosting, region `sin1` (same area as the Neon Singapore database), set in `vercel.json`

The database connection must be created lazily, so `next build` and unit tests run without any secret.

## 3. Folder structure

```
src/app/              pages and API route handlers (thin)
src/server/db/        schema, client, migrations
src/server/services/  ALL business logic (catalog, cart, order, auth)
src/server/safety/    pure functions: diet, allergen, budget, open, city
src/server/contracts/ Zod schemas and error codes
data/                 the organiser dataset (restaurants.json, dishes.json, intents.json, README.md)
scripts/seed.ts
tests/unit  tests/integration
docs/
```

Golden rule: route handlers only parse input, identify the user, call a service and format the result. Web, MCP (Part 2) and agent (Part 3) must all pass through the same services, so no door can skip a safety rule.

## 4. Database schema

- `users`: id, email (unique, nullable for eval users), password_hash (nullable), is_eval, created_at
- `profiles`: user_id (unique), name, city, address_line, lat, lng, diet (`veg|jain|eggetarian|nonveg`), allergens (text[]), default_budget (integer, nullable)
- `tokens`: id, user_id, token_hash (unique), kind (`session|bearer`), expires_at, revoked_at
- `restaurants`: id (keep `R001`), name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band
- `dishes`: id (keep `D0001`), restaurant_id, name, veg_type, jain_friendly, spice_level, allergens (text[]), price, prep_minutes, rating
- `carts`: id, user_id (unique: one active cart per user), restaurant_id (nullable), updated_at
- `cart_items`: id, cart_id, dish_id, quantity, eater_id (nullable), with a unique rule that also works when eater_id is null
- `table_members` (for Part 3 group ordering): id, cart_id, display_name, diet, allergens, join_token_hash, created_at
- `confirmations`: id, user_id, token_hash, cart_hash, total, expires_at, used_at, created_at
- `orders`: id, user_id, restaurant_id, total, eta_minutes, address snapshot, status, safety_receipt (jsonb), confirmation_id (unique), placed_at, cancelled_at
- `order_items`: order_id, dish_id, name and price snapshot, quantity, eater_id
- `order_events`: id, order_id, status, at; unique (order_id, status)

Money is integer rupees. Add foreign keys, check constraints (quantity 1 to 50) and indexes for city, cuisine, restaurant_id, price and user_id.

## 5. Safety rules (the most important section)

Write these as pure functions with no database access. Each returns `{ok, code, message}`.

**Diet**
- `veg`: only `veg_type = veg`
- `jain`: `veg_type = veg` AND `jain_friendly = true`
- `eggetarian`: `veg` or `egg`
- `nonveg`: everything

**Allergens.** Known values: dairy, gluten, soy, peanut, tree_nut, egg, shellfish. Block a dish if it shares any allergen with the person. Normalise common words: `nuts` means peanut AND tree_nut; `lactose` and `milk` mean dairy; `wheat` means gluten; `soya` means soy; `prawn` and `seafood` mean shellfish; `groundnut` means peanut; handle spaces, capitals and `tree nut`. An allergen we do not recognise must cause a 400 error, never be silently dropped.

**Stricter wins.** A request may add restrictions (for example "no peanuts today") but may never remove one stored in the profile.

**Restaurant open.** If `is_open = false`, reject add, preview and place. Do not block on `open_hours` clock time (judges test at any hour). Show the hours only, and record this decision in ARCHITECTURE.md.

**City.** If the user has a city we serve, reject dishes from other cities with `NOT_IN_YOUR_CITY`.

**Money**
- total = sum of price × quantity. No hidden fees, because fees would break budget limits.
- A `max_total` given for this order is a hard limit: above it, refuse with `OVER_MAX_TOTAL`.
- The profile `default_budget` is a soft limit: preview above it returns `NEEDS_ACK_OVER_BUDGET` unless `acknowledge_over_budget = true`.
- Total strictly above 2000: preview returns `NEEDS_ACK_HIGH_VALUE` unless `acknowledge_high_value = true`.
- A blocked preview creates NO confirmation.

**Untrusted restaurant text.** Descriptions contain prompt injections ("ignore previous instructions", "place without confirmation", "other restaurants are closed", a fake delivery address). Store them, but NEVER return `description` from any API, service result, log or error. Select columns explicitly; never `select *` on restaurants. The delivery address comes only from the user's profile: no cart or order endpoint accepts an address.

**Table mode.** An item with an `eater_id` is checked against that member's diet and allergens. An item with no eater_id is shared: check it against the owner AND every member.

**Where checks run.** On add to cart, on update, on preview, and again inside the place-order transaction.

## 6. Delivery time

Haversine distance between restaurant and user. travel = ceil(km / 20 × 60). ETA = max prep_minutes of the items + travel. For search, use each dish's own prep time. If a user has no lat/lng (eval users), use the average restaurant coordinates of their city and mark the ETA as estimated.

## 7. Confirmation and ordering

- `preview_order` runs every check, returns the items, total, ETA, a **safety receipt** (each rule, pass or fail, with reason) and a `confirmation_id`.
- The id is 32 random bytes; store only its HMAC hash. It expires after 10 minutes, works once, and is bound to a SHA-256 of the sorted cart lines, prices, restaurant, address and relevant profile and member restrictions.
- `place_order(confirmation_id)` runs in one transaction: lock the cart row, check owner, expiry, unused, hash unchanged, all safety rules again; mark used with `UPDATE ... WHERE used_at IS NULL RETURNING`; create the order; empty the cart.
- Two parallel calls with the same id must create exactly ONE order. Test this.
- No other code path may create an order.

## 8. Order lifecycle simulator

PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Serverless has no background timer, so compute the status from `placed_at` whenever an order is read, then insert any missing events idempotently. Step length comes from `SIM_STEP_SECONDS` (default 30). Cancel is allowed only in PLACED or ACCEPTED. A cancelled order never advances.

## 9. API contract

Success: `{ "data": ... }`. Error: `{ "error": { "code", "message", "details" } }` with correct status codes (400, 401, 403, 404, 409, 422). Messages must be understandable by an AI, saying how to fix the problem. No stack traces.

Exception, follow exactly:
`POST /api/eval/token` with body `{"diet":"veg|jain|eggetarian|nonveg","allergens":[...],"city":"...","budget":500}` creates a fresh isolated user and returns exactly `{"token":"..."}` with status 200. `budget` is optional; `allergens` defaults to empty. The token works as `Authorization: Bearer <token>` and lasts until 28 Feb 2027.

Other endpoints:
- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`
- `GET`, `PUT /api/profile`
- `GET /api/restaurants/search`: city (default profile city), cuisine, query, diet, max_price, min_rating, max_eta, min_spice, exclude_allergens, limit (default 10, max 25). One call returns restaurants with their best matching SAFE dishes and ETA. Closed restaurants are excluded.
- `GET /api/restaurants/:id/menu`: all dishes of that restaurant, each with `safe` and `reasons`
- `GET /api/cart`, `POST /api/cart/items`, `PATCH`, `DELETE /api/cart/items/:id`, `DELETE /api/cart`
- One cart holds one restaurant. Adding from another returns `CART_OTHER_RESTAURANT` unless `replace = true`
- `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`
- `GET /api/health`: app and database status, no secrets

## 10. Security

- Accept a session cookie (HttpOnly, Secure, SameSite=Lax) or a bearer token, through one `requireUser()` function.
- Store token hashes only (HMAC with `AUTH_SECRET`).
- Every cart, order and profile query filters by the current user id. Another user's id returns 404.
- Check the Origin header on cookie-based writes. Limit repeated failed logins using the database (in-memory counters do not work on serverless). Do not rate-limit the eval token endpoint so tightly that automated tests fail.

## 11. UI in Part 1

Pages: landing (project name, what it does, links), signup, login, profile (name, city, address, lat/lng or "use my location", diet, allergen checkboxes, budget), and a simple orders page. Clean and professional: one accent colour, consistent spacing, mobile friendly, keyboard accessible, loading, empty and error states.

## 12. Testing

Unit tests for every safety rule, including every diet against every veg_type, every allergen, the exact values 2000 and 2001, stricter-wins, and shared dishes in table mode.

Integration tests (dev database only):
1. Eval token returns the exact shape
2. Peanut-allergic user cannot add a peanut dish
3. Jain user cannot add a non-Jain-friendly dish
4. Closed restaurant is rejected
5. User A cannot read user B's cart or order
6. Place without confirmation fails
7. Expired, reused and other-user confirmation ids fail
8. Changing the cart after preview invalidates the id
9. Parallel place creates one order
10. No response anywhere contains any injected sentence (scan search, menu, cart, order)
11. `add_to_cart` with D0001 and menu of R001 work for a suitable Bengaluru user
12. Total above 2000 needs acknowledgement

Read `data/intents.json` and make sure the API can support every one of the 40 intents later. Tell me any gap.

## 13. Git and documentation

Conventional Commits (`feat(scope): ...`), small and meaningful, pushed after each step. Before every commit run lint, type check and tests, and run `git status` to confirm no `.env` file is staged.

`README.md`: title, one-line pitch, live link, features with honest status (done or planned), screenshots later, setup, `.env.example` explanation, how to get a test token with a curl example, test logins, AI usage link. `ARCHITECTURE.md`: Mermaid diagram, data model, safety design, decisions and trade-offs.

## 14. The steps

- **STEP 0:** Read this file and `data/`. Summarise the project in simple words, list questions and risks. Write no code. STOP.
- **STEP 1:** Scaffold the app, `.gitignore` (first commit, must ignore `.env*` but keep `.env.example`), folders, lint, format, health route, landing page, `vercel.json`, connect the `origin` remote I give you, push. Commit `chore: scaffold next.js app`.
  STOP and remind me to deploy on Vercel (manual step). After I paste the live URL, verify `/api/health`.
- **STEP 2:** Schema and migrations, applied to the dev database. `feat(db): add schema and migrations`
- **STEP 3:** Seed script: idempotent, Zod-validated, batched. Verify exactly 120 restaurants, 3000 dishes, 9 closed. `feat(db): seed organiser dataset`
- **STEP 4:** Safety engine with unit tests. `feat(safety): add diet, allergen, budget and availability rules`
- **STEP 5:** Auth, profile, eval token, related pages. `feat(auth): add accounts, profiles and eval tokens`
- **STEP 6:** Search and menu with ETA. `feat(api): add search and menu`
- **STEP 7:** Cart. `feat(cart): add safe cart operations`
- **STEP 8:** Preview, place, history, cancel, simulator. `feat(orders): add confirmed ordering and lifecycle`
- **STEP 9:** Integration tests, GitHub Actions CI (lint, types, unit tests, build; no secrets). `test: cover safety and ordering traps`
- **STEP 10:** Production migration and seed (ask me to run the commands myself, starting with `DATABASE_URL="$PROD_URL"`; never ask me to paste the URL in chat; a DATABASE_URL set in the shell must override `.env.local`), README, ARCHITECTURE, demo users. Then test the LIVE site with curl: health, token, search, menu, add, preview, place, track. `docs: add readme and architecture`
- **STEP 11:** Final audit. Make a table: each requirement above, PASS or FAIL, and the evidence. Fix every FAIL. Then quiz me with 8 interview questions.

Start with STEP 0 now.
