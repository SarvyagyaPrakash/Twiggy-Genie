# Part 1 Verification Log

> Records verified checks and pending manual checks for Part 1. No secrets, database URLs, or full tokens are included.

| Check                                                  | Date       | Result  | Evidence                                                                                                                           |
| ------------------------------------------------------ | ---------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Vercel production env var names (STEP 8a)              | 2026-12-22 | PASS    | Vercel Environment Variables screenshot shows `DATABASE_URL`, `AUTH_SECRET`, and `SIM_STEP_SECONDS` set for Production and Preview |
| Vercel deployment region (`sin1`)                      | 2026-12-22 | PASS    | Live `/api/health` header `x-vercel-id: bom1::sin1::rcbxt-1797935121216-a4729e9d8a3a`, `200 OK`, `db: "ok"`                        |
| Dev DB read-only counts (`npm run db:counts`, STEP 5)  | 2026-12-22 | PASS    | `restaurants: 120 (closed: 9)`, `dishes: 3000 (min 25, max 25)`, `demo_users: 3`, `13` tables, `2` applied migrations              |
| Empty database migration proof (`empty_check`, STEP 6) | 2026-12-22 | PENDING | Awaiting user terminal run of `DATABASE_URL="$EMPTY_DB_URL"` `db:migrate`, `db:seed`, `db:counts`, and second `db:migrate`         |
| Production DB read-only counts (`$PROD_URL`, STEP 7)   | 2026-12-22 | PENDING | Awaiting user terminal run of `DATABASE_URL="$PROD_URL" npm run db:counts`                                                         |
| Cold start & warm timing after 6+ mins idle (STEP 8b)  | 2026-12-22 | PENDING | Awaiting user's two sequential `curl` timings against `/api/health`                                                                |
| 375 px mobile & keyboard `Tab` focus check (STEP 8c)   | 2026-12-22 | PENDING | Awaiting user's manual browser check of `/`, `/signup`, `/login`, `/profile`, `/orders`                                            |
