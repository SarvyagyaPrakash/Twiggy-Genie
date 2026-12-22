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
  1. *What happens if you run `npm run db:seed` twice?*
     Nothing duplicates — `onConflictDoUpdate` updates existing rows by `id`, so the counts stay at 120 restaurants and 3,000 dishes.
  2. *Why did you validate the JSON with Zod before inserting?*
     It caught a real mismatch early (`spice_level: 0` in `dishes.json`) so we could fix the `CHECK` constraint before seeding production.
