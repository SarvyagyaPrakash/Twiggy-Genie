# Twiggy Genie — 1-Page Walkthrough Sheet

## 1. Five Design Decisions I Made

1. **Code enforces safety; the model only proposes:** Diet (`veg`, `jain`, `eggetarian`, `nonveg`), the 7 canonical allergens (`+` synonyms), budget caps, city matching, and open status all live in pure TypeScript under `src/server/safety/` and run inside Postgres transactions. Even a broken or prompt-injected model cannot put peanuts into a peanut-allergic user's cart.
2. **Genie calls `/mcp` over HTTP instead of bypassing it:** The chat backend uses `@ai-sdk/mcp` with a short-lived (`300s`) HMAC-signed internal Bearer token (`gi_`, accepted only by `/mcp`) so first-party chat and third-party AI apps (Claude Desktop, Cursor, Inspector) share identical schemas, guards, and argument-free logging.
3. **State-aware tool pruning + deterministic fast paths:** On Turn 1 with an empty cart, Genie exposes only `4` tools (`search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`) and handles greetings, empty-cart edits, confirmations (`"yes"`, `"haan kar do"`), cancellations (`"nahi rehne do"`), and inline rupee caps (`under 150`) deterministically in code without spending LLM tokens.
4. **Free-tier multi-provider failover with a global kill switch:** `runWithProviderFailover()` steps through Google Gemini, Groq, and OpenRouter using an error-driven circuit breaker, while `llm_daily_usage` enforces a `500k` daily token ceiling that opens the zero-LLM **Quick Order** panel on `429 QUOTA_EXHAUSTED`.
5. **Group Table isolation without requiring guest accounts:** Hosts create a 32-byte share link (`/t/<token>`, stored hashed, 24h TTL). Guests join via `HttpOnly` per-table cookies, can only edit their own items (`eater_id`), and trigger a table-wide safety re-check whenever restrictions change.

---

## 2. The Confirmation ID Story (Preview → Lock → Order)

`preview_order` evaluates every safety rule (including shared and per-person table items), computes an integer rupee total, generates a 32-byte random `confirmation_id`, and stores its HMAC-SHA256 hash alongside a canonical SHA-256 `cart_hash` of the cart, restaurant, address, profile/member restrictions, and `default_budget` (10-minute expiry).  
Because `place_order` is hidden until a preview is confirmed—and blocked in `guards.ts` unless `state.confirmedConfirmationId` matches—neither an accidental tap nor a prompt injection can place an order. When placed, `placeOrder()` locks the cart row `FOR UPDATE`, re-runs safety checks, verifies `cartHash` and timestamps match (`409 CART_CHANGED` if anything drifted), atomically flips `used_at` (`WHERE used_at IS NULL`), and clears the cart.

---

## 3. How the Agent Decides "Ask" vs. "Act"

1. **Deterministic pre-check (`fast-paths.ts`):** If the input is a plain negation (`"no"`, `"nahi rehne do"`), any pending preview is cleared and Genie asks what to change. If input is short and vague (`"something nice"`, `<= 5` words with no food/constraint words) or tries to edit an empty cart (`"ek aur add kar do"`), Genie asks one clarifying question with quick-reply chips (`0` LLM tokens, `0` ordering tool calls).
2. **Scoped action:** Concrete food requests call `search_restaurants` → `add_to_cart` → `preview_order` cleanly in 1 turn, then stop and show the interactive **PreviewCard**.
3. **Human approval gate:** Ordering (`place_order`) only happens when the user clicks **Confirm order** or sends a plain affirmative (`isPlainAffirmative`). High-value orders (`> ₹2000`) or over-budget previews require a separate second approval first.

---

## 4. Real Eval Failures I Found & Fixed

- **Iteration 1 (Step 6 baseline `8/13 = 61.5%` → `12/13 = 92.3%`):** My initial prompt exposed all tools upfront and told the agent to call `view_cart` after `add_to_cart`. Turn-1 prompts ballooned to ~14k tokens (`p95 = 17` tool calls, `6` failovers). Pruning Turn-1 tools (`4` core tools) and removing the duplicate `view_cart` step cut avg tools (`4.46 → 2.46`), dropped Turn-1 prompt tokens by **46%**, and dropped failovers to `0`. Adding multi-word keyword fallback in `catalog.ts` fixed multi-word queries while exposing an honest dataset gap: Pune has `0` Biryani dishes.
- **Iteration 2 (Step 12 40-intent Run 1 `34/40`, `2` violations → Run 2 `37/40 = 92.5%`, `0` violations):** Full 40-intent testing caught `2` budget breaches (`#13` `"dessert under 150"` hit `₹200`; `#35` `"dinner under 350"` hit `₹1028`) when user profiles had no `default_budget` and the model omitted `max_total`. Extracting inline rupee caps deterministically in `extractMaxBudgetCap()` and clamping `max_price` / `max_total` in `guards.ts` eliminated all constraint violations (`2 → 0`). The remaining 3 misses (`#5`, `#15`, `#29`) all ask for Biryani in Pune or Delhi, where `data/dishes.json` genuinely has zero Biryani dishes.

---

## 5. Trade-offs & What I Would Do Next

- **Trade-offs accepted:** In-memory circuit breakers and Open-Meteo caches reset per serverless cold start; Web Speech API works on Chrome/Edge while Firefox users fall back cleanly to typing; `EMAIL_TAKEN` on signup prioritizes form usability over preventing email enumeration.
- **What I would build next:** Move the Open-Meteo cache and provider circuit breaker state into Upstash Redis for multi-instance consistency, store user delivery areas accurately via pin-code geocoding, and add scheduled CI nightly eval smoke runs against live deployments.
