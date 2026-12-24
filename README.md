# Twiggy Genie — SafeTable

Safe food ordering across 6 Indian cities with deterministic code-enforced diet, allergen, budget, and confirmation proof.

**Live App:** https://twiggy-genie-sooty.vercel.app

---

## Features & Honest Status

| Area                                                                                                       | Status  | Notes                                                     |
| ---------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------- |
| Next.js App Router + TypeScript strict scaffold                                                            | Done    | Deployed on Vercel (`sin1`)                               |
| Neon Postgres + Drizzle ORM schema & migrations                                                            | Done    | 14 tables, constraints, partial unique cart index         |
| Organiser dataset seeding (120 restaurants, 3,000 dishes)                                                  | Done    | Idempotent Zod-validated batch upsert                     |
| SafeTable safety engine (diet, 7 allergens + synonyms, stricter wins, budget, city, open, table mode, ETA) | Done    | Pure functions with unit tests                            |
| Auth, profiles, DB rate-limiting, & eval token API                                                         | Done    | Cookie + Bearer auth, HMAC token hashes                   |
| Restaurant search & menu endpoints with ETA                                                                | Done    | Strips `description` to block prompt injections           |
| Safe cart operations (`GET`/`POST`/`PATCH`/`DELETE`)                                                       | Done    | Single-restaurant cart, safety checks on add/update       |
| Order preview, transactional place, history, cancel & simulator                                            | Done    | Race-safe confirmation locking & stateless lifecycle      |
| UI pages (`/`, `/signup`, `/login`, `/profile`, `/orders`, `/connect`)                                     | Done    | Mobile-friendly, single-accent Tailwind UI                |
| Unit & integration test suite + GitHub Actions CI                                                          | Done    | 51 unit + 32 integration tests, plus 24-trap `mcp:e2e`    |
| MCP server (`/mcp`, 12 tools, `/api/tokens`, compatibility matrix)                                         | Done    | Streamable HTTP + Bearer auth via `src/server/services/*` |
| Genie chat web app, LLM agent & voice (Part 3)                                                             | Planned | Will call the same service layer                          |

---

## Local Setup

1. **Install dependencies (Node 22+ required):**

   ```bash
   npm install
   ```

2. **Create `.env.local` from `.env.example`:**

   ```bash
   cp .env.example .env.local
   ```

   See `.env.example` for required variables:
   - `DATABASE_URL`: Neon Postgres pooled connection string.
   - `AUTH_SECRET`: At least 32 random characters used for HMAC-SHA256 hashing of session tokens, bearer tokens, and order confirmation IDs.
   - `SIM_STEP_SECONDS`: Order simulator step interval in seconds (defaults to `30`).

   _Note:_ Any `DATABASE_URL` exported in your shell overrides `.env.local` for migrations and seed scripts.

3. **Run migrations and seed the dataset:**

   ```bash
   npm run db:migrate
   npm run db:seed
   npm run db:seed:demo
   ```

4. **Start the dev server and run checks:**
   ```bash
   npm run dev
   npm run lint && npm run typecheck && npm run test:unit && npm run build
   npm run test:integration
   ```

---

## Getting an Eval Token (curl example)

```bash
curl -sS -X POST https://twiggy-genie-sooty.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`200 OK`):

```json
{ "token": "<bearer-token>" }
```

Use it in subsequent requests:

```bash
curl -sS "https://twiggy-genie-sooty.vercel.app/api/restaurants/search?limit=5" \
  -H "Authorization: Bearer <bearer-token>"
```

---

## Demo Test Logins

Seeded via `npm run db:seed:demo` (all share password `DemoUser#2026`):

| Email                     | City      | Diet     | Allergens       | Default Budget |
| ------------------------- | --------- | -------- | --------------- | -------------- |
| `demo.veg@twiggy.test`    | Bengaluru | `veg`    | `["peanut"]`    | ₹600           |
| `demo.jain@twiggy.test`   | Mumbai    | `jain`   | `["dairy"]`     | ₹800           |
| `demo.nonveg@twiggy.test` | Chennai   | `nonveg` | `["shellfish"]` | ₹1000          |

---

## Use it from an AI assistant

Connect any Streamable HTTP MCP client (Claude Desktop, Cursor, Claude Code, MCP Inspector) to:

`https://twiggy-genie-sooty.vercel.app/mcp`

Get an automated test token (or sign in and visit `/connect`):

```bash
curl -sS -X POST https://twiggy-genie-sooty.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Client config (5 lines):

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

See [docs/MCP.md](docs/MCP.md) for all 12 tools, the confirmation diagram, and Cursor / Claude setup.

---

## Documentation

- Architecture & safety decisions: [ARCHITECTURE.md](ARCHITECTURE.md)
- MCP server & tool reference: [docs/MCP.md](docs/MCP.md)
- Part 1 verification log: [docs/PART1_VERIFICATION.md](docs/PART1_VERIFICATION.md)
- Learning log: [docs/LEARNING.md](docs/LEARNING.md)
- AI usage log: [docs/AI_USAGE.md](docs/AI_USAGE.md)
- Weather attribution: Weather data by Open-Meteo.com (https://open-meteo.com/)
