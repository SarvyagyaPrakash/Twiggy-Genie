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
