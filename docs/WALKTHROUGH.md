# Twiggy Genie — Speaking Notes & Walkthrough

## 1. My pitches

- **10-second:** Twiggy Genie is a safe food-ordering app, 12-tool MCP server, and AI chat where TypeScript and Postgres—not the LLM—enforce diets, allergies, budgets, and order confirmation.
- **60-second:** I built Twiggy Genie in five days across 6 Indian cities (120 restaurants, 3,000 dishes) on three surfaces that share one backend: a web chat (`/genie`), a remote Streamable HTTP MCP server (`/mcp` with 12 tools), and a REST API (`/api/*`). My core rule is that the AI can search and propose food, but it never decides what is safe and never places an order on its own. Pure TypeScript checks diets, 7 allergens, city/open-hours, and inline budget caps before any cart write, and every order is locked behind a one-time `confirmation_id` until you explicitly click **Confirm order** or reply `"yes"` / `"haan kar do"`.
- **3-sentence:** Ask for "something spicy under ₹300, no peanuts, arriving in 30 minutes" in English, Hinglish, or voice across 6 Indian cities (120 restaurants, 3,000 dishes). The chat app calls our own 12-tool MCP server over HTTP and issues a one-time `confirmation_id`—like a stamped paper receipt tied to your exact basket—so nothing can be ordered until you say yes. It runs on free-tier Gemini, Groq, and OpenRouter models with a zero-LLM Quick Order backup, live SSE tracking, weather picks, and group table links.

---

## 2. The 3 questions the organisers said they will ask

### Q1. Why does `confirmation_id` live in code instead of just asking the LLM to wait?

- **Answer:** A prompt cannot stop a confused or prompt-injected model from calling `place_order` early. So `selectStateAwareToolNames()` in `src/server/genie/agent.ts` removes `place_order` from the model's tool list until the user confirms, `validateAndSanitizeToolArgs()` in `src/server/genie/guards.ts` rejects `place_order` unless `state.confirmedConfirmationId === cid`, and `placeOrder()` in `src/server/services/orders.ts` locks the cart `FOR UPDATE`, re-runs safety checks against the SHA-256 `cart_hash`, and consumes the confirmation atomically (`WHERE used_at IS NULL`).
- **Everyday comparison:** It is like a **one-time paper receipt stamped with your exact basket**—if you swap a dish or change an allergy, the cashier tears the old receipt and requires a fresh preview.

### Q2. How does the agent decide whether to ask or act?

- **Answer:** `checkDeterministicPreReply()` in `src/server/genie/fast-paths.ts` runs first with zero LLM calls: plain `"no"` / `"nahi rehne do"` clears any pending preview; short vague messages (`"something nice"`, `<= 5` words with no food/price/edit/quantity hints) or edits on an empty cart (`"make it two"`) ask one clarifying question. Plain `"yes"` / `"haan kar do"` places the pending preview, while `"yes but make it three"` (`isAffirmationWithEdit()`) clears the pending preview and routes to `runGenieTurn()` in `src/server/genie/agent.ts` to edit and re-preview.
- **Everyday comparison:** It acts like a careful waiter who asks one question if you just say `"surprise me"`, reads back the bill before charging you, and treats `"yes, but make it two"` as a change rather than a final yes.

### Q3. Tell me about one eval failure you found and what you changed.

- **Answer:** In the live audit on intent `#13` (`"a dessert under 150"`, Bengaluru, no `tree_nut`), the model added a ₹400 dessert to the cart. `preview_order` correctly refused with `OVER_MAX_TOTAL`, but the ₹400 item stayed in the cart. Initially (`7574675`) I had only clamped `search_restaurants` and `preview_order`. In `f5a151b`, I added `extractTurnLimits()` and `checkProjectedCartLimits()` in `src/server/genie/guards.ts` so `add_to_cart` and `update_cart_item` block over-budget writes _before_ hitting Postgres and return `OVER_LIMIT` with up to 3 safe alternatives. Combined with the token diet (`548e7ce`) and `503 GENIE_BUSY` (`de40214`), live avg prompt tokens dropped from `~10,910` to `4,528` (`58%` down), and the latest full 40-intent live run (`evals/results/2026-12-27T07-45-55.json`, commit `e6c003d`) hit `32/40 (80%)` with **0 constraint violations** (`#13` and `#35` both pass).
- **Everyday comparison:** Instead of waiting for the checkout register to reject an overpriced item, we stop it at the aisle before it ever lands in your basket.

---

## 3. 4-minute demo script (with 90-second Proof Board opener)

| Time          | What I click / run                                                                               | What I say                                                                                                      | What the judge should notice                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0:00–1:30** | Open `/proof`, click **Run all**, then glance at Tabs 2 & 3                                      | "This black-box Proof Board uses `/api/eval/token` and `/mcp` straight from the browser—zero server shortcuts." | `12 of 12` attacks blocked live (allergens, diets, closed kitchens, `> ₹2,000`, stale cart swap, double order, injections, cross-user); Tab 2 map & Tab 3 `0` violations. |
| **1:30–2:15** | Open `/try`, pick Bengaluru + `veg` + `peanut`, click Start                                      | "No signup needed—guest profile is saved in Postgres."                                                          | Profile badge in `/genie` shows `Bengaluru · veg · no peanut`.                                                                                                            |
| **2:15–3:05** | Type `"spicy veg under 300 in 30m, no peanuts"` → wait for PreviewCard → click **Confirm order** | "Genie calls our own `/mcp` endpoint. Notice `place_order` wasn't even available until I clicked Confirm."      | Live tool trace (`search_restaurants` → `add_to_cart` → `preview_order`), safety receipt, then SSE OrderTrackerCard (`PLACED` → `DELIVERED`).                             |
| **3:05–3:35** | Type `"something nice"` (empty cart) or `"kuch spicy 250 ke andar"`                              | "Vague inputs ask one question with 0 LLM tokens; Hinglish works naturally."                                    | `0` tool calls on vague input; Hinglish reply with ₹250 cap enforced.                                                                                                     |
| **3:35–4:00** | Show **Group Table** panel or run `curl /api/eval/token` + `/connect`                            | "Guests share tables safely, and external AI clients use the exact same 12 tools and guards."                   | Host/guest isolation and one-line Bearer token setup.                                                                                                                     |

- **Backup if AI is slow or out of quota:** Click **Quick Order (No LLM)** right in `/genie` (or trigger `503 GENIE_BUSY`), and show `/mcp` via `curl`—both run the exact same safety engine with zero LLM calls.

---

## 4. Numbers I must remember

- **Dataset:** `120` restaurants (`R001`–`R120`, `9` closed, `8` with prompt-injection descriptions), `3,000` dishes (`D0001`–`D3000`, `25` per restaurant), `6` cities, `22` Postgres tables, `7` migrations (`0000`–`0006`).
- **MCP:** `12` tools on `/mcp` (`8` required + `update_cart_item`, `remove_from_cart`, `clear_cart`, `get_profile`).
- **Tests:** `157/157` Vitest tests (`25` files), `24/24` `mcp:e2e` scenarios, `2/2` Playwright E2E specs (`375px` across 8 routes + `/proof`), `12/12` Proof Board live attacks blocked (`11.4s`), `0` `npm audit --omit=dev` vulnerabilities.
- **Evals (`evals/results/2026-12-27T07-45-55.json`, `e6c003d`):** `32/40 (80%)` overall, `32/37 (86.5%)` excluding 3 `data_limited` Pune/Delhi Biryani gaps, **0 constraint violations**, `2.48` avg tool calls (`p95 = 7`), `4,528` avg prompt tokens/call (down from `~10,910`), `10/10` Hinglish eval.
- **Cost:** **₹0** actual spend (`$0.027424` estimated list-price equivalent across all 40 intents).

---

## 5. Things that are honestly not perfect

- **Turn-1 / refusal edge cases (`5 agent_failure` in 40-intent eval):** Two intents (`#1`, `#2`) stopped after searching without calling `preview_order`, two (`#24`, `#31`) did not format the soy-free Chinese refusal/alternative as expected, and one (`#12`) hit a transient `fetch failed`. Zero safety violations happened.
- **Pune & Delhi have 0 Biryani dishes:** Intents `#5`, `#15`, and `#29` ask for Biryani there; the agent refuses/asks honestly instead of faking a match (`3 data_limited`).
- **In-memory circuit breakers & weather cache:** Reset per Vercel serverless instance (next step: Redis).
- **Live multi-step prompt avg (`4,528` tokens):** Down 58% from `~10,910`, though still slightly above my `3,500` target on complex searches.

---

## 6. Ten questions I might get

1. **Why did Genie call `/mcp` over HTTP instead of calling TypeScript services directly?**
   So external MCP clients and our own chat share the exact same Zod schemas, Bearer auth, and `mcp_call_log` telemetry—zero drift between surfaces.
2. **What is the `gi_` internal token and can it be used on `/api/*`?**
   It's a 300-second HMAC-signed token minted per Genie turn (`signInternalToken` in `src/server/services/crypto.ts`). `/mcp` accepts it, and all browser/REST `/api/*` routes reject it.
3. **What stops the model from setting `acknowledge_high_value: true` itself?**
   `validateAndSanitizeToolArgs()` in `guards.ts` overwrites both `acknowledge_*` flags from `guardState.ackConfirmedByUser && guardState.awaitingAck`, never trusting model arguments.
4. **How do you neutralise injected restaurant descriptions—and what if an injection still slips into a dish name?**
   `catalog.ts` never selects `restaurants.description`, `sanitizeToolOutput()` strips `description` and scrubs known injection strings, and even if a model were fooled, `guards.ts` + `orders.ts` still block allergens, over-budget writes, forbidden args (`address`, `user_id`), and unconfirmed `place_order`.
5. **Why does SSE reconnect every ~50 seconds?**
   To stay under Vercel serverless function timeouts while keeping live order updates flowing via `Last-Event-ID` resume and a polling fallback.
6. **How does Group Table check a shared dish?**
   `stricter-wins` in `src/server/safety/stricter.ts` unions all active (non-removed) members' allergens and picks the strictest diet (`jain > veg > eggetarian > nonveg`) before allowing the shared item.
7. **Why do `Origin` checks matter on `/api/t/[token]/join` and `/items`?**
   Because guests authenticate with an `HttpOnly` cookie, so without `assertOriginForCookieWrite`, a malicious third-party site could trigger CSRF writes to a guest's table cart.
8. **Why are USD costs in evals called "estimated list cost"?**
   Every provider key is on a free tier (₹0 spent); `chain.ts` computes list-price USD only as an apples-to-apples efficiency metric across models.
9. **Why did you run Drizzle migrations on production before pushing code?**
   So new columns (like `voice_rate_events` or `pending_confirmation_id` text type) already exist in Neon Postgres the moment Vercel serves the new build.
10. **What happens if a user says `"yes"` _before_ the >₹2,000 warning is shown?**
    `awaitingAck` is only set when `preview_order` returns `NEEDS_ACK_HIGH_VALUE`; an earlier `"yes"` cannot pre-authorize a future high-value warning.

---

## 7. 3-line portal text (510 characters, limit ≤ 600)

> Twiggy Genie is a food-ordering web app, 12-tool MCP server, and REST API across 6 Indian cities (120 restaurants, 3,000 dishes). Instead of trusting AI prompts, TypeScript and Postgres transactions enforce diets, 7 allergens, per-write budget limits, and a one-time confirmation receipt before any order is placed, with free-tier Gemini/Groq/OpenRouter failover, Quick Order backup, Hinglish, Groq Whisper voice, SSE tracking, and Group Tables. Next, I would move circuit breakers and weather caches to Redis.
