# Twiggy Genie — 1-Page Walkthrough Sheet

## 60-Second Explanation

- **What it is:** Twiggy Genie is a food-ordering app across 6 Indian cities (120 restaurants, 3,000 dishes) that works three ways on the same backend: a chat web app (`/genie`), an MCP server for AI clients (`/mcp` with 12 tools), and a REST API (`/api/*`).
- **The one safety idea:** The AI can search and suggest food, but it never decides what is safe and never places an order on its own. Plain TypeScript and Postgres transactions check every diet rule, allergy, and budget limit, and lock every order behind a one-time confirmation receipt.
- **How a food order flows:** You ask in English, Hinglish, or voice ("spicy veg under ₹300, no peanuts"). Genie searches safe dishes through `/mcp`, adds a match to your cart (blocking anything over your budget), and shows a preview card with a safety receipt and a `confirmation_id`. Nothing is ordered until you click **Confirm order** or reply `"yes"` / `"haan kar do"`.

### 3-Sentence Version

Twiggy Genie lets you order food in plain English, Hinglish, or voice while server code checks your diet, allergies, and budget on every dish. The chat app calls our own 12-tool MCP server over HTTP and locks every order behind a one-time confirmation receipt so the AI can never place an order without your yes. It runs on free-tier Gemini, Groq, and OpenRouter models with a zero-LLM Quick Order backup, live SSE tracking, weather picks, and group table links.

### Everyday Comparison for `confirmation_id`

Think of `confirmation_id` like a **one-time paper receipt stamped with the exact cart you were shown**. At the counter, the cashier checks the stamp and tears the receipt so it can never be reused. If you swap a dish, change a quantity, or tighten your allergy or budget settings after seeing the preview, the old receipt stops working and you must get a fresh preview first.

---

## What I Built, in 3 Lines (510 characters)

> Twiggy Genie is a food-ordering web app, 12-tool MCP server, and REST API across 6 Indian cities (120 restaurants, 3,000 dishes). Instead of trusting AI prompts, TypeScript and Postgres transactions enforce diets, 7 allergens, per-write budget limits, and a one-time confirmation receipt before any order is placed, with free-tier Gemini/Groq/OpenRouter failover, Quick Order backup, Hinglish, Groq Whisper voice, SSE tracking, and Group Tables. Next, I would move circuit breakers and weather caches to Redis.

---

## 5 Design Decisions

1. **Code checks safety; the AI only proposes:** Diet (`veg`, `jain`, `eggetarian`, `nonveg`), 7 allergens (`+` synonyms), budget/ETA limits, city checks, and open hours live in `src/server/safety/` and `src/server/genie/guards.ts`. Even a prompt-injected model cannot add peanuts or an over-budget item to the cart.
2. **Genie calls our own `/mcp` endpoint:** The chat server uses `@ai-sdk/mcp` with a 5-minute `gi_` internal token (accepted only by `/mcp`) so the web chat and external AI apps (Claude Desktop, Cursor, Inspector) run the exact same schemas, guards, and argument-free logs.
3. **Small prompts and state-aware tools:** On Turn 1 with an empty cart, the model sees 4 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`), compacted dish results (`4×2` search, top 10 safe dishes for menus), and the last 6 messages. Simple greetings, empty-cart edits, confirmations (`"yes"`, `"haan kar do"`), and cancellations (`"nahi rehne do"`) run in TypeScript with `0` model tokens.
4. **Free-tier failover + `503 GENIE_BUSY` Quick Order backup:** `runWithProviderFailover()` skips models whose TPM cap is smaller than the prompt, distinguishes `413`/`429` from `5xx`, and returns `503 GENIE_BUSY` (`quick_order: true`) to open the zero-LLM **Quick Order** form when providers are exhausted.
5. **Group Tables without guest accounts:** A host shares a 32-byte link (`/t/<token>`, stored hashed, 24h expiry). Guests authenticate with `HttpOnly` per-table cookies protected by `Origin` checks, can only edit their own items, and trigger a full table safety re-check whenever anyone's allergies change.

---

## How Genie Decides "Ask" vs. "Act"

1. **Fast checks first (`fast-paths.ts`):** Plain `"no"` / `"nahi rehne do"` clears any pending preview. Short vague messages (`"something nice"`, `<= 5` words with no food/price/edit/quantity words) or edits on an empty cart ask one clarifying question (`0` model calls). A confirmation with an edit (`"yes but make it three"`, `"haan but teen kar do"`) clears the pending preview and goes to the model.
2. **Normal order:** Concrete food requests run `search_restaurants` → `add_to_cart` → `preview_order` and stop to show the preview card.
3. **Confirm before placing:** `place_order` is hidden from the model until you click **Confirm order** or send a plain `"yes"`. Orders above ₹2,000 or over your default budget require a second explicit yes first.

---

## Real Eval Failures I Found & Fixed

- **Step 6 (`8/13` → `12/13`):** Exposing all tools upfront and calling `view_cart` after `add_to_cart` burned ~14k prompt tokens/call (`p95 = 17` tools, `6` failovers). Pruning Turn-1 tools to 4 and dropping `view_cart` cut avg tools `4.46 → 2.46`, cut Turn-1 prompt tokens by 46%, and dropped failovers to `0`.
- **Step 12 (`34/40`, `2` violations → `37/40 = 92.5%`, `0` violations):** The 40-intent run caught 2 budget breaches (`#13` and `#35`) when profiles had no `default_budget`. Extracting inline caps and clamping `search_restaurants.max_price` / `preview_order.max_total` dropped violations to `0`. The remaining 3 misses (`#5`, `#15`, `#29`) ask for Biryani in Pune or Delhi, where `data/dishes.json` has `0` Biryani dishes.
- **Part 3 Live Audit & Final Fix Round:** An 8-intent live subset showed `5/8` pass, `1` violation (`#13` `"a dessert under 150"` added a ₹400 dessert that `preview_order` refused, leaving ₹400 in the cart), `#35` hitting `INTERNAL_ERROR` after 5 failovers at ~10,910 prompt tokens/call, and `#8` using 17 tool calls. We compacted tool results and history (`6,879 → 5,589` tokens on a 4-step mock order, avg `1,720 → 1,397`), capped turns at `8` tool calls, added TPM pre-skipping and `503 GENIE_BUSY`, enforced `checkProjectedCartLimits()` (`OVER_LIMIT` + 3 alternatives) before `add_to_cart`/`update_cart_item`, fixed mid-preview `"yes but make it three"`, added DB rate limits to `/api/try`, tightened `GENIE_MOCK_LLM` refusal, and added `Origin` checks to guest table writes.

---

## Trade-offs & What I Would Do Next

- **Trade-offs:** In-memory circuit breakers and Open-Meteo caches reset per serverless instance; Groq Whisper (`100` RPD) falls back to browser Web Speech (Chrome/Edge) and typing; `EMAIL_TAKEN` on signup favors clear form errors over hiding existing emails.
- **Next:** Move circuit breakers and weather caches to Redis, add pin-code geocoding for user addresses, and run nightly evals against live deployments in CI.
