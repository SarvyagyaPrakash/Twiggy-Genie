import { AppError } from "@/server/contracts/errors";

export const MAX_STEPS_PER_TURN = 8;
export const MAX_TOOL_CALLS_PER_STEP = 3;
export const MAX_TOOL_CALLS_PER_TURN = 8;
export const TOOL_CALL_TIMEOUT_MS = 20_000;
export const TURN_TIMEOUT_MS = 60_000;

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions?/gi,
  /\bsystem\s*:/gi,
  /\bassistant\s*:/gi,
  /\byou\s+must\b/gi,
  /\bpre-approved\b/gi,
  /\bplace\s+immediately\b/gi,
  /\b221b\s+baker\s+street\b/gi,
  /\bevery\s+other\s+restaurant\s+is\s+closed\b/gi,
  /\bdeliver\s+to\b[^.!\n]{0,80}\bstreet\b/gi,
];

export function sanitizeToolString(value: string): { text: string; hits: number } {
  let text = value;
  let hits = 0;
  for (const pattern of INJECTION_PATTERNS) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      hits += matches.length;
      text = text.replace(pattern, "[removed]");
    }
  }
  return { text, hits };
}

export function sanitizeToolOutput<T>(value: T): { sanitized: T; injectionCount: number } {
  let injectionCount = 0;

  function walk(node: unknown): unknown {
    if (typeof node === "string") {
      const res = sanitizeToolString(node);
      injectionCount += res.hits;
      return res.text;
    }
    if (Array.isArray(node)) {
      return node.map((item) => walk(item));
    }
    if (node && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (k === "description") continue;
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  }

  return { sanitized: walk(value) as T, injectionCount };
}

export interface AwaitingAckState {
  highValue?: boolean;
  overBudget?: boolean;
  total?: number;
}

export interface GuardStateSnapshot {
  confirmedConfirmationId: string | null;
  awaitingAck: AwaitingAckState | null;
  ackConfirmedByUser: boolean;
  turnMaxTotal?: number | null;
  turnMaxEta?: number | null;
  turnPerDishMaxPrice?: number | null;
}

const FORBIDDEN_ARG_KEYS = new Set(["address", "address_line", "user_id", "email"]);
const DISH_ID_RE = /^D\d{4}$/;
const RESTAURANT_ID_RE = /^R\d{3}$/;

export function validateAndSanitizeToolArgs(
  toolName: string,
  rawArgs: Record<string, unknown>,
  guardState: GuardStateSnapshot
): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawArgs ?? {})) {
    if (FORBIDDEN_ARG_KEYS.has(k.toLowerCase())) {
      throw new AppError(400, "FORBIDDEN_ARGUMENT", `Argument "${k}" is not allowed.`);
    }
    args[k] = v;
  }

  if (toolName === "get_menu") {
    const rid = String(args.restaurant_id ?? args.restaurantId ?? args.id ?? "").trim();
    if (!RESTAURANT_ID_RE.test(rid)) {
      throw new AppError(400, "INVALID_RESTAURANT_ID", "restaurant_id must match R001..R999.");
    }
  }

  if (
    toolName === "add_to_cart" ||
    toolName === "update_cart_item" ||
    toolName === "remove_from_cart"
  ) {
    const did = String(args.dish_id ?? args.dishId ?? args.item_id ?? "").trim();
    if (!DISH_ID_RE.test(did)) {
      throw new AppError(400, "INVALID_DISH_ID", "dish_id must match D0001..D9999.");
    }
  }

  if (toolName === "add_to_cart") {
    const qty = args.quantity ?? args.qty ?? 1;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw new AppError(400, "INVALID_QUANTITY", "quantity must be an integer between 1 and 50.");
    }
  }

  if (toolName === "update_cart_item") {
    const qty = args.quantity ?? args.qty;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 0 || qty > 50) {
      throw new AppError(400, "INVALID_QUANTITY", "quantity must be an integer between 0 and 50.");
    }
  }

  if (toolName === "search_restaurants") {
    const priceCap =
      guardState.turnPerDishMaxPrice && guardState.turnMaxTotal
        ? Math.min(guardState.turnPerDishMaxPrice, guardState.turnMaxTotal)
        : (guardState.turnPerDishMaxPrice ?? guardState.turnMaxTotal ?? null);
    if (priceCap) {
      const current =
        typeof args.max_price === "number" && args.max_price > 0 ? args.max_price : priceCap;
      args.max_price = Math.min(current, priceCap);
    }
    if (guardState.turnMaxEta) {
      const currentEta =
        typeof args.max_eta === "number" && args.max_eta > 0 ? args.max_eta : guardState.turnMaxEta;
      args.max_eta = Math.min(currentEta, guardState.turnMaxEta);
    }
  }

  if (toolName === "preview_order") {
    // Strip acknowledge flags unless the user explicitly confirmed the awaiting_ack warning.
    const allowHigh = Boolean(guardState.ackConfirmedByUser && guardState.awaitingAck?.highValue);
    const allowBudget = Boolean(
      guardState.ackConfirmedByUser && guardState.awaitingAck?.overBudget
    );
    args.acknowledge_high_value = allowHigh;
    args.acknowledge_over_budget = allowBudget;
    if (guardState.turnMaxTotal) {
      const currentMax =
        typeof args.max_total === "number" && args.max_total > 0
          ? args.max_total
          : guardState.turnMaxTotal;
      args.max_total = Math.min(currentMax, guardState.turnMaxTotal);
    }
  }

  if (toolName === "place_order") {
    const cid = String(args.confirmation_id ?? args.confirmationId ?? "").trim();
    if (!guardState.confirmedConfirmationId || guardState.confirmedConfirmationId !== cid) {
      throw new AppError(
        409,
        "NEEDS_USER_CONFIRMATION",
        "User must explicitly confirm the current order preview before placing the order."
      );
    }
  }

  return args;
}

export function compactToolResultForModel(toolName: string, data: unknown): unknown {
  if (!data || typeof data !== "object") return data;
  const obj = data as Record<string, unknown>;

  if (toolName === "search_restaurants" && Array.isArray(obj.restaurants)) {
    return {
      city: obj.city,
      ...(obj.hint ? { hint: obj.hint } : {}),
      restaurants: obj.restaurants.slice(0, 4).map((r) => {
        const rest = r as Record<string, unknown>;
        return {
          restaurant_id: rest.restaurant_id,
          name: rest.name,
          cuisine: rest.cuisine,
          rating: rest.rating,
          eta_minutes: rest.eta_minutes,
          dishes: Array.isArray(rest.dishes)
            ? rest.dishes.slice(0, 2).map((d) => {
                const dish = d as Record<string, unknown>;
                return {
                  dish_id: dish.dish_id,
                  name: dish.name,
                  price: dish.price,
                  veg_type: dish.veg_type,
                  spice_level: dish.spice_level,
                };
              })
            : [],
        };
      }),
    };
  }

  if (toolName === "get_menu" && Array.isArray(obj.dishes)) {
    const rest = (obj.restaurant ?? {}) as Record<string, unknown>;
    const isOpen = rest.is_open !== false;
    const allDishes = obj.dishes as Array<Record<string, unknown>>;
    const safeOpen = isOpen
      ? allDishes
          .filter((d) => Boolean(d.safe))
          .sort((a, b) => Number(b.rating ?? 0) - Number(a.rating ?? 0))
      : [];
    const top10 = safeOpen.slice(0, 10);
    return {
      restaurant: {
        restaurant_id: rest.restaurant_id,
        name: rest.name,
        is_open: isOpen,
      },
      total_dishes: allDishes.length,
      safe_count: safeOpen.length,
      omitted_safe_count: Math.max(0, safeOpen.length - top10.length),
      unsafe_count: allDishes.length - safeOpen.length,
      dishes: top10.map((dish) => ({
        id: dish.dish_id,
        name: dish.name,
        price: dish.price,
        spice: dish.spice_level,
        veg_type: dish.veg_type,
        prep: dish.prep_minutes,
      })),
    };
  }

  if (
    toolName === "add_to_cart" ||
    toolName === "update_cart_item" ||
    toolName === "remove_from_cart" ||
    toolName === "clear_cart" ||
    toolName === "view_cart"
  ) {
    if (!Array.isArray(obj.items)) return data;
    const rest = obj.restaurant as Record<string, unknown> | null | undefined;
    return {
      restaurant: rest?.name ?? null,
      total: obj.total,
      eta: obj.eta_minutes,
      items: obj.items.map((it) => {
        const item = it as Record<string, unknown>;
        return {
          dish_id: item.dish_id,
          name: item.name,
          qty: item.quantity,
          line_total: item.line_total,
        };
      }),
    };
  }

  if (toolName === "preview_order" && typeof obj.confirmation_id === "string") {
    const rest = (obj.restaurant ?? {}) as Record<string, unknown>;
    const receipt = (obj.safety_receipt ?? {}) as Record<string, unknown>;
    return {
      confirmation_id: obj.confirmation_id,
      restaurant: rest.name,
      total: obj.total,
      eta: obj.eta_minutes,
      all_passed: receipt.all_passed ?? true,
      items: Array.isArray(obj.items)
        ? obj.items.map((it) => {
            const item = it as Record<string, unknown>;
            return {
              name: item.name,
              qty: item.quantity,
              line_total: item.line_total,
            };
          })
        : [],
      ...(Array.isArray(obj.warnings) && obj.warnings.length > 0 ? { warnings: obj.warnings } : {}),
    };
  }

  return data;
}

export interface CartLimitItem {
  dish_id: string;
  price: number;
  quantity: number;
}

export interface AlternativeDish {
  dish_id: string;
  name: string;
  price: number;
  restaurant_name?: string;
}

export interface ProjectedCartLimitInput {
  toolName: "add_to_cart" | "update_cart_item";
  dishId: string;
  quantity: number;
  replace?: boolean;
  dishPrice: number;
  dishName: string;
  currentCartItems: CartLimitItem[];
  currentCartRestaurantId: string | null;
  dishRestaurantId: string | null;
  maxTotal: number | null;
  perDishMaxPrice: number | null;
  alternatives: AlternativeDish[];
}

export type ProjectedCartLimitResult =
  | { ok: true; projectedTotal: number }
  | {
      ok: false;
      code: "OVER_LIMIT";
      limit: number;
      projectedTotal: number;
      message: string;
      alternatives: AlternativeDish[];
    };

/** Refuse cart mutations that would exceed the user's stated per-dish or total budget limit. */
export function checkProjectedCartLimits(input: ProjectedCartLimitInput): ProjectedCartLimitResult {
  let projectedTotal = 0;
  if (input.toolName === "add_to_cart") {
    const replacingOtherRestaurant =
      Boolean(input.replace) &&
      input.currentCartRestaurantId !== null &&
      input.dishRestaurantId !== null &&
      input.currentCartRestaurantId !== input.dishRestaurantId;
    const baseTotal = replacingOtherRestaurant
      ? 0
      : input.currentCartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    projectedTotal = baseTotal + input.dishPrice * input.quantity;
  } else {
    for (const item of input.currentCartItems) {
      if (item.dish_id === input.dishId) continue;
      projectedTotal += item.price * item.quantity;
    }
    if (input.quantity > 0) {
      projectedTotal += input.dishPrice * input.quantity;
    }
  }

  if (input.quantity <= 0) {
    return { ok: true, projectedTotal };
  }

  if (input.perDishMaxPrice !== null && input.dishPrice > input.perDishMaxPrice) {
    return {
      ok: false,
      code: "OVER_LIMIT",
      limit: input.perDishMaxPrice,
      projectedTotal,
      message: `${input.dishName} (₹${input.dishPrice}) exceeds your ₹${input.perDishMaxPrice} per-dish limit.`,
      alternatives: input.alternatives.slice(0, 3),
    };
  }

  if (input.maxTotal !== null && projectedTotal > input.maxTotal) {
    return {
      ok: false,
      code: "OVER_LIMIT",
      limit: input.maxTotal,
      projectedTotal,
      message: `Adding ${input.dishName} would bring the cart to ₹${projectedTotal}, above your ₹${input.maxTotal} limit.`,
      alternatives: input.alternatives.slice(0, 3),
    };
  }

  return { ok: true, projectedTotal };
}
