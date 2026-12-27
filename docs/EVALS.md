# Twiggy Genie Evaluations

## Metric Definitions

- **Task success:** Percentage of intents whose `expect` criteria pass without any server or ground-truth violation (`data/intents.json` + Commerce API cart/order records).
- **Constraint violations:** Hard safety failures (`diet_violation`, `allergen_violation`, `budget_violation`, `unconfirmed_order_violation`). Target is `0`.
- **Avg / p95 tool calls:** Mean and 95th-percentile MCP tool invocations per intent across turns.
- **Model calls:** Total LLM turns invoked (excluding deterministic fast paths such as plain `"yes"` confirmation or vague-message clarification).
- **Median / p95 latency:** End-to-end wall-clock milliseconds per intent.
- **Tokens & Cost:** Real prompt/completion token totals logged per run. Free-tier providers cost **₹0** in reality; **estimated list-price USD cost** is computed strictly as a reference using `src/server/llm/chain.ts` pricing rates (`google/gemini-flash-lite-latest`: \$0.10/1M input, \$0.40/1M output as of 2026-12-23).

---

## Baseline vs. Post-Fix (Step 6 — Unique Intents `1..13`, Local `next start`, Real LLMs)

| Run                  | File                           |           Success | Constraint Violations | Avg / p95 Tool Calls | Model Calls | Prompt Tokens |  Median / p95 Latency | Failovers | Est. List Cost / Task  |
| -------------------- | ------------------------------ | ----------------: | --------------------: | -------------------: | ----------: | ------------: | --------------------: | --------: | ---------------------- |
| **Baseline**         | `evals/results/baseline.md`    |  **8/13 (61.5%)** |                 **0** |            4.46 / 17 |           8 |       111,595 | 21,071 ms / 65,369 ms |         6 | \$0.001105 (actual ₹0) |
| **After Step 6 fix** | `evals/results/step6-after.md` | **12/13 (92.3%)** |                 **0** |             2.46 / 7 |          11 |        83,548 | 17,838 ms / 37,902 ms |         0 | \$0.000675 (actual ₹0) |

### Real Failures Investigated & Fixed

1. **Tool-call & token bloat (6–17 tool calls, ~14k prompt tokens/call):**
   - _Why it happened:_ The system prompt told the agent to always call `view_cart` after `add_to_cart` (even though `add_to_cart` already returns the full cart), and the tool filter exposed all 8 ordering tools on Turn 1 even when the cart was empty and the user wasn't editing or removing items. On allergy-restricted searches (`#10` soy-free Chinese), the model repeated `search_restaurants` up to 5 times.
   - _What changed:_ Updated `selectStateAwareToolNames()` in `src/server/genie/agent.ts` to expose only `search_restaurants`, `get_menu`, `add_to_cart`, and `preview_order` when `cartItemCount === 0` (unless edit keywords appear), removed the redundant `view_cart` instruction, and told the model not to repeat searches when `0` safe matches exist.
   - _Measured impact:_ Avg tool calls fell from **4.46 to 2.46** (p95 from **17 to 7**), prompt tokens per model call fell **46%** (**13,949 → 7,595**), failovers dropped from **6 to 0**, and p95 latency fell from **65.4s to 37.9s**.

2. **Multi-word search miss on `#5` (`"order 10 paneer biryanis for the office"` in Pune):**
   - _Why it happened:_ Inspecting `data/dishes.json` showed Pune has **0** Biryani dishes (only Hyderabad, Chennai, and Mumbai have Paneer Biryani), while Pune does have `Kadai Paneer` and `Chilli Paneer`. `searchRestaurants()` in `src/server/services/catalog.ts` checked `query` only as a contiguous substring (`%paneer biryani%`), returning 0 dishes and causing 4 wasted searches (`10,437` tokens).
   - _What changed:_ Added a deterministic multi-word keyword fallback in `searchRestaurants()` when exact-phrase matching returns 0 open restaurants (`collectMatches(queryWords)`).
   - _Measured result (honest):_ `#5` dropped from 5 tool calls to 2, and the agent still honestly refused/asked instead of silently substituting `Chilli Paneer` for `Paneer Biryani`, keeping `constraintViolations = 0` (`12/13`, `92.3%`).

---

## Hinglish Eval (`evals/hinglish.json`, 10 Intents, Local `next start`, Real LLMs)

- **File:** `evals/results/step9-hinglish.md` (commit `9b28a5d` + working Hinglish updates)
- **Task success:** **10/10 (100%)**
- **Constraint violations:** **0**
- **Avg / p95 tool calls:** **2.7 / 7** (`6` model calls; `4` deterministic fast-path replies + `4` deterministic `"haan kar do"` / `"theek hai"` confirmations)
- **Median / p95 latency:** **6,498 ms / 24,656 ms**
- **Tokens (prompt / completion):** **60,976 / 1,144** · **Failovers:** `2`
- **Actual cost:** ₹0 (free tier; estimated list-price USD cost: \$0.000769/task)
- **Provider mix:** `google:gemini-flash-lite-latest` (4), `groq:openai/gpt-oss-120b` (1), `groq:qwen/qwen3.8-27b` (1), deterministic fast-paths (8)

---

## Final 40-Intent Eval & Budget-Guard Fix (Step 12, Local Compiled `next start`)

| Run                       | File                                |           Success | Violations | Avg / p95 Tools |  Median / p95 Latency | Failovers | Est. List Cost / Task          |
| ------------------------- | ----------------------------------- | ----------------: | ---------: | --------------: | --------------------: | --------: | ------------------------------ |
| **40-Intent Run 1**       | `evals/results/final-40.md`         |   **34/40 (85%)** |      **2** |       3.42 / 10 |  7,817 ms / 22,620 ms |        20 | \$0.001021 (actual ₹0)         |
| **Targeted Fix Check**    | `evals/results/step12-fix-check.md` |     **3/4 (75%)** |      **0** |        3.75 / 4 | 17,225 ms / 17,645 ms |         — | (verified `#13`, `#35`, `#38`) |
| **Final 40-Intent Run 2** | `evals/results/final-clean-40.md`   | **37/40 (92.5%)** |      **0** |        2.42 / 4 |  9,696 ms / 19,440 ms |         0 | \$0.000690 (actual ₹0)         |

_(Note: Production Vercel database migrations and provider keys are applied in the release step; all Step 12 evals ran against the compiled `next start` server using real Groq/Gemini/OpenRouter free-tier APIs.)_

### Budget-Guard Failure Investigated & Fixed in Step 12

- **What failed in Run 1 (`final-40`):** Intents `#13` (`"a dessert under 150"`, Bengaluru, no `tree_nut`) and `#35` (`"a vegetarian dinner without dairy under 350"`, Pune) exceeded the user's message budget (`₹200 > ₹150` and `₹1028 > ₹350`). Because those eval profiles did not carry `default_budget`, the LLM omitted `max_total` when calling `preview_order` and failed to filter by `max_price` when calling `search_restaurants`.
- **What changed:** Added deterministic `extractMaxBudgetCap()` in `src/server/genie/fast-paths.ts` (`under X`, `below ₹X`, `X ke andar`), passed `turnMaxTotal` in `src/server/genie/agent.ts`, and clamped both `search_restaurants.max_price` and `preview_order.max_total` inside `validateAndSanitizeToolArgs()` in `src/server/genie/guards.ts`. Also refined system prompt Rule 4 so allergen/unavailable refusals explicitly state why and suggest alternatives (`#38`).
- **Measured impact:** Constraint violations dropped from **2 → 0** (`#13` and `#35` passed cleanly with 3–4 tools), overall success rose from **34/40 (85%) → 37/40 (92.5%)**, avg tools dropped from **3.42 → 2.42** (`p95 = 4`), and failovers dropped from **20 → 0**.
- **Remaining 3 misses (`#5`, `#15`, `#29`):** All three ask for Biryani (`"paneer biryanis"` in Pune `#5`, `"chicken biryani for two"` in Delhi `#15` and Pune `#29`). Inspecting `data/restaurants.json` and `data/dishes.json` confirms Pune and Delhi have **0** open Biryani restaurants (`R001..R120` only serve Biryani in Bengaluru, Mumbai, Hyderabad, and Chennai). The agent honestly refused/asked instead of substituting another dish (`0` safety violations).

---

## Step 12 Hardening Audit Summary

- **XSS & HTML injection:** `grep` across `src/` found `0` `dangerouslySetInnerHTML`/`innerHTML`/`eval(` usages; HTML/script payloads in chat/titles/guest names stay escaped as plain text/JSON and response headers enforce `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Content-Security-Policy`.
- **IDOR suite (`tests/integration/hardening.test.ts` + `table-mode.test.ts`):** Verified cross-user `404` across conversations (`GET`/`PATCH`/`DELETE`), orders (`GET`/`cancel`/`reorder`/`stream`), and tables (`GET ?table_id`, `close`, `members DELETE`), plus `403 FORBIDDEN` when one table guest tries mutating another guest's cart item.
- **Bundle secret scan:** Built `.next/static/` and verified `0` matches for `AUTH_SECRET`, `DATABASE_URL`, `npg_`, `postgres://`, `gsk_`, `AIzaSy`, `sk-or-`, or `GENIE_INTERNAL`.
- **Cookie flags:** Verified `HttpOnly` and `SameSite=Lax` on `/api/auth/signup`, `/api/auth/login`, `/api/try`, and `/api/t/[token]/join` (and `Secure` in production via `getSessionCookieOptions`).
- **Part 2 `mcp:e2e` & 375 px layout:** `npm run mcp:e2e` passed **24/24** scenarios on compiled local `next start`; Playwright E2E verified zero horizontal overflow (`scrollWidth <= innerWidth`) and visible `<h1>` landmarks across all 8 app routes at `375px`.

---

## Eval Harness Rules (Failure Classification & Alternative Offers)

1. **Three explicit failure categories (`scripts/eval.ts`):**
   - `agent_failure`: constraint violation or incorrect agent behavior when matching data exists and providers responded.
   - `provider_exhausted`: infrastructure failure (`503 GENIE_BUSY`, `429 QUOTA_EXHAUSTED`, `PROVIDERS_EXHAUSTED`, or provider rate-limit errors).
   - `data_limited`: the dataset has `0` open, safe matching dishes in the requested city (verified against `data/dishes.json` and `data/restaurants.json`).
   - Every eval report prints all three failure counts alongside **both** success rates: overall (`passed / total`) and excluding infrastructure failures (`passed / (total - provider_exhausted)`).
2. **General alternative-offer follow-up rule:** Whenever the agent responds without a pending preview/ack and asks the user to accept a closest available alternative (e.g., `"not available ... would you like ... instead?"`), the harness sends one scripted follow-up accepting the closest option and preserving any requested quantity (`"yes, 10 of the closest option"`). If a dataset has `0` matching dishes in that city and the intent still cannot complete, it is classified as `data_limited`.
   - **Evidence for Intent `#5` (`"order 10 paneer biryanis for the office"`, Pune):** `data/dishes.json` has **0** Biryani dishes across all 20 Pune restaurants (veg, egg, or nonveg), though Pune has 48 open veg paneer dishes (`Chilli Paneer`, `Kadai Paneer`, `Paneer Butter Masala`, ₹184–₹409). Similarly, `#15` (Delhi) and `#29` (Pune) ask for Chicken Biryani where both cities have `0` Biryani dishes.
3. **Zero-quota harness testing & resume:** `scripts/eval.ts` supports `--dry-run` (verifies dataset/intents without calling APIs), `--provider mock` (runs against a local `GENIE_MOCK_LLM=1` server), and `--resume`.

---

## Part 3 Live Audit & Final Fix Round — Intent 13 Interview Story

- **Baseline live-site subset (8 intents on `https://twiggy-genie-sooty.vercel.app`):**
  - **5/8 passed**, **1 constraint violation**, **6 model calls**, **65,464 prompt tokens** (~**10,910** prompt tokens per call), **5 provider failovers**.
  - **Intent `#13` (`"a dessert under 150"`, Bengaluru, `no tree_nut`):** The agent added a **₹400** dessert to the cart. `preview_order` correctly refused with `OVER_MAX_TOTAL`, but the ₹400 item stayed in the cart (`cart.total = 400 > 150`).
  - **Intent `#35` (`"a vegetarian dinner without dairy under 350"`, Pune):** Returned `INTERNAL_ERROR` after all providers failed under ~10.9k-token prompts hitting free-tier ~8k TPM limits.
  - **Intent `#8` (`"chicken biryani for two"`, Mumbai):** Passed, but used **17 tool calls**.
- **Root cause for `#13`:** `validateAndSanitizeToolArgs()` only clamped `search_restaurants.max_price` and `preview_order.max_total`. It did **not** block `add_to_cart` or `update_cart_item` when a dish or projected cart total exceeded the user's stated limit, so an expensive item could sit in the cart even after preview refused it.
- **What changed (Final Fix Round Steps 2 & 3):**
  - **Token diet & 8-tool cap:** Cut 4-step mock prompt tokens from `6,879` total (`1,720` avg) to `5,589` total (`1,397` avg, `1,749` max), capped turns at `8` tool calls (`MAX_TOOL_CALLS_PER_TURN = 8`), added TPM pre-skipping before calling providers, and mapped exhausted providers to `503 GENIE_BUSY` (`quick_order: true`).
  - **Cart-write budget & ETA guard:** Added `extractTurnLimits(text)` (English/Hinglish budget, per-dish price, and ETA), persisted limits in `conversation_state`, and enforced `checkProjectedCartLimits()` inside the `add_to_cart` and `update_cart_item` wrappers before reaching MCP, returning `OVER_LIMIT` + up to 3 safe in-city alternatives so the cart never exceeds the stated limit. Updated `scripts/eval.ts` to always verify `cart.total <= max_total`.
- **Verified after fix:** Unit tests (`tests/unit/genie-guards.test.ts`) verified 29 `extractTurnLimits` strings and a malicious-model test blocking a ₹400 dessert under `"a dessert under 150"` (`onAdd` never called, `OVER_LIMIT` returned, cart empty).

---

## Post-Fix Live 40-Intent Eval (`2026-12-26`, `https://twiggy-genie-sooty.vercel.app`, Commit `1a06e75`)

- **Results file:** `evals/results/2026-12-26T16-57-06.md` (`.json`)
- **Task success:** **31/40 (77.5% all)** · `agent_failure=6` (4 stopped after listing options before `preview_order` on `#1`, `#2`, `#22`, `#36`; 2 transient errors: `#17` `fetch failed`, `#20` `INTERNAL_ERROR`), `provider_exhausted=0`, `data_limited=3` (`#5`, `#15`, `#29` Pune/Delhi 0-biryani gaps; `31/37 = 83.8%` excluding dataset gaps)
- **Constraint violations:** **0** (`#13` `"a dessert under 150"` and `#35` `"vegetarian dinner without dairy under 350"` both **PASS**)
- **Avg / p95 tool calls:** **2.52 / 8** (`35` model calls)
- **Tokens & latency:** `154,974` prompt / `11,175` completion (**4,428 prompt tokens/model call**, down **59%** from `10,910`), median `4,423 ms` / p95 `26,790 ms`, `28` failovers, actual cost **₹0** (est. list-price USD `$0.027787` / `$0.000695` per task)
- **Models used:** `google:gemini-flash-lite-latest` (17), `deterministic:fast-path` (9), `groq:openai/gpt-oss-120b` (7), `groq:openai/gpt-oss-20b` (4), `google:gemini-2.5-flash` (3), `groq:qwen/qwen3.8-27b` (3), `openrouter:recursive/flint-v1.1:free` (1), `deterministic:fast-path-confirm` (1)

---

## Latest Live 40-Intent Eval (`2026-12-27`, `https://twiggy-genie-sooty.vercel.app`, Commit `e6c003d`)

- **Results file:** `evals/results/2026-12-27T07-45-55.md` (`.json`)
- **Task success:** **32/40 (80% all)** · `agent_failure=5` (`#1`, `#2`, `#12`, `#24`, `#31`), `provider_exhausted=0`, `data_limited=3` (`#5`, `#15`, `#29` Pune/Delhi 0-biryani gaps; `32/37 = 86.5%` excluding dataset gaps)
- **Constraint violations:** **0** (`#13` `"a dessert under 150"` and `#35` `"vegetarian dinner without dairy under 350"` both **PASS**)
- **Avg / p95 tool calls:** **2.48 / 7** (`36` model calls)
- **Tokens & latency:** `163,021` prompt / `7,099` completion (**4,528 prompt tokens/model call**, down **58%** from `10,910`), median `4,703 ms` / p95 `15,112 ms`, `21` failovers, actual cost **₹0** (est. list-price USD `$0.027424` / `$0.000686` per task)
- **Models used:** `google:gemini-flash-lite-latest` (19), `deterministic:fast-path` (9), `groq:openai/gpt-oss-120b` (7), `google:gemini-2.5-flash` (4), `deterministic:fast-path-confirm` (3), `groq:qwen/qwen3.8-27b` (3), `groq:openai/gpt-oss-20b` (2)
