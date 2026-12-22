import { ZodError } from "zod";
import { AppError } from "@/server/contracts/errors";

export interface McpToolErrorPayload {
  [key: string]: unknown;
  code: string;
  message: string;
  details: Record<string, unknown>;
  how_to_fix: string;
}

const HOW_TO_FIX: Record<string, string> = {
  ALLERGEN_CONFLICT:
    "Pick another dish without the blocked allergen, or choose one of the safe dishes in details.alternatives.",
  DIET_MISMATCH:
    "Pick a dish that matches the stricter effective diet (for example, jain_friendly for Jain eaters).",
  RESTAURANT_CLOSED:
    "This restaurant is closed right now. Call search_restaurants to pick an open one.",
  NOT_IN_YOUR_CITY: "Search and order from restaurants in the user's delivery city.",
  UNSERVED_CITY: "Ask the user to choose one of the six served delivery cities.",
  EATER_NOT_FOUND: "Check the eater_id or omit it for a shared dish.",
  CART_OTHER_RESTAURANT:
    "Your cart has items from another restaurant. Call add_to_cart with replace: true or call clear_cart first.",
  EMPTY_CART: "Add at least one safe dish to the cart before calling preview_order.",
  NEEDS_ACK_OVER_BUDGET:
    "Remove items, reduce quantities, or ask the user if they want to exceed their budget; only set acknowledge_over_budget: true after explicit approval.",
  NEEDS_ACK_HIGH_VALUE:
    "Orders above ₹2000 need explicit human approval. Show the summary first and only pass acknowledge_high_value: true after the user says yes.",
  OVER_MAX_TOTAL: "Remove items, reduce quantities, or ask the user for a higher max_total.",
  OVER_MAX_ETA:
    "This delivery takes longer than max_eta. Search for a closer restaurant or confirm a higher max_eta with the user.",
  CONFIRMATION_REQUIRED: "Call preview_order first to get a valid confirmation_id.",
  CONFIRMATION_NOT_FOUND: "Call preview_order to get a valid confirmation_id for this user.",
  CONFIRMATION_EXPIRED:
    "That confirmation_id expired (10-minute window). Call preview_order again to issue a fresh one.",
  CONFIRMATION_ALREADY_USED:
    "That order was already placed. Call track_order with details.order_id instead of placing again.",
  CART_CHANGED:
    "Cart or profile changed after preview_order. Call view_cart and preview_order again for a fresh confirmation_id.",
  ORDER_CANNOT_CANCEL:
    "This order has already progressed past the stage where it can be cancelled.",
  CANNOT_CANCEL: "This order has already progressed past the stage where it can be cancelled.",
  DISH_NOT_FOUND: "Check the dish_id from search_restaurants or get_menu and try again.",
  RESTAURANT_NOT_FOUND: "Check the restaurant_id from search_restaurants and try again.",
  CART_ITEM_NOT_FOUND: "Check active cart items with view_cart before updating or removing.",
  ORDER_NOT_FOUND: "Check the order_id with track_order and try again.",
  UNAUTHORIZED: "Provide a valid Bearer token in the Authorization header.",
  VALIDATION_ERROR: "Check field names, types, and limits against the tool schema and retry.",
  INTERNAL_ERROR:
    "Retry once; if it fails again, tell the user the service could not complete the request.",
};

export function getHowToFix(code: string): string {
  return HOW_TO_FIX[code] ?? "Inspect details and fix the parameters before retrying.";
}

export function toToolErrorPayload(err: unknown): {
  code: string;
  payload: McpToolErrorPayload;
} {
  if (err instanceof AppError) {
    return {
      code: err.code,
      payload: {
        code: err.code,
        message: err.message,
        details: err.details,
        how_to_fix: getHowToFix(err.code),
      },
    };
  }

  if (err instanceof ZodError) {
    const summary = err.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    return {
      code: "VALIDATION_ERROR",
      payload: {
        code: "VALIDATION_ERROR",
        message: summary || "Invalid tool arguments.",
        details: {},
        how_to_fix: getHowToFix("VALIDATION_ERROR"),
      },
    };
  }

  console.error("Unhandled MCP tool error:", err);
  return {
    code: "INTERNAL_ERROR",
    payload: {
      code: "INTERNAL_ERROR",
      message: "An unexpected internal error occurred.",
      details: {},
      how_to_fix: getHowToFix("INTERNAL_ERROR"),
    },
  };
}
