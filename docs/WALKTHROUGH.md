# Twiggy Genie — 1-Page Walkthrough Sheet

## 60-Second Explanation

- **What it is:** Twiggy Genie is a food-ordering app across 6 Indian cities (120 restaurants, 3,000 dishes) that works three ways on the same backend: a chat web app (`/genie`), a remote MCP server (`/mcp` with 12 tools), and a REST API (`/api/*`).
- **The one safety idea:** The AI can search and suggest food, but it never decides what is safe and never places an order on its own. Every diet rule, allergen check, budget cap, and final order lock runs in plain TypeScript and Postgres transactions.
- **How a food order flows:** You ask in English, Hinglish, or voice ("spicy veg under ₹300, no peanuts"). Genie calls `/mcp` to search safe dishes, adds the best match to your cart, and shows a preview card with a safety receipt and a `confirmation_id`. Nothing is ordered until you click **Confirm order** or reply `"yes"` / `"haan kar do"`.

### 3-Sentence Version

Twiggy Genie lets you order food naturally in English, Hinglish, or voice while server code enforces your diet, allergies, and budget on every dish. The chat app calls our own 12-tool MCP server over HTTP and locks every order behind a one-time preview confirmation so the AI can never buy anything without your yes. It runs on free-tier Gemini, Groq, and OpenRouter models with a zero-LLM Quick Order fallback, live SSE tracking, weather picks, and group table links.

### Everyday Comparison for `confirmation_id`

Think of `confirmation_id` like a **one-time paper receipt stamped with your exact basket total and allergy check**. At the counter, the cashier checks the stamp and tears the receipt so it cannot be used twice. If you swap even one dish or change your allergy list after getting the receipt, the stamp no longer matches and you have to get a new preview first.

---

## 3-Line Submission Text (516 characters)

> Twiggy Genie is a SafeTable food-ordering web app, 12-tool MCP server, and REST API across 6 Indian cities (120 restaurants, 3,000 dishes). Instead of trusting prompts, deterministic TypeScript and Postgres transactions enforce diets, 7 allergens, budget caps, and a one-time confirmation lock before any order is placed, with free-tier Gemini/Groq/OpenRouter failover, Quick Order fallback, Hinglish, Groq Whisper voice, SSE tracking, and Group Table links. Next, I would move circuit breakers and weather caches to Redis and add pin-code geocoding.

---

## 5 Design Decisions

1. **Code checks safety; the AI only proposes:** Diet (`veg`, `jain`, `eggetarian`, `nonveg`), 7 allergens (`+` synonyms), budget caps, city checks, and open hours live in `src/server/safety/` and run inside Postgres transactions. Even a prompt-injected model cannot add peanuts to a peanut-allergic user's cart.
2. **Genie calls our own `/mcp` endpoint:** The chat server uses `@ai-sdk/mcp` with a 5-minute `gi_` internal token (accepted only by `/mcp`) so the web chat and external AI apps (Claude Desktop, Cursor, Inspector) run the exact same schemas, guards, and argument-free logs.
3. **Show only the tools needed right now:** On Turn 1 with an empty cart, the model sees 4 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`). Simple greetings, empty-cart edits, confirmations (`"yes"`, `"haan kar do"`), cancellations (`"nahi rehne do"`), and inline caps (`under 150`) run in TypeScript with 0 model tokens.
4. **Free-tier failover + Quick Order backup:** `runWithProviderFailover()` steps through Google Gemini, Groq, and OpenRouter with a circuit breaker, while `llm_daily_usage` enforces a `500k`/day cap that opens the zero-LLM **Quick Order** form when exhausted.
5. **Group Tables without guest accounts:** A host shares a 32-byte link (`/t/<token>`, stored hashed, 24h expiry). Guests join via `HttpOnly` per-table cookies, can only edit their own items, and trigger a full table safety re-check whenever anyone's allergies change.

---

## How Genie Decides "Ask" vs. "Act"

1. **Fast checks first (`fast-paths.ts`):** Plain `"no"` / `"nahi rehne do"` clears any pending preview. Short vague messages (`"something nice"`, `<= 5` words with no food/price words) or edits on an empty cart ask one clarifying question with quick-reply chips (`0` model calls).
2. **Normal order:** Concrete food requests run `search_restaurants` → `add_to_cart` → `preview_order` and stop to show the preview card.
3. **Confirm before placing:** `place_order` is hidden from the model until you click **Confirm order** or send a plain `"yes"`. Orders above ₹2,000 or over your default budget require a second explicit yes first.

---

## Real Eval Failures I Found & Fixed

- **Step 6 (`8/13 = 61.5%` → `12/13 = 92.3%`):** My first prompt exposed all tools upfront and told Genie to call `view_cart` after `add_to_cart`, burning ~14k prompt tokens/call (`p95 = 17` tools, `6` failovers). Cutting Turn-1 tools to 4 and dropping the extra `view_cart` call cut avg tools `4.46 → 2.46`, cut Turn-1 prompt tokens by **46%**, and dropped failovers to `0`. Adding multi-word keyword fallback in `catalog.ts` fixed multi-word queries while showing an honest catalog gap: Pune has `0` Biryani dishes.
- **Step 12 (`34/40`, `2` violations → `37/40 = 92.5%`, `0` violations):** The full 40-intent run caught 2 budget breaches (`#13` `"dessert under 150"` hit `₹200`; `#35` `"dinner under 350"` hit `₹1028`) when profiles had no `default_budget` and the model skipped `max_total`. Extracting inline rupee caps in `extractMaxBudgetCap()` and clamping `max_price` / `max_total` in `guards.ts` brought violations to `0`. The remaining 3 misses (`#5`, `#15`, `#29`) all ask for Biryani in Pune or Delhi, where `data/dishes.json` has zero Biryani dishes.

---

## Trade-offs & What I Would Do Next

- **Trade-offs:** In-memory circuit breakers and Open-Meteo caches reset per serverless instance; Groq Whisper (`100` RPD) falls back to browser Web Speech (Chrome/Edge) and typing; `EMAIL_TAKEN` on signup favors clear form errors over hiding existing emails.
- **Next:** Move circuit breakers and weather caches to Redis, add pin-code geocoding for user addresses, and run nightly evals against live deployments in CI.
