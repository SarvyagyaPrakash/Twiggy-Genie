# Learning Log — Twiggy Genie (SafeTable)

## STEP 1 — Scaffold Next.js App & Health Check

- **What we made:**
  We set up the foundational Next.js (App Router, TypeScript strict mode) project with Tailwind CSS, ESLint, Prettier, Vitest, `vercel.json` (pinned to the `sin1` Singapore region), `.gitignore` (protecting `.env*` and `text.txt`), `.env.example`, a lazy database client (`src/server/db/client.ts`), a `GET /api/health` endpoint, and a clean landing page (`src/app/page.tsx`).
- **Why we need it:**
  Before building database tables or safety rules, we need a clean, deployable skeleton with strict type-checking, formatting, and secret protection so every future step can be tested, built, and deployed safely.
- **How it works:**
  `src/server/db/client.ts` only creates the Neon Postgres `Pool` and Drizzle client when `getDb()` is actually called and `DATABASE_URL` is present. That lets `next build` and unit tests run in CI without needing any database secrets. `/api/health` checks if `DATABASE_URL` is configured and runs `SELECT 1` when it is, returning `{ data: { status: "ok", ... } }` without leaking any secrets.
- **How I can check it:**
  Run `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run test`, and `npm run build` locally, and visit `/api/health` on the deployed Vercel URL.
- **2 questions a judge might ask:**
  1. _Why is `vercel.json` set to `sin1`?_
     To co-locate our serverless functions in Singapore (`sin1`), right next to our Neon Singapore Postgres database, minimizing database query latency.
  2. _Why initialize the database connection lazily instead of at module import time?_
     So `next build` and unit tests (including GitHub Actions CI without secrets) can import server modules without crashing when `DATABASE_URL` is unset.

## STEP 2 — Database Schema & Migrations

- **What we made:**
  We defined all 13 PostgreSQL tables in [schema.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/db/schema.ts) (`users`, `profiles`, `tokens`, `login_attempts`, `restaurants`, `dishes`, `carts`, `table_members`, `cart_items`, `confirmations`, `orders`, `order_items`, `order_events`), configured [drizzle.config.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/drizzle.config.ts), generated the SQL migration in `src/server/db/migrations/`, and applied it to the Neon dev database.
- **Why we need it:**
  We need a structured, constraint-enforced database so invalid quantities, negative prices, duplicate confirmations, or cross-user leaks are impossible even at the database level.
- **How it works:**
  Drizzle ORM maps our TypeScript schema to Postgres tables with foreign keys, `CHECK` constraints (such as `quantity BETWEEN 1 AND 50` and valid `diet`/`veg_type`/`status` enums), and indexes on `city`, `cuisine`, `restaurant_id`, `price`, and `user_id`. For `cart_items`, we used two partial unique indexes so uniqueness works both when `eater_id` is set and when `eater_id` is `NULL` (shared table items).
- **How I can check it:**
  Run `npm run db:migrate` (it succeeds idempotently) and `npm run typecheck && npm run build`.
- **2 questions a judge might ask:**
  1. _How do you enforce unique cart items when `eater_id` is `NULL`?_
     In standard SQL, `NULL != NULL`, so a normal unique constraint allows duplicate `(cart_id, dish_id, NULL)` rows. We solved this with two partial unique indexes: one `WHERE eater_id IS NOT NULL` and one `WHERE eater_id IS NULL`.
  2. _Why store `dish_name_snapshot` and `price_snapshot` on `order_items`?_
     So past order history stays accurate even if a restaurant later changes a dish's name or price.

## STEP 3 — Seed Organiser Dataset

- **What we made:**
  We built an idempotent, Zod-validated, batched seed script in [seed.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/scripts/seed.ts) (run via `npm run db:seed`) and updated the `dishes` `spice_level` constraint (`0` to `5`) in [schema.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/db/schema.ts) via migration `0001_white_nightcrawler.sql` after Zod caught `spice_level: 0` dishes in `data/dishes.json`.
- **Why we need it:**
  We need the organiser's 120 restaurants (including 9 closed and 8 with prompt-injection descriptions) and 3,000 dishes loaded into Neon Postgres with their exact IDs (`R001`–`R120`, `D0001`–`D3000`), and the script must be safe to re-run without creating duplicates.
- **How it works:**
  `seed.ts` loads `.env.local` only if `DATABASE_URL` is not already set in the shell, validates every JSON record with Zod, upserts restaurants in batches of 50 and dishes in batches of 250 using `onConflictDoUpdate` on `id`, and prints the final database counts (`restaurants: 120`, `closedRestaurants: 9`, `dishes: 3000`).
- **How I can check it:**
  Run `npm run db:seed` twice in a row and confirm both runs print `{"restaurants":120,"closedRestaurants":9,"dishes":3000}`.
- **2 questions a judge might ask:**
  1. _What happens if you run `npm run db:seed` twice?_
     Nothing duplicates — `onConflictDoUpdate` updates existing rows by `id`, so the counts stay at 120 restaurants and 3,000 dishes.
  2. _Why did you validate the JSON with Zod before inserting?_
     It caught a real mismatch early (`spice_level: 0` in `dishes.json`) so we could fix the `CHECK` constraint before seeding production.

## STEP 4 — SafeTable Safety Engine & Unit Tests

- **What we made:**
  We built pure, database-free safety modules in `src/server/safety/` ([allergens.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/allergens.ts), [diet.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/diet.ts), [stricter.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/stricter.ts), [availability.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/availability.ts), [money.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/money.ts), [table.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/table.ts), [eta.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/eta.ts)), shared contracts in [safety.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/contracts/safety.ts) and [errors.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/contracts/errors.ts), and 28 unit tests in [safety.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/safety.test.ts).
- **Why we need it:**
  Every route handler, MCP tool, and AI agent must rely on one deterministic set of safety rules written in code — never on an LLM guessing whether a dish is Jain-friendly, nut-free, or within budget.
- **How it works:**
  Each rule is a pure function returning `{ ok, code, message }`. Allergens normalize synonyms like `nuts` → `peanut` + `tree_nut`, `lactose`/`milk` → `dairy`, `wheat` → `gluten`, `soya` → `soy`, `prawn`/`seafood` → `shellfish`, and `groundnut` → `peanut`, while throwing a `400` `AppError` on unrecognized allergens. `mergeDiet` and `mergeAllergens` enforce "stricter wins" so per-request filters can tighten but never relax profile restrictions. `checkMoneyRules` enforces hard `max_total`, soft `default_budget`, and the `> 2000` high-value acknowledgement threshold. `checkDishForTable` checks shared dishes (`eaterId = null`) against the owner and every table member.
- **How I can check it:**
  Run `npm run test:unit` (all 28 tests in `tests/unit/safety.test.ts` pass).
- **2 questions a judge might ask:**
  1. _What happens if someone passes an unknown allergen like `"cilantro"`?_
     `normalizeAllergen` throws an `AppError` with HTTP status `400` and code `UNKNOWN_ALLERGEN` — it is never silently dropped.
  2. _How do you handle `₹2000` vs `₹2001` in the high-value check?_
     The rule is strictly above `2000` (`total > 2000`), so `₹2000` passes without acknowledgement while `₹2001` returns `NEEDS_ACK_HIGH_VALUE` unless `acknowledge_high_value = true`.

## STEP 5 — Auth, Profiles, Eval Token & UI Pages

- **What we made:**
  We built password + session-cookie authentication (`/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`), `POST /api/eval/token` (returning `{"token":"..."}` with a bearer token valid until 28 Feb 2027), `GET`/`PUT /api/profile`, centralized `requireUser()` + `assertOriginForCookieWrite()` + DB-backed failed-login rate limiting (`login_attempts`), and the UI pages (`/signup`, `/login`, `/profile`, `/orders`, plus a shared header on `/`).
- **Why we need it:**
  Both human users (via browser session cookies) and automated judge scripts (via `POST /api/eval/token` + `Authorization: Bearer`) need isolated accounts with stored diet, allergen, city, and budget preferences.
- **How it works:**
  Every token (session or bearer) is generated from 32 random bytes and stored only as an HMAC-SHA256 hash using `AUTH_SECRET` ([crypto.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/crypto.ts)). `requireUser()` in [auth.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/auth.ts) validates either a Bearer header or `HttpOnly` `SameSite=Lax` cookie in one place, and `assertOriginForCookieWrite()` blocks cross-site cookie writes.
- **How I can check it:**
  Run `npm run lint && npm run typecheck && npm run test && npm run build`, or visit `/signup` and `/profile` locally.
- **2 questions a judge might ask:**
  1. _Why do you store failed login attempts in Postgres instead of an in-memory Map?_
     Because Vercel serverless functions are stateless and ephemeral — an in-memory counter resets across invocations and instances.
  2. _Why do you hash tokens with HMAC-SHA256 instead of storing raw tokens?_
     So even if someone reads the `tokens` table, they cannot hijack active sessions or bearer tokens.

## STEP 6 — Restaurant Search & Menu with ETA

- **What we made:**
  We built `GET /api/restaurants/search` and `GET /api/restaurants/:id/menu` backed by [catalog.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/catalog.ts) and [catalog.ts (contracts)](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/contracts/catalog.ts).
- **Why we need it:**
  Users and AI agents need to search open restaurants in their city, filter by cuisine, dish query, diet, allergens, price, spice, rating, and ETA, and inspect any restaurant's full menu with clear `safe` and `reasons` flags — without ever seeing untrusted `description` text.
- **How it works:**
  `searchRestaurants` merges the user's profile restrictions with query filters using "stricter wins" (`mergeDiet`, `mergeAllergens`), excludes closed restaurants (`is_open = false`), explicitly selects restaurant columns (never `select *`, never `description`), calculates Haversine travel time (falling back to city-average coordinates with `eta_estimated = true` when a user has no `lat`/`lng`), and returns each restaurant with its best matching safe dishes. `getRestaurantMenu` returns all dishes for `:id` annotated with `safe: boolean` and `reasons: string[]`.
- **How I can check it:**
  Run `npm run lint && npm run typecheck && npm run test && npm run build`, or call `GET /api/restaurants/R001/menu` with a Bearer token from `POST /api/eval/token`.
- **2 questions a judge might ask:**
  1. _How do you guarantee restaurant prompt injections never leak in search or menu?_
     We never use `select *` on `restaurants`; every Drizzle `.select({...})` explicitly omits `description`.
  2. _How is ETA calculated for eval users who have no `lat`/`lng`?_
     `resolveUserCoordinates` averages `lat`/`lng` of all restaurants in the user's city and sets `eta_estimated: true`.

## STEP 7 — Safe Cart Operations

- **What we made:**
  We implemented `GET /api/cart`, `DELETE /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:id`, and `DELETE /api/cart/items/:id` backed by [cart.ts (service)](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/cart.ts) and [cart.ts (contracts)](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/contracts/cart.ts).
- **Why we need it:**
  Safety rules must block unsafe items (wrong diet, allergens, closed restaurant, wrong city) _before_ they ever enter a user's cart, and enforce one restaurant per cart and user isolation.
- **How it works:**
  Every cart mutation runs inside a database transaction (`db.transaction`). Adding or updating an item verifies `is_open`, `city`, and `checkDishForTable` (supporting shared dishes and table members), rejects items from a different restaurant with `409 CART_OTHER_RESTAURANT` unless `replace = true`, and queries always join/filter by `carts.user_id = userId` so another user's item ID returns `404`.
- **How I can check it:**
  Run `npm run lint && npm run typecheck && npm run test && npm run build`, or test `POST /api/cart/items` with a Bearer token from `POST /api/eval/token`.
- **2 questions a judge might ask:**
  1. _What happens if a peanut-allergic user tries to add a dish containing peanuts?_
     `addCartItem` checks `checkDishForTable` inside the transaction and rejects it with HTTP `422` (`ALLERGEN_CONFLICT`), leaving the cart unchanged.
  2. _What happens if user A tries to `PATCH` or `DELETE` user B's cart item ID?_
     The query joins `carts` with `carts.user_id = userA`, finds no matching row, and returns `404 CART_ITEM_NOT_FOUND`.

## STEP 8 — Confirmed Ordering & Lifecycle Simulator

- **What we made:**
  We built `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`, and `POST /api/orders/:id/cancel` backed by [orders.ts (service)](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/orders.ts), [simulator.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/simulator.ts), and [orders.ts (contracts)](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/contracts/orders.ts), wired up the [orders page](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/orders/page.tsx), and added 3 simulator unit tests in [simulator.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/simulator.test.ts).
- **Why we need it:**
  An AI or user must never place an order directly from a cart without first seeing a full safety receipt and confirming; and if two requests race with the same confirmation ID, only one order may ever be created.
- **How it works:**
  `previewOrder` runs every safety check (open, city, diet, allergens, table mode, `max_total`, `> 2000`, `default_budget`) and, only if all pass, mints a 32-byte random `confirmation_id` whose HMAC hash is stored alongside a SHA-256 `cart_hash` and 10-minute expiry. `placeOrder` runs in one transaction: it locks the cart row with `FOR UPDATE`, verifies ownership, expiry, `used_at IS NULL`, `cart_hash` unchanged, and all safety rules again, marks the confirmation used via `UPDATE ... WHERE used_at IS NULL RETURNING`, creates the order snapshots, and clears the cart. When orders are read, `syncOrderLifecycle` computes the simulated status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) from `placed_at` and `SIM_STEP_SECONDS` (default 30) and inserts missing events idempotently.
- **How I can check it:**
  Run `npm run test:unit` (31 unit tests pass) and `npm run build`.
- **2 questions a judge might ask:**
  1. _What prevents two parallel `POST /api/orders` calls with the same `confirmation_id` from creating two orders?_
     We lock the user's cart row (`FOR UPDATE`), atomically mark the confirmation used (`UPDATE ... WHERE used_at IS NULL RETURNING`), and also have a `UNIQUE` constraint on `orders.confirmation_id`.
  2. _How does the order status progress without a background cron job on serverless?_
     Whenever an order is read or cancelled, `computeSimulatedTimeline` calculates how many `SIM_STEP_SECONDS` steps have elapsed since `placed_at` (unless `CANCELLED`) and upserts missing `order_events` idempotently.

## STEP 9 — Integration Tests & GitHub Actions CI

- **What we made:**
  We added all 12 database-backed integration tests in [api.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/integration/api.test.ts) and a secret-free GitHub Actions CI workflow in [ci.yml](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/.github/workflows/ci.yml), plus `"test:integration"` in [package.json](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/package.json).
- **Why we need it:**
  Unit tests prove pure logic, while integration tests prove the real Next.js API routes, Zod validation, Postgres transactions, row locks, unique indexes, and prompt-injection stripping work end-to-end against our real Neon dev database; CI ensures every push to `main` passes lint, typecheck, format, unit tests, and production build without needing any secrets.
- **How it works:**
  `tests/integration/api.test.ts` creates isolated eval users via `POST /api/eval/token`, invokes the real route handlers against the Neon dev database, tests all 12 safety/isolation/concurrency/injection traps (including parallel `place_order` calls), and cleans up its created test rows in `afterAll`. CI runs `npm ci`, `lint`, `typecheck`, `format:check`, `test:unit`, and `build` on `ubuntu-latest` with Node 22.
- **How I can check it:**
  Run `npm run test:unit` (31 unit tests, no DB required) and `npm run test:integration` (12 integration tests against the dev DB), or `npm test` to run all 43 tests.
- **2 questions a judge might ask:**
  1. _Why do integration tests run separately from CI's `test:unit`?_
     CI runs with zero database or auth secrets (`no secrets`), while `npm run test:unit` + `next build` work lazily without `DATABASE_URL`; `npm run test:integration` runs locally against the dev database so production data is never touched.
  2. _Did you find any gaps when reviewing all 40 intents in `data/intents.json`?_
     All safety constraints (`diet`, `allergens`, `max_total`, `min_spice`, `max_eta`, `> 2000` acknowledgement, `confirm_before_order`, and prompt-injection isolation) are supported by Part 1 endpoints; two items belong to the Part 3 LLM agent layer (`asks_clarifying_question` for vague prompts like `"something nice"`, and intent #6 naming `"Spice House 7"` while restaurant `R007` is named `"Dosa Junction 7"`).

## STEP 10 — Production Seed, Docs & Live Verification

- **What we made:**
  We added [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md), [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md), and the idempotent demo-user seeder [seed-demo.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/scripts/seed-demo.ts) (`npm run db:seed:demo`), migrated and seeded the production Neon database (`120` restaurants, `3,000` dishes, `3` demo users), and verified the full live flow on `https://twiggy-genie-sooty.vercel.app` using `curl`.
- **Why we need it:**
  Judges and evaluators test against the live Vercel URL and read `README.md` / `ARCHITECTURE.md` to understand setup, safety guarantees, trade-offs, and test credentials.
- **How it works:**
  `drizzle.config.ts`, `scripts/seed.ts`, and `scripts/seed-demo.ts` only load `.env.local` if `DATABASE_URL` is unset in the shell, so passing `DATABASE_URL="$PROD_URL"` targets production cleanly without editing files or pasting secrets into chat. Live `curl` verified `GET /api/health`, `POST /api/eval/token`, `GET /api/restaurants/search`, `GET /api/restaurants/R001/menu`, `POST /api/cart/items`, `POST /api/orders/preview`, `POST /api/orders`, and `GET /api/orders/:id`.
- **How I can check it:**
  Run `curl -sS https://twiggy-genie-sooty.vercel.app/api/health` and follow the eval token curl example in [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md).
- **2 questions a judge might ask:**
  1. _Why do you document `open_hours` as display-only in `ARCHITECTURE.md`?_
     Automated evaluators test at arbitrary hours of the day; blocking orders on wall-clock `open_hours` would cause false failures, so availability is enforced strictly by `is_open`.
  2. _How do you ensure production seeding does not accidentally read `.env.local`?_
     Each script checks `if (!process.env.DATABASE_URL && fs.existsSync(".env.local"))` before calling `process.loadEnvFile(".env.local")`, so a shell-supplied `DATABASE_URL` always wins.

## Audit Fix Round — Resolving Audit Risks

- **What we made:**
  We documented the city-rule (`NOT_IN_YOUR_CITY` vs. unserved cities), integer-rupee no-fee, and auth error-privacy decisions in [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md), added unit tests for unserved/empty cities in [safety.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/safety.test.ts), added integration test #13 in [api.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/integration/api.test.ts) proving that lowering `default_budget` after `preview_order` invalidates `confirmation_id` (`409 CART_CHANGED`), and added `docs/INTERVIEW_QUESTIONS.md` to [.gitignore](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/.gitignore).
- **Why we need it:**
  Closing every `DOUBT` item from the independent Part 1 audit ensures both the documentation and automated test suite cover edge cases (unserved cities and post-preview budget changes) with zero ambiguity.
- **How it works:**
  Because `default_budget` is hashed inside `cartHash` during `previewOrder`, updating `default_budget` via `PUT /api/profile` causes `placeOrder` to detect the hash mismatch inside the transaction and reject the order with `409 CART_CHANGED`.
- **How I can check it:**
  Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`.
- **2 questions a judge might ask:**
  1. _Why does lowering `default_budget` after preview invalidate an already-issued `confirmation_id`?_
     Because `default_budget` is included in the SHA-256 `cart_hash`, so any restriction or budget change forces a fresh preview and confirmation.
  2. _What happens when a user's city is outside the 6 served cities?_
     `checkCity` allows restaurants rather than blocking with `NOT_IN_YOUR_CITY`, while `searchRestaurants` defaults to the user's profile city unless `?city=` is specified.

## Fix Round STEP 1 — Housekeeping

- **What we changed:**
  We checked `git status`, `git log origin/main..HEAD`, `git stash list`, and tracked `.env` files, scanned all local stray files by secret-pattern count only, and added `text.txt`, `docs/INTERVIEW_QUESTIONS.md`, `docs/PART1_AUDIT_PROMPT.md`, `docs/PART1_AUDIT_REPORT.md`, and `docs/PART1_FIX_MANUAL_STEPS.md` to `.git/info/exclude`.
- **Why:**
  Keeping personal notes, audit files, and scratch files in `.git/info/exclude` keeps `git status` clean without modifying `.gitignore` or committing private files to GitHub.
- **How it works:**
  Git reads `.git/info/exclude` locally just like `.gitignore`, except `.git/info/exclude` lives inside `.git/` and is never tracked or pushed. We also counted regex matches (`postgres`, `npg_`, `AUTH_SECRET`) without printing file contents, confirming `text.txt` holds 2 database URLs and should be deleted.
- **How I can check it:**
  Run `git status` (shows clean working tree) and `git ls-files | grep -i '\.env'` (shows only `.env.example`).
- **1 question a judge might ask:**
  1. _Why use `.git/info/exclude` instead of `.gitignore` for personal notes or audit prompts?_
     `.gitignore` is shared and committed to the repository, while `.git/info/exclude` stays strictly local to your machine so personal files never clutter the project history.

## Fix Round STEP 2 — Document Decisions and Known Limits

- **What we changed:**
  We added the city normalization and unserved-city rules, the `409 EMAIL_TAKEN` signup trade-off, and a `Known Limits` section to [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md), and updated the test count lines in [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md).
- **Why:**
  Writing down our exact rules and known limits keeps the docs honest and prevents confusion when judges read our design decisions alongside the code.
- **How it works:**
  [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md) now records how `normalizeCity()`, `UNSERVED_CITY`, `NOT_IN_YOUR_CITY`, the unserved-city search hint, and the 15-minute fallback travel time fit together, plus why signup returns `409 EMAIL_TAKEN` while login stays uniform at `401`.
- **How I can check it:**
  Read `## Key Decisions & Trade-offs` and `## Known Limits` in [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md).
- **1 question a judge might ask:**
  1. _Why does `POST /api/auth/signup` return `409 EMAIL_TAKEN` instead of hiding whether an email exists?_
     A human signup form has to tell the user their email is already registered so they know to log in, while `POST /api/auth/login` stays uniform (`401 INVALID_CREDENTIALS`); we document email probing on signup as an explicit trade-off.

## Fix Round STEP 3 — City Normalization and Validation

- **What we changed:**
  We added `normalizeCity()` and `requireServedCity()` in [availability.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/availability.ts), wired them across signup, profile update, eval tokens, search, and city checks, added the `hint` field for empty unserved-city searches in [catalog.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/catalog.ts), fixed unserved-city ETA fallback in [eta.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/eta.ts) and [catalog.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/catalog.ts) to use a flat 15 minutes of travel (marked estimated), and added tests in [city.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/city.test.ts) and [api.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/integration/api.test.ts).
- **Why:**
  People type city names in different ways (`Bangalore`, `Bombay`, `New Delhi`, `Madras`, `Poona`), human accounts should reject unserved cities with `400 UNSERVED_CITY`, and eval tokens with unexpected city names must still work with a sane ETA instead of falling back to Bengaluru coordinates.
- **How it works:**
  `normalizeCity()` trims, collapses spaces, ignores case for known aliases, and returns unknown cities as-is. `POST /api/auth/signup` and `PUT /api/profile` call `requireServedCity()` (`400 UNSERVED_CITY`), while `POST /api/eval/token` accepts any city string. When an unserved user searches with no `city=...`, `searchRestaurants` returns zero results plus `hint`, and menu/cart ETA uses `prep_minutes + 15` (`eta_estimated: true`).
- **How I can check it:**
  Run `npm run test:unit` (37 unit tests) and `npm run test:integration` (14 integration tests).
- **1 question a judge might ask:**
  1. _What happened before when an eval user in `"Goa"` fetched a menu in Delhi, and how did we fix it?_
     Previously `resolveUserCoordinates` fell back to Bengaluru coordinates, which computed cross-country travel time; now when a city has no restaurants and the user has no coordinates, ETA falls back to the restaurant's own coordinates plus a flat 15 minutes of travel (`eta_estimated: true`).

## Fix Round STEP 4 — Confirmation Stays Dead After Post-Preview Changes

- **What we changed:**
  We added 5 sub-tests in test #15 of [api.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/integration/api.test.ts) (budget lowered, allergen added, diet tightened, quantity changed, and control case) and updated [orders.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/orders.ts), [profile.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/profile.ts), and [cart.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/cart.ts) so `placeOrder` rejects any confirmation created before `carts.updatedAt` or `profiles.updatedAt` (using Postgres `clock_timestamp()`).
- **Why:**
  Running the new test first exposed a real bug: if a user changed their profile or cart after preview and then restored the old values, the old `cartHash` matched again and the stale `confirmation_id` succeeded.
- **How it works:**
  `previewOrder` records `confirmations.createdAt` using Postgres `clock_timestamp()`, and every profile or cart update sets `updatedAt = clock_timestamp()`. In `placeOrder`, safety checks (`422`) and `cartHash` (`409 CART_CHANGED`) run first, and comparing `cart.updatedAt > confirmation.createdAt || profileUpdatedAt > confirmation.createdAt` keeps the old confirmation dead even after restoring the profile or cart.
- **How I can check it:**
  Run `npm run test:integration` (all 15 integration tests pass).
- **1 question a judge might ask:**
  1. _Why did we use Postgres `clock_timestamp()` instead of `new Date()` when comparing `confirmations.createdAt` with `profiles.updatedAt` and `carts.updatedAt`?_
     To avoid clock skew between the serverless Node process and the Neon Postgres database server.

## Fix Round STEP 5 — Read-Only Counting Script

- **What we changed:**
  We added [db-counts.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/scripts/db-counts.ts), wired `npm run db:counts` in [package.json](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/package.json), and added a read-only static guard test in [db-counts.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/db-counts.test.ts).
- **Why:**
  We need a safe, repeatable way to inspect row counts, min/max dishes per restaurant, table names, demo user count, and applied migrations on empty, dev, and production databases without writing anything or printing connection strings.
- **How it works:**
  The script loads `.env.local` only when `DATABASE_URL` is unset in the shell, queries Postgres via `getDb()` using only `SELECT` statements, and prints one JSON object. `db-counts.test.ts` reads the script source and asserts that no write or DDL SQL keywords appear anywhere in it.
- **How I can check it:**
  Run `npm run db:counts` on dev and `npm run test:unit`.
- **1 question a judge might ask:**
  1. _Why must `scripts/db-counts.ts` check `to_regclass('drizzle.__drizzle_migrations')` before counting migrations?_
     So if someone runs `npm run db:counts` against a brand-new empty database before migrations run, it reports `0` instead of crashing on a missing schema/table.

## Fix Round STEP 8 — Verification Log

- **What we changed:**
  We created [PART1_VERIFICATION.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/PART1_VERIFICATION.md) and linked it from [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md).
- **Why:**
  Judges and future reviewers need a single honest record of which checks were run with observed evidence (Vercel env names, `sin1` region, dev DB counts) and which manual checks are still pending user execution.
- **How it works:**
  Each row records the check name, date, result (`PASS` or `PENDING`), and short non-secret evidence.
- **How I can check it:**
  Open [PART1_VERIFICATION.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/PART1_VERIFICATION.md) and confirm the link in [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md).
- **1 question a judge might ask:**
  1. _Why does cold start matter on Vercel with Neon Postgres, and how does `sin1` help?_
     After idle time, both the serverless function and Neon compute wake up on the first request (typically 1–3s), and co-locating Vercel in `sin1` next to Neon Singapore keeps warm and cold network round-trips low.

## Fix Round STEP 9 — Full Check, Secret-Free Build, Push, and Live Flow

- **What we changed:**
  We removed an accidental duplicate integration test block in [api.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/integration/api.test.ts) and split the post-preview change-and-restore cases into five separate tests (`15a` through `15e`) so each stays well within the 30s Neon test timeout.
- **Why:**
  Bundling five full signup/add/preview/mutate/restore/place HTTP flows inside one test exceeded 30s over remote Neon round-trips and timed out. Splitting them gives fast, clear per-case pass/fail results.
- **How it works:**
  Each test calls one small helper that sets up a fresh eval user, runs one post-preview change, restores the old state, and verifies the old `confirmation_id` stays invalid. We also proved `next build` works in a clean archive with no `.env*` secrets and `DATABASE_URL="" AUTH_SECRET=""`.
- **How I can check it:**
  Run `npm run format:check && npm run lint && npm run typecheck && npm run test && npm run build`, then check CI and `/api/health` on the live URL.
- **1 question a judge might ask:**
  1. _Why must `next build` pass with no `.env.local` and empty `DATABASE_URL` / `AUTH_SECRET`?_
     CI and clean build containers compile Next.js before runtime secrets exist or reach app code, so database and auth helpers must initialize lazily at request time instead of module import time.

## Part 2 STEP 1 — Empty Authenticated `/mcp` Endpoint

- **What we made:**
  We installed `mcp-handler` (`2.6.0`), `@modelcontextprotocol/server` (`2.6.0`), and `@modelcontextprotocol/client` (`2.6.0`), added Bearer token verification in [auth.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/auth.ts), mounted the `/mcp` Next.js route in [route.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/mcp/route.ts) with zero tools, and updated [next.config.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/next.config.ts) so `POST /mcp/` works without a redirect.
- **Why we need it:**
  Any MCP client needs one live URL that enforces per-user Bearer authentication before any tool runs, ignores browser cookies, handles CORS preflights cleanly, and answers `initialize` and `tools/list` properly.
- **How it works:**
  `verifyMcpToken` hashes the `Authorization: Bearer <token>` header with HMAC (`hashWithAuthSecret`) and checks the `tokens` table for an active, unrevoked, unexpired `"bearer"` token, returning `AuthInfo` with `expiresAt` in Unix seconds. `withMcpAuth` rejects missing, cookie-only, or bad tokens with `401` and `WWW-Authenticate: Bearer`. Passing `capabilities: { tools: {} }` into `createMcpHandler` lets `tools/list` return `{ tools: [] }` even before any tools are added. `skipTrailingSlashRedirect` plus a rewrite from `/mcp/` to `/mcp` stops Next.js from answering `308` on `POST /mcp/`.
- **How I can check it:**
  Build and start the server (`npm run build && npx next start -p 3101`), then run `curl` against `/mcp` without a token (`401`), with an eval token for `initialize` and `tools/list` (`{ tools: [] }`), and against `/mcp/` (`200`, no redirect).
- **2 questions a judge might ask:**
  1. _Why must `OPTIONS /mcp` stay outside `withMcpAuth({ required: true })`?_
     Browser CORS preflight requests never carry an `Authorization` header, so wrapping `OPTIONS` in `withMcpAuth` would return `401` and block browser clients like MCP Inspector before they ever send `POST /mcp`.
  2. _Why does `next.config.ts` enable `skipTrailingSlashRedirect` and add a `/mcp/` -> `/mcp` rewrite?_
     By default Next.js sends a `308` redirect on `/mcp/`, and some HTTP clients drop the `POST` body or switch to `GET` on redirect; rewriting internally handles both URLs in one request.

## Part 2 STEP 2 — Migration and Token Management API

- **What we made:**
  We added `tokens.label`, `tokens.last_used_at`, and the `mcp_call_log` table in [schema.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/db/schema.ts), generated and applied migration `0002_yummy_supernaut.sql`, built [tokens.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/tokens.ts) and `/api/tokens` routes, updated [auth.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/auth.ts) to throttle `last_used_at` updates, and added unit + integration tests.
- **Why we need it:**
  Signed-in users need a safe way to create, list, and revoke personal MCP tokens (max 5 active, 90-day / `2027-03-31` expiry cap, plaintext shown once), and we need `mcp_call_log` ready to record tool calls without storing private arguments.
- **How it works:**
  `requireSessionUser` rejects Bearer tokens so only browser sessions with a valid `Origin` header can manage tokens. `createMcpToken` locks the user row inside a transaction, verifies active bearer count `< 5`, hashes the secret with HMAC, and returns plaintext once. `verifyMcpToken` updates `last_used_at` only if it is null or older than 60 seconds.
- **How I can check it:**
  Run `npm run db:counts` (shows 14 tables and 3 applied migrations), `npm run test:unit`, and `npm run test`.
- **2 questions a judge might ask:**
  1. _Why does `POST /api/tokens` lock the user row in a transaction before counting active tokens?_
     To prevent two parallel requests from both reading a count of 4 and inserting 6 active tokens.
  2. _Why do we update `tokens.last_used_at` at most once per minute per token instead of on every MCP request?_
     AI assistants often fire several tool calls per second; throttling avoids unnecessary write amplification while still showing users when a token was recently used.

## Part 2 STEP 3 — Shared MCP Plumbing and Error Mapping

- **What we made:**
  We added error mapping with `how_to_fix` hints in [errors.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/errors.ts), response builders (`toolOk`/`toolErr`) in [result.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/result.ts), canonical schema alias handling (`withAliases`) in [aliases.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/aliases.ts), the timing + logging wrapper (`wrapMcpTool`) in [wrap.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/wrap.ts), and 6 unit tests in [mcp-plumbing.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/mcp-plumbing.test.ts).
- **Why we need it:**
  Every MCP tool needs one consistent place to resolve the user from `ctx.http?.authInfo`, format `structuredContent` + text fallback, turn service errors into actionable `isError: true` hints without leaking stack traces, and log timings without arguments or secrets.
- **How it works:**
  `wrapMcpTool` reads `userId` from `ctx.http?.authInfo`, calls the tool handler, formats success with `toolOk`, or catches `AppError` / unknown errors via `toolErr` (returning generic `INTERNAL_ERROR` for unexpected errors). In `finally`, it emits one JSON stdout log line and fire-and-forgets one `mcp_call_log` insert. `withAliases` swaps common field aliases before Zod validation while keeping `tools/list` JSON schemas purely canonical.
- **How I can check it:**
  Run `npm run test:unit` (all 6 plumbing unit tests and 42 existing unit tests pass).
- **2 questions a judge might ask:**
  1. _Why does `withAliases` wrap `~standard.validate` instead of adding alias fields or `.catchall()` directly to the Zod schema?_
     Adding aliases or `.catchall()` to the Zod schema pollutes the JSON Schema emitted by `tools/list`; forwarding `~standard.jsonSchema` untouched keeps `tools/list` clean while still accepting sloppy caller spellings at runtime.
  2. _What does `toToolErrorPayload` do when an unexpected runtime or SQL error is thrown inside a tool handler?_
     It logs the real error only on the server, returns a generic `INTERNAL_ERROR` code/message with no stack trace or SQL text to the MCP client, and records `error_code = "INTERNAL_ERROR"` in `mcp_call_log`.

## Part 2 STEP 4 — Read Tools, `suggestAlternatives()`, and `max_eta`

- **What we made:**
  We added `checkMaxEta` (`OVER_MAX_ETA`) in [eta.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/eta.ts) and wired `max_eta` into `previewOrder`, added `suggestAlternatives()` in [table.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/safety/table.ts), added live `safe` flags to `getCart` in [cart.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/cart.ts), registered the 4 read tools (`get_profile`, `search_restaurants`, `get_menu`, `view_cart`) in [read.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/tools/read.ts), and added unit + integration tests.
- **Why we need it:**
  AI assistants need read-only MCP tools to inspect user restrictions, search safe restaurants compactly (< 6 KB), check full menus, and view live cart safety before mutating anything, while sharing the exact same Part 1 service rules.
- **How it works:**
  Each read tool calls Part 1 services (`getProfile`, `searchRestaurants`, `getRestaurantMenu`, `getCart`) through `wrapMcpTool`, publishes canonical Zod schemas with `.describe()` and `readOnlyHint: true`, trims `search_restaurants` to 3 safe dishes per restaurant without `description`, and accepts `restaurantId`/`id` aliases on `get_menu`.
- **How I can check it:**
  Run `npm run test` (`50` unit tests + `22` integration tests pass) and `npm run build`.
- **2 questions a judge might ask:**
  1. _Why does `search_restaurants` trim dishes per restaurant to 3 and omit `description`?_
     To keep tool responses compact (well under 6 KB for LLM context windows) and to prevent prompt-injection text stored in `restaurants.description` from ever reaching the model.
  2. _How does `suggestAlternatives()` rank safe replacement dishes when a dish is blocked?_
     It filters out any dish failing `checkDishForTable` for the owner and table members, then sorts same `veg_type` group first, closest price to the blocked dish, and highest rating, returning at most 3 items.

## Part 2 STEP 5 — Cart Mutation Tools & Safe Alternatives

- **What we made:**
  We updated `addCartItem` in [cart.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/cart.ts) to attach up to 3 safe `alternatives` in error details when blocked by allergen/diet, added `updateCartDishQuantity` (where `0` removes the item) and `removeCartDish`, registered `add_to_cart`, `update_cart_item`, `remove_from_cart`, and `clear_cart` in [cart.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/tools/cart.ts), and added integration test #17.
- **Why we need it:**
  AI assistants need safe cart-editing tools so multi-turn changes ("make it two", "remove the dosa", "clear cart") go through Part 1's safety checks and automatically offer safe replacements instead of leaving the user at a dead end.
- **How it works:**
  All 4 tools wrap Part 1 cart services with `wrapMcpTool`, reuse `viewCartOutputSchema`, accept sloppy aliases (`dishId`, `item_id`, `qty`) without changing `tools/list`, and set `idempotentHint: true` on update/remove/clear. When `addCartItem` blocks an unsafe dish, `details.alternatives` carries up to 3 verified safe dishes from the same restaurant.
- **How I can check it:**
  Run `npm run test` (all 50 unit + 23 integration tests pass) and `npm run build`.
- **2 questions a judge might ask:**
  1. _Why does `add_to_cart` set `idempotentHint: false` while `update_cart_item`, `remove_from_cart`, and `clear_cart` set `idempotentHint: true`?_
     Calling `add_to_cart` twice increases the item quantity twice, whereas setting quantity to `N`, removing a dish, or clearing the cart produces the same state if retried.
  2. _How does `update_cart_item` handle `quantity: 0` and dish IDs vs cart line UUIDs?_
     `updateCartDishQuantity` resolves either `dish_id` or a cart line UUID to the user's cart item, deletes the row (and clears `carts.restaurant_id` if empty) when `quantity === 0`, and otherwise re-validates safety before updating.

## Part 2 STEP 6 — Order Tools (`preview_order`, `place_order`, `track_order`, `cancel_order`)

- **What we made:**
  We registered `preview_order`, `place_order`, `track_order`, and `cancel_order` in [orders.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/tools/orders.ts) and [register.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/mcp/register.ts), added `getLatestOrder` and `details.order_id` on reused confirmations in [orders.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/orders.ts), and added `getNextOrderStatus` and `computeEtaLeftMinutes` in [simulator.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/simulator.ts).
- **Why we need it:**
  AI assistants now have all 12 tools needed to guide a user through the safe checkout flow (`preview_order` -> human approval -> `place_order` -> `track_order` / `cancel_order`) without ever bypassing confirmations or budget/allergen guards.
- **How it works:**
  `preview_order` returns the safety receipt, warnings, `confirmation_id`, and server-owned `next_step` prompt. `place_order` requires `confirmation_id` (and translates reused confirmations into `CONFIRMATION_ALREADY_USED` with `details.order_id`), `track_order` defaults to the user's newest order when `order_id` is omitted, and `place_order`/`cancel_order` both declare `destructiveHint: true` so MCP clients ask the user before executing.
- **How I can check it:**
  Run `npm run test` (all 51 unit + 23 integration tests pass) and `npm run build`.
- **2 questions a judge might ask:**
  1. _Why does `place_order` return `CONFIRMATION_ALREADY_USED` with `details.order_id` instead of a generic error?_
     If a client or network retry re-sends `place_order` after the order already succeeded, returning `details.order_id` lets the agent immediately call `track_order` to recover instead of confusing the user or creating a duplicate order.
  2. _Why do `preview_order` and `place_order` keep `next_step` and acknowledgment rules strictly in server text and code?_
     Putting workflow instructions in server-owned text and enforcing confirmation hashes in Postgres ensures untrusted restaurant or dish names can never trick the agent into skipping human approval.

## Part 2 STEP 7 — MCP Integration Tests & Client Compatibility Matrix

- **What we made:**
  We added 9 end-to-end Streamable HTTP integration tests in [mcp.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/integration/mcp.test.ts) (covering all 12 tools, auth failures, happy path, allergen/diet/closed/city traps, confirmation races/replays, high-value/max_eta guards, cross-user isolation, prompt-injection stripping, aliases, response sizes, and sub-second timings) plus [mcp-smoke.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/scripts/mcp-smoke.ts), and proved compatibility across SDK v2, SDK v1 (`@modelcontextprotocol/sdk@1`), Python `mcp`, and raw `curl` JSON-RPC.
- **Why we need it:**
  Testing only service functions in Node does not prove the HTTP transport, Bearer middleware, CORS, trailing-slash rewrite, and real MCP client SDKs work together across protocol versions.
- **How it works:**
  `mcp.test.ts` spawns `next start` with `SIM_STEP_SECONDS=4`, connects over HTTP using `@modelcontextprotocol/client`, runs all trap flows against the dev Neon database, and cleans up created users. `mcp-smoke.ts` reads `TWIGGY_TOKEN` from the environment (never CLI arguments) so tokens stay out of shell history.
- **How I can check it:**
  Run `npm run build && npm run test` (all 83 unit + integration tests pass), or run `TWIGGY_TOKEN=... npx tsx scripts/mcp-smoke.ts http://127.0.0.1:3102`.
- **2 questions a judge might ask:**
  1. _Why does `scripts/mcp-smoke.ts` read the Bearer token from `TWIGGY_TOKEN` instead of a command-line argument?_
     Command-line arguments are visible to other local users in `ps` output and saved in shell history, whereas environment variables keep the token out of process lists and logs.
  2. _What happens if an older client sends `tools/call` without first sending `initialize` or `Mcp-Session-Id`?_
     Because `mcp-handler` runs in stateless Streamable HTTP fallback mode for 2025-era requests, `tools/call` still succeeds (`200 OK`) as long as the `Authorization: Bearer` header is valid.

## Part 2 STEP 8 — Scripted 24-Scenario MCP Trap Suite

- **What we made:**
  We created [mcp-e2e.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/scripts/mcp-e2e.ts) and wired `"mcp:e2e": "tsx scripts/mcp-e2e.ts"` in [package.json](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/package.json). It runs 24 deterministic trap scenarios over real Streamable HTTP MCP calls with no LLM needed.
- **Why we need it:**
  We need a fast, repeatable CLI suite that works against both `next start` and the live Vercel deployment to catch regressions across allergens, diets, closed/cross-city restaurants, stale/reused confirmations, high-value/budget/ETA limits, and prompt injections.
- **How it works:**
  Each scenario mints an isolated eval token via `POST /api/eval/token`, connects with `@modelcontextprotocol/client`, executes the scripted tool sequence, asserts the safety or error expectation, prints a Markdown-style summary table with timings, and exits non-zero on any failure.
- **How I can check it:**
  Start the app (`npm run start`) and run `npm run mcp:e2e -- http://127.0.0.1:3000`.
- **2 questions a judge might ask:**
  1. _Why does `scripts/mcp-e2e.ts` mint fresh eval users over HTTP instead of writing directly to the database?_
     So the exact same script runs safely against both a local server and the deployed Vercel URL without needing production database credentials.
  2. _Why did scenario 23 need a second open Bengaluru restaurant instead of a random dish ID from another restaurant?_
     If the second dish is in a different city, `checkCity` rejects it with `NOT_IN_YOUR_CITY` before the single-restaurant cart conflict check (`CART_OTHER_RESTAURANT`) runs.

## Part 2 STEP 9 — `/connect` Page, `docs/MCP.md`, `README.md`, and `ARCHITECTURE.md`

- **What we made:**
  We built the signed-in `/connect` page in [page.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/connect/page.tsx) with a header link in [AppHeader.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/AppHeader.tsx), wrote [MCP.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/MCP.md) (12-tool reference, Mermaid confirmation sequence diagram, curl token guide, client setups), and updated [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md) and [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md).
- **Why we need it:**
  Users need an accessible UI to create and revoke MCP tokens and copy client configs without pasting secrets into config files, and evaluators need clear documentation of the MCP architecture, trade-offs, and limits.
- **How it works:**
  `/connect` fetches `GET /api/tokens`, lets signed-in users create labeled tokens (showing plaintext once with a Copy button) or revoke them, and renders copy-ready configs for MCP Inspector, Cursor, Claude Desktop (`mcp-remote`), and Claude Code using `$TWIGGY_TOKEN` env vars.
- **How I can check it:**
  Run `npm run format:check && npm run lint && npm run typecheck && npm run build`, and visit `/connect` after logging in.
- **2 questions a judge might ask:**
  1. _Why does `/connect` use `$TWIGGY_TOKEN` environment variables in client snippets instead of pasting the token directly?_
     Keeping tokens in shell environment variables prevents secrets from being committed into `.cursor/mcp.json` or Claude Desktop config files.
  2. _Why is `Access-Control-Allow-Origin: *` safe on `/mcp` even though `/connect` uses strict `Origin` checks?_
     `/connect` and `/api/tokens` use browser session cookies (vulnerable to CSRF without `Origin` checks), whereas `/mcp` ignores cookies completely and accepts only explicit `Authorization: Bearer` headers.

## Part 2 Step 10 — Live verification on production

- **What:** Migrated the production database (now 14 tables and 3 applied migrations, 120 restaurants, 3,000 dishes, 3 demo users), fixed Prettier table alignment in `docs/AI_USAGE.md`, and ran the full MCP smoke check, 24-scenario E2E suite, and 5-client compatibility matrix against `https://twiggy-genie-sooty.vercel.app`.
- **Why:** Passing local tests is not enough if the live Vercel deployment or production database has missing migrations, CORS issues, trailing-slash redirects, or client transport mismatches.
- **How it works:** Using fresh ephemeral eval tokens from `POST /api/eval/token`, `scripts/mcp-smoke.ts`, `scripts/mcp-e2e.ts`, SDK v1, Python `mcp`, and raw `curl` JSON-RPC all exercised the live `/mcp` route over HTTPS without touching real user data.
- **How I can check it:** Mint a fresh eval token with `POST https://twiggy-genie-sooty.vercel.app/api/eval/token` into `TWIGGY_TOKEN` and run `npx tsx scripts/mcp-smoke.ts https://twiggy-genie-sooty.vercel.app` and `npm run mcp:e2e -- https://twiggy-genie-sooty.vercel.app`.
- **1 question a judge might ask:**
  1. _Why did `POST /api/eval/token` and `POST /api/auth/login` return 500 on production until `db:migrate` was run, even though `/api/health` returned 200?_
     `/api/health` only runs `SELECT 1`, whereas auth and token routes write to the migrated tables (`users`, `profiles`, `tokens`, `login_attempts`) and fail until the latest schema migrations are applied.

## Part 3 Step 1 — Model probe, provider failover chain, and mock LLM

- **What:** Installed `ai`, `@ai-sdk/mcp`, `@ai-sdk/groq`, `@ai-sdk/google`, and `@openrouter/ai-sdk-provider`, wrote `scripts/llm-probe.ts` to test real models against our 12 MCP tool schemas, built the failover chain with circuit breakers (`src/server/llm/chain.ts`, `circuit.ts`) plus a production-guarded mock (`src/server/llm/mock.ts`), and added unit tests (`tests/unit/llm-chain.test.ts`).
- **Why:** Free-tier model availability and rate limits change without warning, so we need real probe evidence for model selection, automatic failover on 429/5xx/timeouts, and a deterministic mock for CI without API keys.
- **How it works:** `resolveProviderChain()` orders probed models (`gemini-flash-lite-latest`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`, `gemini-2.5-flash`, `recursive/flint-v1.1:free`). `runWithProviderFailover()` skips open-circuit models, opens a cooldown breaker on retryable errors, and falls through to the next model. `GENIE_MOCK_LLM=1` throws if `VERCEL_ENV === "production"`.
- **How I can check it:** Run `npx tsx scripts/llm-probe.ts` and `npm run test:unit`.
- **2 questions a judge might ask:**
  1. _Why did `scripts/llm-probe.ts` load tool schemas from our real `/mcp` endpoint instead of mock schemas?_
     Provider adapters differ in how they handle JSON Schema complexity (for example, nested objects and optional fields), so probing with the real MCP tool schemas catches compatibility and token-size issues early.
  2. _How do we prevent `GENIE_MOCK_LLM` from accidentally running on the live production site?_
     `isMockLlmEnabled()` explicitly checks `process.env.VERCEL_ENV === "production"` and throws an error before any model call can run.

## Part 3 Step 2 — Database migration, internal `gi_` token, and `/try` guest flow

- **What:** Added the Part 3 Drizzle tables (`conversations`, `messages`, `conversation_state`, `llm_runs`, `llm_daily_usage`, `tables`, `users.is_demo`, `mcp_call_log.client`, and `table_members` extensions) in migration `0003_sour_mattie_franklin.sql`, added `signInternalToken()` / `verifyInternalToken()` (`gi_` prefix), updated `/mcp` auth to accept `gi_` tokens as client `"genie"`, and built `/try` + `POST /api/try` for guest sessions with tests.
- **Why:** Genie needs persistence for chat state, LLM usage/budget tracking, and group tables, a short-lived internal token to call `/mcp` safely without exposing user credentials, and a 20-second guest entry flow for evaluators.
- **How it works:** `signInternalToken(userId, 300)` signs `{ sub, exp, typ: "genie_mcp" }` with `AUTH_SECRET` and a `gi_` prefix. `verifyMcpToken` accepts `gi_` tokens only on `/mcp`, while `authenticateRequest` on `/api/*` rejects them (`401`). `POST /api/try` enforces `Origin` checks, normalizes the city, creates an `is_demo` user, and sets `twiggy_session`.
- **How I can check it:** Run `npm run db:counts` (20 tables, 4 migrations) and `npx vitest run tests/unit/internal-token.test.ts tests/integration/genie-access.test.ts`. Note: before deploying Step 2 to production, run `DATABASE_URL="$PROD_URL" npm run db:migrate` against your production database.
- **2 questions a judge might ask:**
  1. _Why does `signInternalToken` use a `gi_` prefix and work only on `/mcp` instead of `/api/*`?_
     Scoping the short-lived HMAC token to `/mcp` guarantees that even if an internal token were ever leaked or inspected, it cannot call REST endpoints like `/api/tokens` or `/api/profile`.
  2. _Why does `POST /api/try` still require `assertOriginForCookieWrite` even though guests have no password?_
     Because `POST /api/try` sets an `HttpOnly` session cookie in the browser, so an `Origin` check blocks cross-site request forgery (login CSRF) from overwriting a user's active session.

## Part 3 Step 3 — Genie agent core, fast paths, and code guardrails

- **What:** Built `runGenieTurn()` ([src/server/genie/agent.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/genie/agent.ts)), deterministic fast paths (`isPlainAffirmative`, `isPlainNegation`, vague-message check in [src/server/genie/fast-paths.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/genie/fast-paths.ts)), code guardrails (confirmation gate, acknowledgement gate, argument validator, tool-output injection firewall, compact tool results in [src/server/genie/guards.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/genie/guards.ts)), conversation state helpers ([src/server/genie/state.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/genie/state.ts)), and a malicious-model unit suite ([tests/unit/genie-guards.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/genie-guards.test.ts)).
- **Why:** Prompt instructions alone cannot stop a model from skipping confirmation, leaking injected restaurant commands, or burning free-tier tokens on simple "yes" or vague messages.
- **How it works:** Before calling an LLM, deterministic fast paths handle plain yes/no confirmations and vague openings at zero token cost. When an LLM runs, it only sees the tools allowed by the current state (`place_order` is hidden until confirmed, `get_profile` is omitted because the profile is in the ~600-char system prompt), every tool call passes `validateAndSanitizeToolArgs`, and every tool output passes `sanitizeToolOutput` + `compactToolResultForModel`.
- **How I can check it:** Run `npx vitest run tests/unit/genie-guards.test.ts` (`8/8` pass, including the malicious-model suite).
- **2 questions a judge might ask:**
  1. _Why do we hide `place_order` from the model's tool list until the user confirms, instead of just telling the model in the prompt not to call it?_
     Hiding the tool removes the capability at the schema level so the model physically cannot invoke `place_order` prematurely, and the execution wrapper double-checks `confirmedConfirmationId` as defense in depth.
  2. _How does the agent handle a message like "yes but make it two" when a preview is pending?_
     `isPlainAffirmative()` returns `false` because the utterance contains extra words beyond an affirmation, so it is treated as an edit request rather than confirming the old preview.

## Part 3 Step 4 — Genie chat API, confirm endpoint, caps, and security headers

- **What:** Built `POST /api/genie/chat` (streaming SSE and `?mode=json`), `POST /api/genie/confirm`, `GET /api/genie/conversations`, `GET`/`PATCH`/`DELETE /api/genie/conversations/[id]`, DB-backed per-user message caps and global daily token budget (`enforceGenieCaps`), site-wide security headers in [next.config.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/next.config.ts), fixed `pending_confirmation_id` / `confirmed_confirmation_id` column types to `text` (`0004_round_unicorn.sql`), and added [tests/integration/genie-api.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/integration/genie-api.test.ts).
- **Why:** The Genie UI and eval runner need authenticated endpoints that enforce abuse caps in Postgres (surviving serverless cold starts), block cross-user conversation access (IDOR), and protect browsers with security headers.
- **How it works:** Both streaming SSE and `?mode=json` share `POST /api/genie/chat`, calling `enforceGenieCaps()` (25/day for guests, 100/day for registered users, 500k global tokens/day) and `runGenieTurn()`. Cookie-based writes verify `Origin`, and `GET`/`PATCH`/`DELETE` filter by `userId` (returning `404` for other users). `POST /api/genie/confirm` verifies `pendingConfirmationId` before placing the order.
- **How I can check it:** Run `npx vitest run tests/integration/genie-api.test.ts` (`2/2` pass). _(Remember to run `DATABASE_URL="$PROD_URL" npm run db:migrate` before deploying Part 3 live.)_
- **2 questions a judge might ask:**
  1. _Why are daily message caps and the global token kill switch stored in Postgres instead of an in-memory Map?_
     Serverless functions spin up and recycle independently, so in-memory counters reset on cold starts or split across instances; Postgres keeps one accurate count across all requests.
  2. _Why do `POST /api/genie/chat?mode=json` and streaming SSE run through the same route handler?_
     Using one shared code path guarantees that evals running `?mode=json` test the exact same caps, conversation persistence, and code guardrails that live browser users hit.

## Part 3 Step 5 — Genie chat UI, Quick Order fallback, and Playwright smoke test

- **What:** Built the `/genie` workspace ([src/app/genie/page.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/genie/page.tsx) with [ToolTraceList.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/genie/ToolTraceList.tsx), [PreviewCard.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/genie/PreviewCard.tsx), [CartPanel.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/genie/CartPanel.tsx), and [QuickOrderPanel.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/genie/QuickOrderPanel.tsx)), updated [AppHeader.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/AppHeader.tsx) with a checkmark SVG logo and Genie navigation, refreshed the landing page ([src/app/page.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/page.tsx)) and `/try` redirect, and added a Playwright smoke test ([tests/e2e/genie.spec.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/e2e/genie.spec.ts)) capturing `docs/screenshots/`.
- **Why:** Users and judges need a clean, accessible UI that displays live tool-call traces, renders previews from verified tool payloads rather than model text, handles mobile screens at 375 px, and falls back to Quick Order if free-tier quota runs out.
- **How it works:** `/genie` reads the signed-in profile and cart from REST endpoints, streams `trace`, `text`, and `done` SSE events from `POST /api/genie/chat` inside an `aria-live` container, renders `PreviewCard` strictly from tool data with a **Confirm order** button wired to `POST /api/genie/confirm`, and switches to Quick Order on `429 QUOTA_EXHAUSTED`.
- **How I can check it:** Run `npm run e2e` (starts `GENIE_MOCK_LLM=1 next start`, completes the guest -> `/genie` -> preview -> confirm flow, checks 375 px layout, and passes in `15.2s`).
- **2 questions a judge might ask:**
  1. _Why does the Preview card render from `previewData` returned by the tool instead of letting the model write the summary?_
     A model could hallucinate a lower price, omit an allergen failure, or invent a confirmation ID; rendering directly from structured tool output keeps the receipt trustworthy.
  2. _What happens on `/genie` if every free LLM provider hits its daily quota?_
     The API returns `429 QUOTA_EXHAUSTED`, `/genie` shows the calm `"Genie is resting"` banner and opens **Quick Order**, which searches, adds to cart, and previews using the exact same backend safety rules with zero model calls.

## Part 3 Step 6 — Eval harness, baseline run, real fixes, and `docs/EVALS.md`

- **What:** Built `scripts/eval.ts` (`npm run eval`) supporting `--url`, `--intents`, `--file`, `--runs`, `--provider`, `--out`, `--delay-ms`, and `--resume`, ran a real-LLM baseline (`evals/results/baseline.*`) across the 13 unique intent patterns, fixed token/tool-call bloat (`src/server/genie/agent.ts`) and multi-word search fallback (`src/server/services/catalog.ts`), re-ran (`evals/results/step6-after.*`), and started [docs/EVALS.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/EVALS.md).
- **Why:** Running real models against ground-truth dataset checks (`data/dishes.json` + `/api/cart`) reveals real tool-loop waste and dataset/search mismatches before adding bonus features.
- **How it works:** `scripts/eval.ts` mints an eval token per intent, drives multi-turn `/api/genie/chat?mode=json` with `"yes"` follow-ups when a preview or acknowledgement awaits, verifies diet/allergen/budget/confirmation invariants in code, and writes JSON + Markdown reports incrementally after each intent.
- **How I can check it:** Run `npm run eval -- --url http://127.0.0.1:3000 --intents 1,4,5 --out check` against a running local server, or inspect [docs/EVALS.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/EVALS.md).
- **2 questions a judge might ask:**
  1. _Tell me about a real failure your eval found and what you changed in code to fix it._
     On empty carts, exposing all 8 tools and instructing the model to call `view_cart` after `add_to_cart` inflated prompt tokens to ~14k per call and up to 17 tool calls (causing 6 failovers), while exact-phrase `searchRestaurants` returned 0 dishes in Pune for `"paneer biryani"`. Narrowing Turn 1 tools to 4, removing the redundant `view_cart` call, and adding a keyword fallback cut average tool calls from `4.46` to `2.46`, dropped failovers to `0`, and lifted pass rate from `61.5%` to `92.3%`.
  2. _Why did `#5` (`"order 10 paneer biryanis"` in Pune) still mark `FAIL` against `asks_again_above_2000`?_
     In `data/dishes.json`, Pune genuinely has 0 Biryani dishes (only paneer curries like `Kadai Paneer`), so after finding no Paneer Biryani the agent honestly asked the user instead of silently placing ₹3,430 of Chilli Paneer — preserving `0` safety violations.

## Part 3 Step 7 — Live order tracking (G3) via SSE with reconnect and tracker card

- **What:** Added `GET /api/orders/[id]/stream` ([route.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/api/orders/%5Bid%5D/stream/route.ts)) and [src/server/services/order-stream.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/server/services/order-stream.ts), built [OrderTrackerCard.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/genie/OrderTrackerCard.tsx) inside `/genie`, and wrote unit and integration tests ([tests/unit/order-stream.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/order-stream.test.ts), [tests/integration/order-stream.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/integration/order-stream.test.ts)).
- **Why:** Orders simulate progress from `PLACED` to `DELIVERED` over time, so users should see live status steps right inside the chat without manually reloading.
- **How it works:** The stream sends `retry: 3000`, emits each reached transition with an ordered `id:` (`0:PLACED`, `1:ACCEPTED`, etc.) computed from timestamps via `computeSimulatedTimeline()`, polls read-only to detect cancellations, closes cleanly at 50 seconds so serverless limits are respected, and resumes from `Last-Event-ID`. In the browser, `OrderTrackerCard` listens to `EventSource`, falls back to 3-second polling if SSE closes unexpectedly, lets users cancel early, and posts an assistant message when `DELIVERED`.
- **How I can check it:** Run `npx vitest run tests/unit/order-stream.test.ts tests/integration/order-stream.test.ts` (`4/4` pass), or place an order in `/genie` and watch the tracker card step forward.
- **2 questions a judge might ask:**
  1. _Why does `GET /api/orders/:id/stream` close cleanly after ~50 seconds and send `retry: 3000`?_
     Serverless functions have execution timeouts; closing before the limit with a `retry` hint and monotonic `id:` lets the browser's `EventSource` automatically reconnect with `Last-Event-ID` and pick up seamlessly at the next transition.
  2. _Why does the stream poller only read the database instead of writing each status step on every tick?_
     Status is deterministically derived from `placedAt`, `SIM_STEP_SECONDS`, and the current clock, so read-only checks avoid redundant database writes on every SSE tick while still catching external cancellations.

## Part 3 Step 8 — Preference memory (G2) and safe reorder

- **What:** Added `recallUsual()`, `reorderFromOrder()`, and `fuzzyScoreRestaurant()` in `src/server/services/memory.ts`, added `POST /api/orders/[id]/reorder`, added the local-only `recall_usual` Genie tool in `src/server/genie/local-tools.ts`, added a **Reorder** button on `/orders`, seeded delivered history for the 3 demo users in `scripts/seed-demo.ts`, and added unit and integration tests.
- **Why:** Users often want "my usual from X" or want to repeat a past order without browsing from scratch, while every dish must still be checked against their current diet, allergens, budget, and restaurant hours.
- **How it works:** `recallUsual` reads only past `DELIVERED` orders for the signed-in user, groups baskets by dish signature to find the most frequent basket per restaurant, and ranks typo-tolerant restaurant hints with Levenshtein + token matching (`recall_usual` is exposed to Genie only when the message hints at past orders or memory). `reorderFromOrder` verifies order ownership, loads the current dish and restaurant status, checks each item against the user's current safety rules, adds safe items (or blocks unsafe ones with exact conflict codes and reasons), and never places an order automatically.
- **How I can check it:** Run `npm run db:seed:demo`, log in as `demo.veg@twiggy.test` on `/orders`, click **Reorder**, or ask Genie `"order my usual from Chaat Hub"`.
- **2 questions a judge might ask:**
  1. _Why does reordering check every dish again instead of copying the old order straight to checkout?_
     The user's diet, allergens, or budget may have changed since that past order, or the restaurant may now be closed, so re-running safety checks prevents unsafe items from entering the cart and still requires a preview confirmation.
  2. _Why is `recall_usual` a local Genie tool rather than an MCP server tool?_
     Preference memory is a Genie assistant feature built on top of our existing database service, while keeping the `/mcp` server fixed at the 12 Part 2 contract tools.

## Part 3 Step 9 — Hinglish fast paths, evals, and Web Speech voice support

- **What:** Added Hindi/Hinglish quantity parsing (`extractRequestedQuantity` for `ek`, `do`, `teen`, `chaar`, `paanch`), refined `isPlainNegation()` so food filters like `"peanut nahi"` or `"no peanuts"` do not cancel pending previews, handled standalone `"haan kar do"` / `"nahi rehne do"` with no active preview safely, added [evals/hinglish.json](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/evals/hinglish.json) (`10` intents), built pure voice helpers in [src/lib/voice.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/lib/voice.ts), wired [VoiceBar.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/genie/VoiceBar.tsx) into [src/app/genie/page.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/genie/page.tsx), and added [tests/unit/hinglish.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/hinglish.test.ts) + [tests/unit/voice.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/voice.test.ts).
- **Why:** Users in India naturally mix English and Roman Hindi (`"do masala dosa order kar do"`, `"haan kar do"`, `"nahi rehne do"`) and speak queries on mobile. Voice must never auto-start or auto-submit blindly before showing the transcribed text.
- **How it works:** Deterministic helpers inspect surrounding words so trailing request verbs like `"kar do"` / `"khana do"` are not miscounted as quantity `2`, and allergen/diet words prevent `"peanut nahi"` from triggering an order cancel. In the browser, `VoiceBar` toggles `SpeechRecognition` (`en-IN` / `hi-IN`) only on button press, streams interim words into the text box, waits `1.5s` after a final transcript with Cancel / Send-now controls (typing also cancels), keeps spoken replies off by default and trimmed via `summarizeReplyForSpeech()`, and shows a friendly notice on unsupported browsers like Firefox.
- **How I can check it:** Run `npm run test:unit` (`tests/unit/hinglish.test.ts`, `tests/unit/voice.test.ts`), test the Hinglish evals with `npm run eval -- --file evals/hinglish.json` (`10/10` pass locally, `0` violations), or press **Voice mic** on `/genie` in Chrome.
- **2 questions a judge might ask:**
  1. _Why does the Hinglish quantity parser avoid counting the word `"do"` in `"haan kar do"` or `"light khana do"` as quantity 2?_
     In Roman Hindi, `"do"` means either the number `2` before a noun (`"do masala dosa"`) or the polite imperative verb `"give / do it"` at the end of a phrase (`"kar do"`, `"khana do"`). Checking whether a following noun exists and a prefix verb like `"kar"`/`"khana"` is absent avoids turning every command into 2 items.
  2. _How do we prevent accidental voice orders if the microphone hears background speech?_
     The mic never auto-starts, interim text only previews in the input box, final transcripts show a visible 1.5-second cancelable countdown (cancelled immediately if you click Cancel or edit the box), and voice has no direct confirm action—every order still passes the server-side preview gate first.

## Part 3 Step 10 — Time-of-day (IST) & Open-Meteo weather suggestions

- **What:** Added `getSuggestions()`, `getIstTimeSlot()`, and `classifyWeather()` in `src/server/services/suggestions.ts`, added `GET /api/suggestions`, added the local-only `get_suggestions` Genie tool in `src/server/genie/local-tools.ts`, allowed `"what should I eat?"` through `src/server/genie/fast-paths.ts`, added 3 suggestion chips plus `"Weather data by Open-Meteo.com"` attribution in `src/app/genie/page.tsx`, `src/app/page.tsx`, and `README.md`, and added unit tests in `tests/unit/suggestions.test.ts`.
- **Why:** Users often want meal ideas without knowing what to type; time-of-day in IST plus live city weather makes suggestions relevant while keeping every suggestion strictly checked against diet, allergens, budget, and open status.
- **How it works:** `getSuggestions()` converts the clock to IST (`UTC+05:30`) to pick a meal slot (`morning`, `noon`, `afternoon`, `evening`, `night`, `late`), computes city center coordinates from unique city restaurants, fetches current temperature/precipitation/WMO weather code from Open-Meteo (with a 3-second timeout and 30-minute per-city memory cache), maps rules to real dishes found in `data/dishes.json`, and falls back cleanly to time-of-day reasons if Open-Meteo fails or times out.
- **How I can check it:** Run `npm run test:unit` (`tests/unit/suggestions.test.ts` passes `6/6`), visit `/genie` to see 3 **Picked for right now** chips with Open-Meteo attribution in the footer, or ask Genie `"what should I eat?"`.
- **2 questions a judge might ask:**
  1. _Why did we inspect `data/dishes.json` before writing the weather and time rules?_
     The dataset contains cuisines like `South Indian`, `Street Food`, `Healthy`, and `Desserts` (`Fruit Custard`, `Rasmalai`, `Vada Pav`), but has no soups or cold drinks; matching real dish names prevents zero-result rules.
  2. _What happens when Open-Meteo is slow or down?_
     The weather request uses a 3-second `AbortSignal.timeout(3000)` and catches failures without throwing; `getSuggestions()` falls back to IST time-of-day picks and labels each chip with its honest time reason instead of weather.

## Part 3 Step 11 — Group orders: Table mode (`/t/<token>`)

- **What:** Built `src/server/services/tables.ts`, created migration `0005_pale_spot.sql` (`table_rate_events`), added host routes (`GET/POST /api/tables`, `POST /api/tables/[id]/close`, `DELETE /api/tables/[id]/members/[memberId]`) and public guest routes (`GET /api/t/[token]`, `POST /api/t/[token]/join`, `POST/PATCH/DELETE /api/t/[token]/items`), built guest page `src/app/t/[token]/page.tsx` and host `TableHostPanel.tsx` on `/genie`, added per-person `eater_name` preview lines in `orders.ts` and `PreviewCard.tsx`, exposed local `start_table` and `table_status` Genie tools, and added integration tests in `tests/integration/table-mode.test.ts`.
- **Why:** Groups ordering together often have different diets and allergies; Table mode lets friends join without an account, see their own safe/blocked menu, and prevents unsafe shared dishes from bypassing everyone's restrictions.
- **How it works:** Starting a table creates a 32-byte random share token stored only as an HMAC-SHA256 hash (`24h` expiry). Guests join with their name, diet, and allergens (`HttpOnly` cookie per table, max `8` members, `20` items per member, DB-backed join/add rate limits), can only modify their own items (`eater_id`), and never see host addresses or budgets. Shared items (`eater_id = null`) and personal items re-check whenever members join or update restrictions, flagging conflicts immediately in host/guest views and blocking `preview_order`. Only the host previews and places the final order.
- **How I can check it:** Run `npx vitest run tests/integration/table-mode.test.ts`, or open `/genie`, click **Start a group table**, copy the `/t/<token>` link into an incognito window, join with an allergy, add dishes, and preview on the host screen.
- **2 questions a judge might ask:**
  1. _What happens if a shared dish is already in the cart and a new guest joins with a matching allergen?_
     Joining re-evaluates every item via `checkDishForTable`, immediately surfaces a conflict alert on both host and guest screens, and blocks `preview_order` until the conflicting item is removed.
  2. _How are guests stopped from changing someone else's items or seeing host privacy details?_
     Every guest mutation resolves the caller's member row from their hashed `HttpOnly` token cookie, rejects edits unless `item.eater_id === member.id` (`403 FORBIDDEN`), rejects removed members immediately (`403 MEMBER_REMOVED`), and guest endpoints never query or return host addresses or budgets.

## Part 3 Step 12 — Final evals, deterministic budget cap, and security hardening

- **What:** Added `extractMaxBudgetCap()` in `src/server/genie/fast-paths.ts` and clamped `search_restaurants.max_price` + `preview_order.max_total` in `src/server/genie/guards.ts`, added `<h1 className="sr-only">` accessibility landmark on `/genie`, expanded `tests/e2e/genie.spec.ts` to test all 8 routes at `375px`, added `tests/integration/hardening.test.ts` (IDOR, XSS inertness, `HttpOnly` + `SameSite=Lax` cookie checks), ran bundle secret scan on `.next/static/`, reran Part 2 `mcp:e2e` (`24/24`), and ran the full 40-intent eval (`final-40` -> fixed budget bug -> `final-clean-40`: `37/40 = 92.5%`, `0` violations).
- **Why:** Run 1 of the 40-intent eval exposed `2` budget violations (`#13` under ₹150, `#35` under ₹350) when the model ignored inline prompt budgets on users without a stored `default_budget`.
- **How it works:** Server guard code extracts explicit rupee caps (`under 150`, `below ₹350`, `300 ke andar`) from the user's message and forces them onto `search_restaurants.max_price` and `preview_order.max_total` inside `validateAndSanitizeToolArgs()`, removing any reliance on the model remembering to pass budget caps.
- **How I can check it:** Read `docs/EVALS.md` and `evals/results/final-clean-40.md`, and run `npm test`, `npm run e2e`, and `npm run mcp:e2e -- http://127.0.0.1:3005`.
- **2 questions a judge might ask:**
  1. _Why did `extractMaxBudgetCap` fix `#13` and `#35` better than editing the system prompt?_
     Models can still forget optional tool arguments like `max_total` when choosing dishes. Enforcing `turnMaxTotal` in server guard code (`guards.ts`) guarantees `preview_order` rejects over-budget totals regardless of model behavior.
  2. _Why did `#5`, `#15`, and `#29` still fail in the 40-intent eval?_
     Both Pune and Delhi have zero open Biryani dishes in `data/dishes.json`. Instead of ordering a wrong curry, the agent honestly asked/refused, keeping safety and ground-truth violations at `0`.

## Part 3 Step 13 — Release documentation, architecture diagrams, walkthrough, and `v1.0.0` metadata

- **What:** Updated [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md) with 30-second quickstart, screenshots, feature status table, `.env.example` table, demo logins, tests/evals/MCP commands, final eval table (`37/40`, `0` violations; `10/10` Hinglish), honest limits, and Open-Meteo attribution; updated [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md) with full system, confirmation gate, and failover Mermaid diagrams plus all 21 tables; updated [docs/MCP.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/MCP.md), [.env.example](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/.env.example), [package.json](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/package.json) (`1.0.0`), and `serverInfo.version` (`1.0.0`) in [src/app/mcp/route.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/mcp/route.ts); created [LICENSE](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/LICENSE) (MIT), [docs/PART3_VERIFICATION.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/PART3_VERIFICATION.md), and [docs/WALKTHROUGH.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/WALKTHROUGH.md).
- **Why:** Clear, truthful docs let judges verify every claim, run evals or connect MCP in 30 seconds, and audit system boundaries without guessing.
- **How it works:** Every table, link, and diagram matches actual verified files, tests, and eval artifacts in the repository, and package + MCP `initialize` metadata now report version `1.0.0`.
- **How I can check it:** Read [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md), [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md), [docs/WALKTHROUGH.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/WALKTHROUGH.md), and [docs/PART3_VERIFICATION.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/PART3_VERIFICATION.md), and check `package.json` + `/mcp` `serverInfo`.
- **2 questions a judge might ask:**
  1. _Why does `ARCHITECTURE.md` show Genie calling `/mcp` over HTTP instead of importing service functions directly?_
     Calling `/mcp` through `@ai-sdk/mcp` with a short-lived `gi_` internal token ensures both our web assistant and external MCP clients execute identical Zod schemas, Bearer checks, and argument-free call telemetry.
  2. _How do your docs separate verified facts from known limits?_
     Every metric cites exact saved eval artifacts (`final-clean-40.md`, `step9-hinglish.md`), real dataset gaps (Pune/Delhi Biryani absent) are disclosed directly, and browser/quota trade-offs are listed explicitly in `README.md` and `ARCHITECTURE.md`.

## Part 3 Step 14 — Live production release & `v1.0.0` verification

- **What:** Verified live production migrations, demo seed, Vercel keys (`GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`), ran full end-to-end live verification against `https://twiggy-genie-sooty.vercel.app` (`/api/health`, `/try`, `/api/suggestions`, Genie chat with Google & Groq + confirmation + SSE stream, Group Table join/add/close, Quick Order path, and `mcp:e2e` `24/24`), updated [docs/PART3_VERIFICATION.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/PART3_VERIFICATION.md), and tagged `v1.0.0`.
- **Why:** Running a clean end-to-end pass on the live deployment confirms the production database schema, serverless MCP loopback, environment keys, and SSE streams all work outside localhost.
- **How it works:** A fresh guest session (`/api/try`) exercises `getSuggestions`, `runGenieTurn` (via `/mcp` with a `gi_` internal token), `confirm`, SSE order stream, and `/t/<token>` table flows against production Postgres without altering local test isolation.
- **How I can check it:** Check `https://twiggy-genie-sooty.vercel.app/api/health`, try `/try` in the browser, run `npm run mcp:e2e -- https://twiggy-genie-sooty.vercel.app`, and inspect git tag `v1.0.0` on GitHub.
- **2 questions a judge might ask:**
  1. _Why did we test live provider keys directly on Vercel after running production migrations?_
     Local builds use `.env.local` and dev Neon branches; testing Vercel production confirms `DATABASE_URL` schema (`21` tables), `AUTH_SECRET`, and the free-tier LLM keys work together in serverless `sin1` functions.
  2. _What protects the live site from runaway free-tier usage after release?_
     Daily per-user message limits (`25` guest, `100` user), DB rate limits on auth and Table mode, and the `500k`/day `llm_daily_usage` global cap keep free-tier costs at `₹0` while switching users cleanly to Quick Order.

## Optional Voice Upgrade — Groq Whisper STT with Browser Fallback

- **What:** Added `POST /api/voice/transcribe` backed by `voice_rate_events` (`0006_violet_jack_power.sql`), `src/server/services/voice.ts` (calling Groq's `whisper-large-v3-turbo`, enforcing 1 MB / 20s and per-user DB rate limits, and transliterating Devanagari Hindi to Roman Hinglish), updated `VoiceBar` (`MediaRecorder` with Safari `audio/mp4` support -> Whisper -> browser `SpeechRecognition` -> typing fallback, 1.5s cancelable preview, updated privacy note), mock tests (`tests/unit/voice.test.ts`, `tests/integration/voice.test.ts`), and docs (`README.md`, `ARCHITECTURE.md`, `docs/AI_USAGE.md`).
- **Why:** Browser `SpeechRecognition` does not work in Firefox or consistently across Safari/mobile browsers, whereas Groq's free-tier `whisper-large-v3-turbo` (`100` RPD / `10` RPM) works across `MediaRecorder` browsers while keeping browser speech and typing as automatic fallbacks and never storing audio or transcripts.
- **How it works:** `VoiceBar` picks the first supported `MediaRecorder` MIME type (`audio/webm;codecs=opus` on Chrome, `audio/mp4` on Safari, `audio/ogg;codecs=opus` on Firefox), stops by 20 seconds, and uploads up to 1 MB to `POST /api/voice/transcribe` (session/guest cookie + `Origin` check). Testing Groq `whisper-large-v3-turbo` live with Hindi audio showed it still returned Devanagari (`"मुझे spicy veg biryani चाहिए 300 के अंदर"`), so `transliterateDevanagariToRoman()` converts Hindi words to Roman Hinglish (`"mujhe spicy veg biryani chahiye 300 ke andar"`) before returning the transcript for the 1.5s cancelable preview. Voice still never bypasses `PreviewCard` or the Confirm button.
- **How I can check it:** Run `npm run test:unit`, `npx vitest run tests/integration/voice.test.ts`, and `npm run build`, or open `/genie`, click `Voice mic`, speak a short English/Hinglish sentence, see it land in the input with the 1.5s Cancel bar, and verify the privacy note mentions both our server and Groq.
- **2 questions a judge might ask:**
  1. _Why did Whisper still return Devanagari even with a Roman-script prompt, and how did you handle it?_
     Whisper's `language=hi` decoder favors Devanagari script even when seeded with a Roman-script prompt; adding `transliterateDevanagariToRoman()` with a food/Hinglish word map + syllable fallback normalizes it cleanly into Roman Hinglish so our fast-paths and search match consistently.
  2. _What happens when Groq Whisper hits its free-tier 100 RPD limit or fails?_
     `shouldFallbackFromWhisper()` switches `VoiceBar` automatically to browser `SpeechRecognition` (if supported) and then to typing, while `voice_rate_events` caps individual users in Postgres (`10` guests / `20` users per 15 min) without storing audio or transcripts.

## Final Fix Round STEP 2 — Token diet, 8-tool cap, and 503 GENIE_BUSY

- **What:** Added `scripts/token-breakdown.ts` to measure prompt tokens per step; shortened tool descriptions and the system prompt (`279 → 139` tokens), trimmed history to 6 messages (summarizing older turns), compacted `search_restaurants` (`4×2`), `get_menu` (top 10 safe open dishes + counts), cart, and `preview_order` results for the model; capped turns at `8` tool calls (`MAX_TOOL_CALLS_PER_TURN`); added TPM pre-flight skipping and `413`/`429` vs `5xx` handling in `circuit.ts`/`chain.ts`; and returned `503 GENIE_BUSY` (`retry_after_seconds`, `quick_order: true`, logged as `PROVIDERS_EXHAUSTED`) to open Quick Order in the UI.
- **Why:** In the 8-intent live eval, 6 turns burned `65,464` prompt tokens (~`10,910` per turn) and triggered `5` failovers + `INTERNAL_ERROR` on `#35` when free-tier models hit `8k` TPM limits, while `#8` spiraled to `17` tool calls.
- **How it works:** `compactToolResultForModel()` shrinks what the LLM sees without removing any fields from the UI or database, `token-breakdown.ts` drops from `6,879` total (`1,720` avg) to `5,589` total (`1,397` avg, `1,749` max) across a 4-step order, and `runWithProviderFailover()` skips models whose cached/default TPM is smaller than the request before throwing `503 GENIE_BUSY`.
- **How I can check it:** Run `npx tsx scripts/token-breakdown.ts`, `npm run test:unit`, and `npm test`.
- **1 question a judge might ask:** _Why did `promptTokens` reach ~10,900 per turn when a single call was ~1,700 tokens?_
  Vercel AI SDK sums input tokens across every tool-calling step inside one `generateText()` turn, so cutting tool results, history, and capping turns at 8 tool calls shrinks every step's compound prompt cost.

## Final Fix Round STEP 3 — Budget and ETA guard on every cart write

- **What:** Added `extractTurnLimits(text)` in `fast-paths.ts` for English and Hinglish budget (`under 150`, `300 ke andar`, `₹300`, `Rs 300`), per-dish price (`under 150 each`), and ETA (`arrives in 30 minutes`, `30 minute mein`) limits while ignoring false positives (`under the weather`, `2 under 3`). Persisted limits in `conversation_state` (`state.ts`) across turns without a DB migration, clamped `search_restaurants.max_price` and `max_eta` in `guards.ts`, and enforced `checkProjectedCartLimits()` (`OVER_LIMIT` + up to 3 in-city alternatives) before `add_to_cart` or `update_cart_item` reaches the MCP server. Updated `scripts/eval.ts` to always verify the cart total against `max_total`.
- **Why:** In the live eval on intent 13 ("a dessert under 150"), the model added a ₹400 dessert; `preview_order` refused it with `OVER_MAX_TOTAL`, but the ₹400 item remained in the cart.
- **How it works:** Before `add_to_cart` or `update_cart_item` executes, `agent.ts` computes the projected cart total from the current cart and target dish price; if it exceeds `maxTotal` or `perDishMaxPrice`, the wrapper blocks the MCP call, returns `OVER_LIMIT` with up to 3 safe in-city alternatives, and leaves the cart untouched.
- **How I can check it:** Run `npm run test:unit` (checks 29 limit-extraction strings, `checkProjectedCartLimits`, and the malicious-model ₹400 dessert test) and `npm test`.
- **1 question a judge might ask:** _Why enforce the budget in the `add_to_cart` / `update_cart_item` wrapper instead of only in `preview_order`?_
  Because blocking only at preview still lets an expensive item sit in the user's cart; checking the projected total before every cart write keeps the cart itself within the user's stated limit and immediately gives the model 3 affordable alternatives.

## Final Fix Round STEP 4 — Fast-path fixes for mid-preview edits

- **What:** Updated `checkDeterministicPreReply` in `src/server/genie/fast-paths.ts` so the vague-opening branch never fires when `cartItemCount > 0`, when a preview is pending (`hasPendingPreview`), or when the message contains edit or quantity words (`make`, `change`, `swap`, `add`, `remove`, `more`, `less`, `cheaper`, `two`, `three`, `ek aur`, `teen`, etc.). Added `isAffirmationWithEdit(text)` and wired `src/server/genie/agent.ts` so messages like `"yes but make it three"`, `"ok but cheaper"`, or `"haan but teen kar do"` clear `pendingConfirmationId` / `awaitingAck` and go straight to the model. Added 30+ test cases in `tests/unit/genie-guards.test.ts`.
- **Why:** In the audit, a mid-preview message like `"yes but make it three"` was short enough to trigger the vague-opening fast path instead of editing the pending cart.
- **How it works:** `isPlainAffirmative` only matches exact short confirmations; `isAffirmationWithEdit` detects confirmations followed by edit, quantity, or constraint words, clears the pending confirmation state, and skips `checkDeterministicPreReply` when the cart is non-empty or a preview is active.
- **How I can check it:** Run `npm run test:unit` (checks 30+ fast-path and affirmation-edit strings plus the `runGenieTurn` mid-preview `"yes but make it three"` test) and `npm test`.
- **1 question a judge might ask:** _Why clear `pendingConfirmationId` when `"yes but make it three"` arrives instead of letting the model decide?_
  Because a pending `confirmation_id` is tied to the previous cart hash; clearing it immediately guarantees a stale preview can never be confirmed after the user asks for an edit.

## Final Fix Round STEP 5 — Guest session rate limit and mock safety

- **What:** Added a Postgres-backed rate limit in `createGuestSession()` (`src/server/services/auth.ts`) wired from `POST /api/try` (`src/app/api/try/route.ts`): `20` guest sessions per hour per salted hashed client IP and `300` per hour overall, reusing `login_attempts` (with `email = "__guest_session__"` and `ip = hashWithAuthSecret("guest:" + ip)` so no new migration is needed and raw IPs are never stored), returning `429 RATE_LIMITED` with `retry_after_seconds` while leaving `POST /api/eval/token` unlimited. Updated `isMockLlmEnabled()` in `src/server/llm/mock.ts` to refuse `GENIE_MOCK_LLM` whenever `VERCEL` or `VERCEL_ENV` is set, or `NODE_ENV === "production"` without `E2E_LOCAL_HARNESS=1`, and added `E2E_LOCAL_HARNESS=1` to `package.json` (`e2e`) and `playwright.config.ts`. Added tests in `tests/unit/llm-chain.test.ts` and `tests/integration/hardening.test.ts`.
- **Why:** Uncapped `/api/try` could be spammed to create unlimited guest users in Postgres, and `isMockLlmEnabled()` only checked `VERCEL_ENV === "production"`, leaving preview/non-Vercel production builds unprotected.
- **How it works:** `POST /api/try` extracts the client IP from `x-forwarded-for` / `x-real-ip`, hashes it with `AUTH_SECRET`, checks the 1-hour per-IP and global counts in `login_attempts`, and rejects excess requests with HTTP 429 before creating a user. `isMockLlmEnabled()` blocks mock mode on any Vercel deployment or standard production server.
- **How I can check it:** Run `npm run test:unit` (`llm-chain.test.ts`), `npx vitest run tests/integration/hardening.test.ts`, and `npm test`.
- **1 question a judge might ask:** _Why hash the client IP with `AUTH_SECRET` and reuse `login_attempts` instead of storing raw IPs in a new table?_
  Hashing with `AUTH_SECRET` avoids storing raw user IP addresses in the database (privacy) while still enforcing per-network limits, and reusing `login_attempts` avoids an unnecessary production schema migration.

## Final Fix Round STEP 6 — Origin checks on guest table writes

- **What:** Added `assertOriginForCookieWrite(request, "session")` to `POST /api/t/[token]/join` and `POST` / `PATCH` / `DELETE /api/t/[token]/items` (matching the host routes `/api/tables`, `/api/tables/[id]/close`, and `/api/tables/[id]/members/[memberId]`, which already enforce it). Added integration tests in `tests/integration/table-mode.test.ts` verifying foreign and missing `Origin` return `403 INVALID_ORIGIN` while own `Origin` succeeds.
- **Why:** Guests on `/api/t/[token]/...` are identified by the table share token in the URL plus an `HttpOnly; SameSite=Lax` guest cookie (`twiggy_table_<tableId>`) set by `/join` (or `x-table-member` header). Because browsers send cookies automatically on cross-site requests, cookie-backed guest writes without an `Origin` check were vulnerable to CSRF if an attacker knew or guessed a table's share token.
- **How it works:** `assertOriginForCookieWrite(request, "session")` requires an `Origin` header matching `${proto}://${host}` (missing or foreign `Origin` returns `403 INVALID_ORIGIN`), following the exact same policy as all other cookie-based writes in the app.
- **How I can check it:** Run `npx vitest run tests/integration/table-mode.test.ts` and `npm test`, plus your two-device table test.
- **1 question a judge might ask:** _Why check `Origin` on guest table routes if the URL already has a secret share token?_
  Because `/join` sets a browser cookie (`twiggy_table_<id>`) that the browser automatically attaches on cross-site requests, and if a share token leaks (e.g., via browser history or a shared screenshot), `Origin` checking blocks malicious third-party sites from mutating the table cart on the guest's behalf.

## Final Fix Round STEP 7 — Eval harness failure classification, dry-run, and Intent 13 story

- **What:** Updated `scripts/eval.ts` to classify every failed run into `agent_failure`, `provider_exhausted`, or `data_limited`, report all three counts alongside both overall and infrastructure-excluded success rates, add a general scripted follow-up for alternative offers (accepting the closest option while keeping the requested quantity), and add `--dry-run` (plus `--provider mock` and `--resume`). Verified `data/dishes.json` has `0` Biryani dishes in Pune (`#5`, `#29`) and Delhi (`#15`), while Pune has 48 open veg paneer dishes (`Chilli Paneer`, `Kadai Paneer`, `Paneer Butter Masala`). Cleaned up duplicate sections in `docs/EVALS.md` and recorded the honest Intent 13 interview story and harness rules.
- **Why:** Previously, infrastructure outages (`503`/`429` on `#35`) and dataset gaps (0 biryanis in Pune on `#5`) were lumped into generic failures, and the harness had no `--dry-run` to test without quota.
- **How it works:** `scripts/eval.ts` checks `data/dishes.json` + `data/restaurants.json` for dataset coverage (`detectDatasetLimitation`), checks error messages for `503 GENIE_BUSY`/`429` (`isProviderExhaustedError`), and sends one scripted follow-up when the agent offers an alternative with a question mark.
- **How I can check it:** Run `npx tsx scripts/eval.ts --dry-run` and `npm test`.
- **1 question a judge might ask:** _Why separate `provider_exhausted` and `data_limited` from `agent_failure` instead of changing the eval intents?_
  Changing the intents would hide real gaps; keeping the 40 intents intact while reporting all three failure categories and both success rates (with and without infrastructure errors) gives an honest picture of agent quality vs. free-tier limits vs. dataset coverage.

## Final Fix Round STEP 8 — Production migration, push, and live checks

- **What:** Verified `0006_violet_jack_power.sql` (`voice_rate_events`) is 100% additive, migrated the production Neon database (`applied_migrations: 7`), pushed `main` (`2f6080e`) to GitHub, waited for Vercel deployment, and verified live endpoints on `https://twiggy-genie-sooty.vercel.app`: `/api/health` (`200`), guest session + Genie chat + Confirm order (`200` / `201`), Group Table link + foreign `Origin` (`403`) vs own `Origin` (`200`), `/api/voice/transcribe` (`401` unauth, `400` bad input), and `npm run mcp:e2e` (`24/24 PASS`). Left `v1.0.0` untouched; `v1.1.0` will be tagged on the final release commit.
- **Why:** Production must be migrated before pushing code that queries `voice_rate_events`, and every safety/MCP/voice fix must be proven against the live deployed site.
- **How it works:** Running `db:migrate` first adds `voice_rate_events` safely without breaking existing code, then pushing `main` deploys the new routes and guards onto Vercel.
- **How I can check it:** Run `npm run mcp:e2e -- https://twiggy-genie-sooty.vercel.app` and `curl -s https://twiggy-genie-sooty.vercel.app/api/health`.
- **1 question a judge might ask:** _Why migrate production before pushing `main`?_
  Because additive migrations (new tables or nullable columns) are safe for the old code to run against, whereas pushing new code that reads `voice_rate_events` before the table exists would cause runtime database errors.

## Final Fix Round STEP 9 — Demo order history on production

- **What:** Added `--dry-run` to `scripts/seed-demo.ts`, seeded the 3 `@twiggy.test` demo accounts with 7 `DELIVERED` past orders on the production database, and verified live on `https://twiggy-genie-sooty.vercel.app`: logging in as `demo.veg@twiggy.test` (`200`), `GET /api/orders` returns `3` `DELIVERED` orders, and asking Genie `"my usual"` (`200`) calls `recall_usual` and offers `Mysore Masala Dosa` with the ₹600 budget check.
- **Why:** Production demo accounts previously had 0 `DELIVERED` orders, so the "your usual" memory feature could not be demonstrated live.
- **How it works:** `seed-demo.ts` only touches `@twiggy.test` users, is idempotent (skips users that already have a `DELIVERED` order), and uses `AUTH_SECRET` to HMAC-hash the historical confirmation records.
- **How I can check it:** Run `npm run db:seed:demo -- --dry-run` or log into `https://twiggy-genie-sooty.vercel.app` as `demo.veg@twiggy.test` and ask Genie `"my usual"`.
- **1 question a judge might ask:** _Why does `seed-demo.ts` require `AUTH_SECRET` when seeding past orders?_
  Because every row in `confirmations` stores `token_hash` and `cart_hash` computed with `hashWithAuthSecret()` (HMAC-SHA256 using `AUTH_SECRET`), so even historical seeded confirmations match the production schema's security format without storing raw tokens.

## Final Fix Round STEP 10 — Plain-language docs, feature status, and release notes

- **What:** Rewrote `docs/WALKTHROUGH.md` and the top of `README.md` in plain words (60-second explanation, 3-sentence version, everyday receipt comparison for `confirmation_id`, and a 510-character 3-line submission draft). Updated `README.md` and `ARCHITECTURE.md` with the token diet (`6,879 → 5,589`, `1,397` avg), `503 GENIE_BUSY`, cart-write `OVER_LIMIT` guard, `/api/try` DB rate limit, `GENIE_MOCK_LLM` refusal rule, guest table `Origin` check, Whisper test status (mock + live `401`/`400`; live browser mic/Safari MP4 untested by automation), data-limited intents (`#5`, `#15`, `#29`), and the `v1.1.0` release note (noting post-fix full 40-intent live eval is pending).
- **Why:** Judging and interviews require clear, honest documentation where every claim matches verified files and test runs.
- **How it works:** All numbers in `README.md`, `ARCHITECTURE.md`, `docs/EVALS.md`, and `docs/WALKTHROUGH.md` match observed tool outputs without inventing post-fix 40-intent numbers.
- **How I can check it:** Read `README.md`, `ARCHITECTURE.md`, and `docs/WALKTHROUGH.md`, and run `npm run format:check && npm run lint && npm run typecheck && npm run test:unit`.
- **1 question a judge might ask:** _How would you explain `confirmation_id` to a non-technical user?_
  It is a one-time paper receipt stamped with the exact cart and allergy check you saw on screen — if you change anything in the cart or your profile, the old receipt stops working.

## Proof Board STEP 0 — Plan, branch setup, and live MCP probes

- **What:** Created local branch `proof-board`, inspected `data/restaurants.json`, `data/dishes.json`, `evals/results/`, `README.md`, and `docs/PART3_VERIFICATION.md`, and ran real `curl`/HTTP probes against the local `/api/eval/token` and `/mcp` endpoints.
- **Why:** Before writing any UI or client code, we need to verify that `/mcp` accepts stateless `tools/call` requests directly from a client, see real error codes and response shapes for all 12 attacks, and confirm no core server files need changes.
- **How it works:** Sending a `POST /mcp` JSON-RPC `tools/call` with `Authorization: Bearer <token>` and `Accept: application/json, text/event-stream` returns HTTP 200 SSE `event: message` data without needing an `initialize` handshake. Probes confirmed `ALLERGEN_CONFLICT`, `RESTAURANT_CLOSED`, `NOT_IN_YOUR_CITY`, `NEEDS_ACK_HIGH_VALUE` (`> 2000`), `CONFIRMATION_NOT_FOUND` (once cart is non-empty), `CART_CHANGED`, single-win `CONFIRMATION_ALREADY_USED` on concurrent `place_order`, zero `description`/injection strings in `search_restaurants` and `get_menu`, and empty cart / `ORDER_NOT_FOUND` isolation across separate users.
- **How I can check it:** Switch to `proof-board` (`git branch`), run the `curl` test against `/api/eval/token` and `/mcp`, and inspect `git diff --name-only main` (only docs changed).
- **1 question a judge might ask:** _Why keep the Proof Board purely in the browser calling `/api/eval/token` and `/mcp` instead of adding new backend routes?_
  Because using the exact public endpoints as the grading harness proves the live system works as deployed without adding new server attack surface or modifying any core business logic.

## Proof Board STEP 1 — Pure facts builder, MCP client, attack assertions, and unit tests

- **What:** Added [facts.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/lib/proof/facts.ts), [mcp-client.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/lib/proof/mcp-client.ts), [attacks.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/lib/proof/attacks.ts), and unit tests in [proof-logic.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/proof-logic.test.ts).
- **Why:** Splitting the Proof Board's math, SSE parsing, token masking, and attack checks into pure TypeScript functions lets us unit-test every attack pass and fail path with mocked responses before building any UI.
- **How it works:** `loadProofFactsFromDisk()` reads `data/restaurants.json` and `data/dishes.json` at build time and pulls out small test fixtures (one dish per safety rule, closed restaurants, 8 injected restaurant ids, 3 injected phrases, and compact allergen dish-id lists). `callMcpTool()` sends stateless `tools/call` POST requests with `Authorization: Bearer <token>` and parses either JSON or `text/event-stream` `data:` lines. Each attack checks real MCP errors and returns a clear verdict.
- **How I can check it:** Run `npm run test:unit` (all tests in `tests/unit/proof-logic.test.ts` pass) and `env -u DATABASE_URL -u AUTH_SECRET npm run build`.
- **1 question a judge might ask:** _How does Attack 7 pick the quantities around `₹2,000` without hard-coding numbers that could break?_
  It calculates `Math.floor(2000 / price)` for the under-limit check and `Math.floor(2000 / price) + 1` for the over-limit check directly from the chosen dish's real catalog price.

## Proof Board STEP 2 — Tab 1 UI and live browser run of Attacks 1 to 6

- **What:** Added [page.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/app/proof/page.tsx), [ProofBoard.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/proof/ProofBoard.tsx), and [AttackCard.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/proof/AttackCard.tsx) for `/proof` with Tab 1 showing Attacks 1 to 6, and verified all 6 attacks running live in Chromium against `http://127.0.0.1:3100/proof`.
- **Why:** Visitors and judges need to watch the real `/mcp` server refuse allergen, diet, closed-restaurant, and wrong-city attacks directly from the browser using fresh test users.
- **How it works:** `ProofPage` reads `loadProofFactsFromDisk()` at build time and passes those compact facts into `ProofBoard`. Clicking Run on any card disables all Run buttons while the attack executes sequentially (`POST /api/eval/token` → `POST /mcp`), displays each step trace (`tool`, `args`, `code`, `durationMs`), and prints a text-and-icon verdict (`✓ Blocked as expected` or `! Did not behave as expected`).
- **How I can check it:** Visit `/proof` locally (`npm run dev` or `next start -p 3100`), click Run on Attacks 1–6, and run `npm run lint && npm run typecheck && npm run test:unit && env -u DATABASE_URL -u AUTH_SECRET npm run build`.
- **1 question a judge might ask:** _Why disable the other Run buttons while one attack is running?_
  So two separate tests never race or hit `/api/eval/token` and `/mcp` at the same time; concurrency is tested intentionally only inside Attack 10.

## Proof Board STEP 3 — Attacks 7 to 12 and sequential Run all summary

- **What:** Enabled all 12 attack cards and added the sequential `Run all` button, `Clear` button, and live top summary bar in [ProofBoard.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/proof/ProofBoard.tsx), then ran all 12 live against `http://127.0.0.1:3100/proof`.
- **Why:** Attacks 7 to 12 verify money thresholds (`> ₹2,000`), confirmation-required gating, cart-hash invalidation, concurrent double-order locking, prompt-injection stripping, and cross-user isolation — and `Run all` proves all 12 sequentially in one click.
- **How it works:** `handleRunAll()` loops over `ATTACK_CATALOG` from 1 to 12 one at a time with a `120 ms` pause between attacks, updating `results` and total request/time counters (`61` total HTTP requests). The top summary banner renders a visible `✓` or `!` status badge alongside counts and elapsed seconds.
- **How I can check it:** Open `/proof` on a running server and click `Run all` (`12 of 12 attacks blocked`), plus run `npm run lint && npm run typecheck && npm run test:unit && env -u DATABASE_URL -u AUTH_SECRET npm run build`.
- **1 question a judge might ask:** _Why add a short pause and run the 12 attacks sequentially instead of all at once?_
  Running sequentially keeps total request bursts calm (~61 calls total), prevents false rate-limit failures, and isolates Attack 10 as the only intentional concurrent race test.

## Proof Board STEP 4 — Requirements map (Tab 2) and eval results (Tab 3)

- **What:** Added [requirements.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/lib/proof/requirements.ts), [evals.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/lib/proof/evals.ts), [RequirementsTab.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/proof/RequirementsTab.tsx), and [EvalResultsTab.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/proof/EvalResultsTab.tsx), wired both tabs into `/proof`, and added unit tests in [proof-logic.test.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/unit/proof-logic.test.ts).
- **Why:** Judges need a fast map from every brief item (`M1–M6`, `G1–G3`, bonuses, required route/tool names) to its verified status and real source files, plus an unfiltered look at the latest 40-intent eval run and Intent 13 fix.
- **How it works:** At build time, `loadLatestEvalSummaryFromDisk()` reads `evals/results/`, selects the newest full 40-intent JSON file, computes average prompt tokens per model call, and strips any keys, bearer tokens, emails, DB URLs, or address strings with `sanitizeEvalText()`. Unit tests verify every path in `REQUIREMENT_ROWS` exists on disk and every `readmeArea`/`readmeStatus` matches `README.md`.
- **How I can check it:** Run `npm run test:unit`, build with `env -u DATABASE_URL -u AUTH_SECRET npm run build`, and click tabs 2 and 3 on `/proof`.
- **1 question a judge might ask:** _How do you prevent Tab 2 status strings or file paths from going stale as code evolves?_
  A unit test reads `README.md` and resolves every `codePaths` entry on the filesystem during `npm run test:unit`, failing CI immediately if a file moves or a README status mismatches.

## Proof Board STEP 5 — Accessibility, links, 375 px check, and full suite

- **What:** Added the `"Try to break it"` footer link in [LandingPage.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/LandingPage.tsx), added step 4 (`Try to break it`) under `Try it live` in [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md), added `ArrowLeft`/`ArrowRight` keyboard tab controls and `tabpanel` links in [ProofBoard.tsx](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/src/components/proof/ProofBoard.tsx), and added [proof.spec.ts](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/tests/e2e/proof.spec.ts).
- **Why:** Judges often inspect pages from mobile viewports (`375 px`) and keyboard navigation, and we need the full test suite (`npm test`), Playwright E2E, and secret-free build green before merging `proof-board`.
- **How it works:** Each `[role="tab"]` supports roving `tabIndex` and `ArrowLeft`/`ArrowRight` focus transitions tied to `aria-controls` panels, wide tables scroll cleanly inside `.overflow-x-auto` containers without pushing `document.documentElement.scrollWidth` past `375 px`, and Playwright verifies zero console errors across all three tabs.
- **How I can check it:** Run `npm run format:check && npm run lint && npm run typecheck && npm test && env -u DATABASE_URL -u AUTH_SECRET npm run build && npm run e2e`.
- **1 question a judge might ask:** _How do wide requirements and eval tables avoid breaking 375 px mobile layouts?_
  Each table sits inside an `overflow-x-auto` container inside its `.ed-card` card, keeping page-level horizontal overflow at zero (`scrollWidth <= innerWidth`).

## Proof Board STEP 6 — Fast-forward merge to main and live site verification

- **What:** Fast-forward merged `proof-board` into `main` (`658e7cd`), pushed to GitHub (`27b22e4..658e7cd`), waited for GitHub CI (`52084687736`) and Vercel deployment (`HTTP 200`), and verified `/proof` (all 12 attacks + Tabs 2–3), `/api/health`, `npm run mcp:e2e`, and a guest Confirm order on `https://twiggy-genie-sooty.vercel.app`.
- **Why:** Releasing with a fast-forward merge and testing immediately on the live URL confirms the build-time dataset, eval snapshot, and browser calls work under production settings without touching the database or core routes.
- **How it works:** Vercel statically built `/proof` using `data/` and `evals/results/2026-12-26T16-57-06.json`, while the browser executed live requests against `/api/eval/token` and `/mcp` (`11.4s`, `61` requests, `12/12` blocked).
- **How I can check it:** Open `https://twiggy-genie-sooty.vercel.app/proof`, click `Run all`, visit `/api/health`, and run `npm run mcp:e2e -- https://twiggy-genie-sooty.vercel.app`.
- **1 question a judge might ask:** _What happens if a release breaks something live on Vercel?_
  Revert the merge with a normal `git revert` commit and push `main` instead of force-pushing or patching blindly, preserving history cleanly.

## Proof Board STEP 7 — Final documentation updates

- **What:** Updated [README.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/README.md) (feature table row, routes table, updated test/live results), [ARCHITECTURE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/ARCHITECTURE.md) (decision #11 explaining why the Proof Board is a browser-side black-box tester), [WALKTHROUGH.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/WALKTHROUGH.md) (90-second `/proof` opener in the demo script and current test counts), and [AI_USAGE.md](file:///Users/sarvyagyaprakash/DRIVE/CODE/Twiggy/docs/AI_USAGE.md).
- **Why:** Interviewers read the README, architecture trade-offs, and speaking notes alongside the live link, so adding `/proof` ties the whole safety story together cleanly.
- **How it works:** All existing README feature-table rows remain unchanged so `tests/unit/proof-logic.test.ts` continues to pass against `README.md`, and every number reflects real observed runs (`157/157` Vitest tests, `24/24` `mcp:e2e`, `12/12` live `/proof` attacks).
- **How I can check it:** Run `npm run format:check && npm run lint && npm run typecheck && npm run test:unit` and inspect the updated sections in `README.md`, `ARCHITECTURE.md`, and `docs/WALKTHROUGH.md`.
- **1 question a judge might ask:** _How does the Proof Board reinforce your core design rather than acting like a separate demo?_
  It uses the exact same `POST /api/eval/token` and `POST /mcp` endpoints as the scoring harness, with zero special server endpoints or bypassed checks.
