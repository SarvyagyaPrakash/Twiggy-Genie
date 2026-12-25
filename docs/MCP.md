# Twiggy Genie MCP Server

Endpoint: `https://twiggy-genie-sooty.vercel.app/mcp` (trailing `/mcp/` also works without redirect).

Authentication is `Authorization: Bearer <token>` only. Browser cookies are ignored on `/mcp`.

---

## Confirmation Flow

```mermaid
sequenceDiagram
  participant Client as AI Client (Claude / Cursor / Inspector)
  participant MCP as /mcp (Bearer Auth + 12 Tools)
  participant Svc as Part 1 Services + Safety Engine
  participant DB as Neon Postgres

  Client->>MCP: get_profile / search_restaurants / get_menu
  MCP->>Svc: getProfile / searchRestaurants / getRestaurantMenu
  Svc-->>MCP: Safe dishes only (no restaurant description)
  Client->>MCP: add_to_cart(dish_id, quantity)
  MCP->>Svc: addCartItem
  alt Blocked by allergen, diet, closed, or city
    Svc-->>MCP: AppError + up to 3 safe alternatives
    MCP-->>Client: isError: true { code, message, details, how_to_fix }
  else Safe
    Svc->>DB: Save cart line
    MCP-->>Client: Updated cart
  end
  Client->>MCP: preview_order()
  MCP->>Svc: previewOrder
  Svc->>DB: Store SHA-256 cart_hash + confirmation_id (10m TTL)
  MCP-->>Client: Summary + confirmation_id + next_step ("ask user first")
  Client->>MCP: place_order(confirmation_id) [after explicit user yes]
  MCP->>Svc: placeOrder (FOR UPDATE lock + cart_hash + used_at check)
  Svc->>DB: Create order snapshots & clear cart
  MCP-->>Client: Order { order_id, status: "PLACED", total, eta_minutes }
```

---

## Getting a Token

### Option A: Automated eval / test token (`curl`)

```bash
curl -sS -X POST https://twiggy-genie-sooty.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":600}'
```

Export the returned token in your shell:

```bash
export TWIGGY_TOKEN="<token-from-response>"
```

### Option B: Personal token from the website

1. Sign in at `https://twiggy-genie-sooty.vercel.app/login`.
2. Open `/connect`, enter a label (up to 5 active tokens), and copy the token once shown.

---

## Client Setup

### MCP Inspector

- Transport: **Streamable HTTP**
- URL: `https://twiggy-genie-sooty.vercel.app/mcp`
- Header: `Authorization: Bearer $TWIGGY_TOKEN`

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-sooty.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer ${env:TWIGGY_TOKEN}"
      }
    }
  }
}
```

### Claude Desktop (via `mcp-remote`)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://twiggy-genie-sooty.vercel.app/mcp",
        "--header",
        "Authorization: Bearer ${TWIGGY_TOKEN}"
      ]
    }
  }
}
```

### Claude Code

```bash
claude mcp add --transport http twiggy-genie https://twiggy-genie-sooty.vercel.app/mcp \
  --header "Authorization: Bearer $TWIGGY_TOKEN"
```

---

## Tool Reference (12 Tools)

All errors return `isError: true` with `{ code, message, details, how_to_fix }`.

### 1. `get_profile`

- **Purpose:** Read the signed-in user's city, address, diet, allergens, and `default_budget`.
- **Input:** `{}`
- **Output:** `{ user_id, name, city, address_line, lat, lng, diet, allergens, default_budget, updated_at }`
- **Errors:** `PROFILE_NOT_FOUND`, `UNAUTHORIZED`
- **Example:** `tools/call` `name: "get_profile"`, `arguments: {}`

### 2. `search_restaurants`

- **Purpose:** Search open restaurants in the user's city (or requested `city`) and return up to 3 safe dishes per restaurant (never includes `description`).
- **Input:** `{ city?, cuisine?, query?, diet?, max_price?, min_rating?, max_eta?, min_spice? (1-5), exclude_allergens?, limit? (default 8, max 15) }`
- **Output:** `{ city, eta_estimated, hint?, restaurants: [{ restaurant_id, name, city, cuisine, rating, is_open, eta_minutes, dishes }] }`
- **Errors:** `NOT_IN_YOUR_CITY`, `UNKNOWN_ALLERGEN`
- **Example:** `{ "min_spice": 3, "max_price": 300, "max_eta": 45, "limit": 5 }`

### 3. `get_menu`

- **Purpose:** List all 25 dishes at one restaurant with `safe` and `reasons` per dish.
- **Input:** `{ restaurant_id }` (aliases: `restaurantId`, `id`)
- **Output:** `{ restaurant, dishes: [{ dish_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating, eta_minutes, safe, reasons }] }`
- **Errors:** `RESTAURANT_NOT_FOUND`
- **Example:** `{ "restaurant_id": "R001" }`

### 4. `view_cart`

- **Purpose:** Inspect the current cart, line totals, total, ETA, and live `safe` status per line.
- **Input:** `{}`
- **Output:** `{ cart_id, restaurant, items, total, eta_minutes, eta_estimated }`
- **Errors:** `PROFILE_NOT_FOUND`
- **Example:** `{}`

### 5. `add_to_cart`

- **Purpose:** Add a dish after checking open status, city match, diet, and allergens. Returns up to 3 safe `alternatives` in `details.alternatives` when blocked by allergen/diet.
- **Input:** `{ dish_id, quantity? (1-50, default 1), eater_id?, replace? }` (aliases: `dishId`, `qty`)
- **Output:** Same shape as `view_cart`
- **Errors:** `DISH_NOT_FOUND`, `RESTAURANT_CLOSED`, `NOT_IN_YOUR_CITY`, `ALLERGEN_CONFLICT`, `DIET_MISMATCH`, `CART_OTHER_RESTAURANT`, `QUANTITY_EXCEEDED`
- **Example:** `{ "dish_id": "D0001", "quantity": 1 }`

### 6. `update_cart_item`

- **Purpose:** Set a cart dish's quantity (`0` removes it).
- **Input:** `{ dish_id, quantity (0-50) }` (aliases: `dishId`, `item_id`, `qty`)
- **Output:** Same shape as `view_cart`
- **Errors:** `CART_ITEM_NOT_FOUND`, `RESTAURANT_CLOSED`, `ALLERGEN_CONFLICT`, `DIET_MISMATCH`
- **Example:** `{ "dish_id": "D0001", "quantity": 2 }`

### 7. `remove_from_cart`

- **Purpose:** Remove a dish from the cart.
- **Input:** `{ dish_id }` (aliases: `dishId`, `item_id`)
- **Output:** Same shape as `view_cart`
- **Errors:** `CART_ITEM_NOT_FOUND`
- **Example:** `{ "dish_id": "D0001" }`

### 8. `clear_cart`

- **Purpose:** Remove all items from the cart.
- **Input:** `{}`
- **Output:** Same shape as `view_cart`
- **Errors:** `PROFILE_NOT_FOUND`
- **Example:** `{}`

### 9. `preview_order`

- **Purpose:** Run all safety, budget, and ETA checks and issue a 10-minute `confirmation_id`.
- **Input:** `{ max_total?, max_eta?, acknowledge_over_budget?, acknowledge_high_value? }`
- **Output:** `{ confirmation_id, expires_at, restaurant, items, total, eta_minutes, eta_estimated, address_snapshot, safety_receipt, warnings, next_step }`
- **Errors:** `EMPTY_CART`, `RESTAURANT_CLOSED`, `NOT_IN_YOUR_CITY`, `ALLERGEN_CONFLICT`, `DIET_MISMATCH`, `OVER_MAX_TOTAL`, `OVER_MAX_ETA`, `NEEDS_ACK_OVER_BUDGET`, `NEEDS_ACK_HIGH_VALUE`
- **Example:** `{ "max_total": 600, "max_eta": 45 }`

### 10. `place_order`

- **Purpose:** Place the order after `preview_order` and explicit human confirmation (`destructiveHint: true`).
- **Input:** `{ confirmation_id }` (alias: `confirmationId`)
- **Output:** `{ order_id, restaurant_id, restaurant_name, restaurant_city, status, total, eta_minutes, placed_at, items }`
- **Errors:** `EMPTY_CART`, `CONFIRMATION_NOT_FOUND`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_ALREADY_USED` (includes `details.order_id`), `CART_CHANGED`
- **Example:** `{ "confirmation_id": "<id-from-preview>" }`

### 11. `track_order`

- **Purpose:** Check order status, remaining ETA minutes, events, and next status.
- **Input:** `{ order_id? }` (omitting returns the latest order; aliases: `orderId`, `id`)
- **Output:** `{ order_id, restaurant_id, restaurant_name, status, eta_minutes, eta_left_minutes, next_status, placed_at, cancelled_at, events }`
- **Errors:** `ORDER_NOT_FOUND`
- **Example:** `{}`

### 12. `cancel_order`

- **Purpose:** Cancel an order while status is `PLACED` or `ACCEPTED` (`destructiveHint: true`).
- **Input:** `{ order_id }` (aliases: `orderId`, `id`)
- **Output:** `{ order_id, status, cancelled_at, events }`
- **Errors:** `ORDER_NOT_FOUND`, `CANNOT_CANCEL`
- **Example:** `{ "order_id": "<uuid>" }`

---

## Web App Integration & Schema Notes (v1.0.0)

- **Server version:** `1.0.0` (published in MCP `initialize` `serverInfo`).
- **Genie self-call (`gi_` internal token):** The `/genie` assistant talks to `/mcp` through `@ai-sdk/mcp` using a short-lived (`300s`) HMAC-signed internal Bearer token (`gi_`) scoped strictly to `/mcp`.
- **Portable schemas (no nullable arrays):** Every tool's `inputSchema` and `outputSchema` avoids `["type", "null"]` type arrays (using optional fields instead) so Gemini function declarations and MCP Inspector v2.20 load all 12 tools with zero schema warnings.
- **Boundary between `/mcp` and local Genie tools:** External MCP clients see strictly the 12 core SafeTable tools above. Assistant-specific helpers (`recall_usual`, `get_suggestions`, `start_table`, `table_status`) run locally inside the Genie server turn while still calling the exact same `src/server/services/*` functions.
