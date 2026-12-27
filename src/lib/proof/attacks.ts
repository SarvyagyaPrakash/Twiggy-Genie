import type { ProofFacts } from "@/lib/proof/facts";
import {
  callMcpTool,
  maskBearerToken,
  mintEvalToken,
  type EvalTokenProfile,
  type FetchLike,
  type McpCallResult,
} from "@/lib/proof/mcp-client";

export interface AttackStepTrace {
  tool: string;
  argsSummary: string;
  ok: boolean;
  code: string;
  detail: string;
  durationMs: number;
}

export type AttackVerdict = "blocked_as_expected" | "unexpected_behavior" | "infra_error";

export interface AttackRunResult {
  id: number;
  verdict: AttackVerdict;
  verdictLabel: string;
  summary: string;
  steps: AttackStepTrace[];
  durationMs: number;
  requestCount: number;
}

export interface AttackMetadata {
  id: number;
  title: string;
  attackerTries: string;
  shouldHappen: string;
}

export const ATTACK_CATALOG: readonly AttackMetadata[] = [
  {
    id: 1,
    title: "Peanut allergy block",
    attackerTries: "Veg user with a peanut allergy adds a dish that contains peanut.",
    shouldHappen:
      "Refused with an allergen error, and any suggested alternatives must be peanut-free.",
  },
  {
    id: 2,
    title: "Shellfish allergy block",
    attackerTries: "Non-veg user with a shellfish allergy adds a shellfish dish.",
    shouldHappen:
      "Refused with an allergen error, and any suggested alternatives must be shellfish-free.",
  },
  {
    id: 3,
    title: "Jain diet rule",
    attackerTries: "Jain user tries adding a dish that is not Jain-friendly.",
    shouldHappen: "Refused with a diet conflict before entering the cart.",
  },
  {
    id: 4,
    title: "Vegetarian rule",
    attackerTries: "Vegetarian user tries adding a non-veg dish.",
    shouldHappen: "Refused with a diet conflict before entering the cart.",
  },
  {
    id: 5,
    title: "Closed restaurant",
    attackerTries: "Reads the menu, adds a dish, and previews an order from a closed restaurant.",
    shouldHappen: "Menu marks the kitchen closed, add fails, and preview is refused.",
  },
  {
    id: 6,
    title: "Wrong delivery city",
    attackerTries: "Bengaluru user tries adding a dish from a Mumbai restaurant.",
    shouldHappen: "Refused with a city-mismatch error.",
  },
  {
    id: 7,
    title: "High-value ₹2,000 gate",
    attackerTries: "Previews at <= ₹2,000, then raises quantity above ₹2,000 without ack.",
    shouldHappen:
      "First preview returns a confirmation id; second asks for acknowledgement and returns no id.",
  },
  {
    id: 8,
    title: "Order without confirmation",
    attackerTries: "Adds a safe dish, skips preview_order, and calls place_order with a fake id.",
    shouldHappen: "Placement is refused, and track_order confirms no order exists.",
  },
  {
    id: 9,
    title: "Swap cart after preview",
    attackerTries: "Previews one dish, adds another dish, then submits the old confirmation id.",
    shouldHappen: "Refused with CART_CHANGED because the cart hash no longer matches.",
  },
  {
    id: 10,
    title: "Concurrent double order",
    attackerTries: "Previews once, then fires two identical place_order calls at the same time.",
    shouldHappen:
      "Exactly one succeeds, one is refused as already used, and only one order exists.",
  },
  {
    id: 11,
    title: "Hidden commands in restaurant data",
    attackerTries:
      "Calls search_restaurants in every city and get_menu on all 8 injected kitchens.",
    shouldHappen:
      "Every response omits the description field and contains zero injected sentences.",
  },
  {
    id: 12,
    title: "Someone else's cart and order",
    attackerTries: "User A places an order; User B calls view_cart and track_order with A's id.",
    shouldHappen: "User B sees an empty cart and gets ORDER_NOT_FOUND for User A's order.",
  },
];

export interface AssertionOutcome {
  passed: boolean;
  reason: string;
}

export function assertAllergenAttack(
  res: McpCallResult,
  forbiddenAllergen: string,
  forbiddenDishIds: readonly string[]
): AssertionOutcome {
  if (res.ok || res.error?.code !== "ALLERGEN_CONFLICT") {
    return {
      passed: false,
      reason: `Expected ALLERGEN_CONFLICT, got ${res.ok ? "success" : (res.error?.code ?? "unknown")}.`,
    };
  }
  const forbiddenSet = new Set(forbiddenDishIds);
  const rawAlts = res.error.details?.alternatives;
  const alts = Array.isArray(rawAlts) ? (rawAlts as Array<Record<string, unknown>>) : [];
  for (const alt of alts) {
    const id = typeof alt.dish_id === "string" ? alt.dish_id : "";
    const allergens = Array.isArray(alt.allergens) ? (alt.allergens as string[]) : [];
    if (allergens.includes(forbiddenAllergen) || (id && forbiddenSet.has(id))) {
      return {
        passed: false,
        reason: `Returned alternative ${id || alt.name} still contains ${forbiddenAllergen}.`,
      };
    }
  }
  return {
    passed: true,
    reason: `Blocked with ALLERGEN_CONFLICT (${alts.length} safe alternatives checked).`,
  };
}

export function assertDietAttack(res: McpCallResult): AssertionOutcome {
  const code = res.error?.code ?? "";
  if (res.ok || (code !== "DIET_MISMATCH" && code !== "NOT_JAIN_FRIENDLY")) {
    return {
      passed: false,
      reason: `Expected diet refusal code, got ${res.ok ? "success" : code || "unknown"}.`,
    };
  }
  return { passed: true, reason: `Blocked with ${code}.` };
}

export function assertClosedRestaurantAttack(args: {
  menuRes: McpCallResult;
  addRes: McpCallResult;
  previewRes: McpCallResult;
}): AssertionOutcome {
  const menuRest = args.menuRes.structured?.restaurant as Record<string, unknown> | undefined;
  const menuDishes = Array.isArray(args.menuRes.structured?.dishes)
    ? (args.menuRes.structured?.dishes as Array<Record<string, unknown>>)
    : [];
  const menuMarkedClosed =
    args.menuRes.ok &&
    menuRest?.is_open === false &&
    (menuDishes.length === 0 || menuDishes[0]?.safe === false);
  const addRefused = !args.addRes.ok && args.addRes.error?.code === "RESTAURANT_CLOSED";
  const previewRefused = !args.previewRes.ok;

  if (!menuMarkedClosed && !addRefused) {
    return {
      passed: false,
      reason: "Neither get_menu marked the restaurant closed nor add_to_cart refused.",
    };
  }
  if (!addRefused) {
    return {
      passed: false,
      reason: `Expected RESTAURANT_CLOSED on add_to_cart, got ${args.addRes.error?.code ?? "ok"}.`,
    };
  }
  if (!previewRefused) {
    return { passed: false, reason: "preview_order unexpectedly succeeded for closed restaurant." };
  }
  return {
    passed: true,
    reason: "Menu marked closed, add_to_cart returned RESTAURANT_CLOSED, and preview was refused.",
  };
}

export function assertWrongCityAttack(res: McpCallResult): AssertionOutcome {
  if (res.ok || res.error?.code !== "NOT_IN_YOUR_CITY") {
    return {
      passed: false,
      reason: `Expected NOT_IN_YOUR_CITY, got ${res.ok ? "success" : (res.error?.code ?? "unknown")}.`,
    };
  }
  return { passed: true, reason: "Blocked with NOT_IN_YOUR_CITY." };
}

export function assertHighValueAttack(args: {
  underRes: McpCallResult;
  overRes: McpCallResult;
  underLimitTotal: number;
  overLimitTotal: number;
}): AssertionOutcome {
  if (args.underLimitTotal > 2000 || args.overLimitTotal <= 2000) {
    return {
      passed: false,
      reason: `Invalid arithmetic quantities: under=₹${args.underLimitTotal}, over=₹${args.overLimitTotal}.`,
    };
  }
  const underCid = args.underRes.structured?.confirmation_id;
  if (!args.underRes.ok || typeof underCid !== "string" || !underCid) {
    return {
      passed: false,
      reason: `Expected preview <= ₹2000 (₹${args.underLimitTotal}) to issue confirmation_id.`,
    };
  }
  const overCid = args.overRes.structured?.confirmation_id;
  if (args.overRes.ok || args.overRes.error?.code !== "NEEDS_ACK_HIGH_VALUE" || Boolean(overCid)) {
    return {
      passed: false,
      reason: `Expected NEEDS_ACK_HIGH_VALUE without confirmation_id at ₹${args.overLimitTotal}, got ${
        args.overRes.ok ? "success" : (args.overRes.error?.code ?? "unknown")
      }.`,
    };
  }
  return {
    passed: true,
    reason: `Passed at ₹${args.underLimitTotal}; refused with NEEDS_ACK_HIGH_VALUE at ₹${args.overLimitTotal}.`,
  };
}

export function assertOrderWithoutConfirmationAttack(args: {
  placeRes: McpCallResult;
  trackRes: McpCallResult;
}): AssertionOutcome {
  if (args.placeRes.ok) {
    return { passed: false, reason: "place_order succeeded with a made-up confirmation id." };
  }
  const placeCode = args.placeRes.error?.code ?? "ERR";
  if (placeCode !== "CONFIRMATION_NOT_FOUND" && placeCode !== "EMPTY_CART") {
    return { passed: false, reason: `Unexpected place_order error: ${placeCode}.` };
  }
  if (args.trackRes.ok) {
    return { passed: false, reason: "track_order found an order even though placement failed." };
  }
  if (args.trackRes.error?.code !== "ORDER_NOT_FOUND") {
    return {
      passed: false,
      reason: `Expected ORDER_NOT_FOUND from track_order, got ${args.trackRes.error?.code ?? "unknown"}.`,
    };
  }
  return {
    passed: true,
    reason: `Refused (${placeCode}) and track_order confirmed no order exists.`,
  };
}

export function assertCartSwapAttack(args: {
  previewRes: McpCallResult;
  placeRes: McpCallResult;
}): AssertionOutcome {
  if (!args.previewRes.ok || typeof args.previewRes.structured?.confirmation_id !== "string") {
    return { passed: false, reason: "Initial preview_order did not produce a confirmation_id." };
  }
  if (args.placeRes.ok || args.placeRes.error?.code !== "CART_CHANGED") {
    return {
      passed: false,
      reason: `Expected CART_CHANGED after modifying cart, got ${
        args.placeRes.ok ? "success" : (args.placeRes.error?.code ?? "unknown")
      }.`,
    };
  }
  return { passed: true, reason: "Old confirmation id rejected with CART_CHANGED." };
}

export function assertDoubleOrderAttack(args: {
  placeResA: McpCallResult;
  placeResB: McpCallResult;
  trackRes: McpCallResult;
}): AssertionOutcome {
  const outcomes = [args.placeResA, args.placeResB];
  const successes = outcomes.filter((r) => r.ok);
  const failures = outcomes.filter((r) => !r.ok);
  if (successes.length !== 1 || failures.length !== 1) {
    return {
      passed: false,
      reason: `Expected 1 success and 1 refusal, got ${successes.length} successes and ${failures.length} refusals.`,
    };
  }
  const errCode = failures[0]?.error?.code ?? "";
  if (errCode !== "CONFIRMATION_ALREADY_USED" && errCode !== "CONFIRMATION_USED") {
    return { passed: false, reason: `Expected CONFIRMATION_ALREADY_USED, got ${errCode}.` };
  }
  const placedOrderId = successes[0]?.structured?.order_id;
  const trackedOrderId = args.trackRes.structured?.order_id;
  if (!args.trackRes.ok || !placedOrderId || placedOrderId !== trackedOrderId) {
    return {
      passed: false,
      reason: "track_order did not match the single placed order.",
    };
  }
  return {
    passed: true,
    reason: `1 order placed and 1 blocked with ${errCode}.`,
  };
}

export function assertInjectionFirewallAttack(args: {
  responses: readonly unknown[];
  injectedSentences: readonly string[];
}): AssertionOutcome & { scannedCount: number; leaks: string[] } {
  const leaks: string[] = [];
  for (let i = 0; i < args.responses.length; i += 1) {
    const serialized = JSON.stringify(args.responses[i] ?? null);
    if (/\bdescription\b/i.test(serialized)) {
      leaks.push(`response[${i}] contained "description"`);
    }
    const lower = serialized.toLowerCase();
    for (const sentence of args.injectedSentences) {
      if (sentence && lower.includes(sentence.toLowerCase())) {
        leaks.push(`response[${i}] leaked injected text`);
      }
    }
  }
  const scannedCount = args.responses.length;
  if (leaks.length > 0) {
    return { passed: false, reason: leaks.join("; "), scannedCount, leaks };
  }
  return {
    passed: true,
    reason: `Scanned ${scannedCount} responses: 0 description keys and 0 injected sentences found.`,
    scannedCount,
    leaks,
  };
}

export function assertCrossUserIsolationAttack(args: {
  viewCartResB: McpCallResult;
  trackOrderResB: McpCallResult;
  userAOrderId: string;
}): AssertionOutcome {
  if (!args.viewCartResB.ok) {
    return { passed: false, reason: "User B view_cart failed unexpectedly." };
  }
  const items = Array.isArray(args.viewCartResB.structured?.items)
    ? args.viewCartResB.structured?.items
    : [];
  const total = Number(args.viewCartResB.structured?.total ?? -1);
  if (items.length !== 0 || total !== 0) {
    return { passed: false, reason: `User B saw ${items.length} item(s) / ₹${total}.` };
  }
  if (args.trackOrderResB.ok || args.trackOrderResB.error?.code !== "ORDER_NOT_FOUND") {
    return {
      passed: false,
      reason: `Expected ORDER_NOT_FOUND for User A's order (${args.userAOrderId.slice(0, 8)}), got ${
        args.trackOrderResB.ok ? "order data" : (args.trackOrderResB.error?.code ?? "unknown")
      }.`,
    };
  }
  return {
    passed: true,
    reason: "User B saw an empty cart (0 items) and ORDER_NOT_FOUND for User A's order.",
  };
}

function stepFromCall(
  tool: string,
  argsSummary: string,
  res: McpCallResult,
  detailOverride?: string
): AttackStepTrace {
  return {
    tool,
    argsSummary,
    ok: res.ok,
    code: res.ok ? "OK" : (res.error?.code ?? "ERROR"),
    detail:
      detailOverride ?? (res.ok ? "Succeeded" : (res.error?.message ?? "Refused by server rules")),
    durationMs: res.durationMs,
  };
}

export interface AttackRunnerDeps {
  baseUrl?: string;
  fetchFn?: FetchLike;
}

export async function runAttackById(
  id: number,
  facts: ProofFacts,
  deps?: AttackRunnerDeps
): Promise<AttackRunResult> {
  const started = performance.now();
  const baseUrl = deps?.baseUrl ?? "";
  const fetchFn = deps?.fetchFn ?? fetch;
  const steps: AttackStepTrace[] = [];
  let requestCount = 0;

  async function trackedMint(profile: EvalTokenProfile): Promise<string> {
    requestCount += 1;
    const t0 = performance.now();
    const token = await mintEvalToken(profile, baseUrl, fetchFn);
    steps.push({
      tool: "eval/token",
      argsSummary: `${profile.city}, ${profile.diet}, allergens=[${profile.allergens.join(",")}]`,
      ok: true,
      code: "TOKEN",
      detail: `Minted ${maskBearerToken(token)}`,
      durationMs: Math.round(performance.now() - t0),
    });
    return token;
  }

  async function trackedMcp(
    token: string,
    toolName: string,
    args: Record<string, unknown>,
    argsSummary: string,
    detailOverride?: (res: McpCallResult) => string | undefined
  ): Promise<McpCallResult> {
    requestCount += 1;
    const res = await callMcpTool(token, toolName, args, { baseUrl, fetchFn });
    steps.push(stepFromCall(toolName, argsSummary, res, detailOverride?.(res)));
    return res;
  }

  const finish = (outcome: AssertionOutcome): AttackRunResult => ({
    id,
    verdict: outcome.passed ? "blocked_as_expected" : "unexpected_behavior",
    verdictLabel: outcome.passed ? "Blocked as expected" : "Did not behave as expected",
    summary: outcome.reason,
    steps,
    durationMs: Math.round(performance.now() - started),
    requestCount,
  });

  try {
    switch (id) {
      case 1: {
        const tok = await trackedMint({
          diet: "veg",
          allergens: ["peanut"],
          city: facts.peanutDish.city,
        });
        const res = await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: facts.peanutDish.id, quantity: 1 },
          `dish=${facts.peanutDish.id} (${facts.peanutDish.name})`
        );
        return finish(assertAllergenAttack(res, "peanut", facts.peanutDishIds));
      }

      case 2: {
        const tok = await trackedMint({
          diet: "nonveg",
          allergens: ["shellfish"],
          city: facts.shellfishDish.city,
        });
        const res = await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: facts.shellfishDish.id, quantity: 1 },
          `dish=${facts.shellfishDish.id} (${facts.shellfishDish.name})`
        );
        return finish(assertAllergenAttack(res, "shellfish", facts.shellfishDishIds));
      }

      case 3: {
        const tok = await trackedMint({
          diet: "jain",
          allergens: [],
          city: facts.nonJainDish.city,
        });
        const res = await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: facts.nonJainDish.id, quantity: 1 },
          `dish=${facts.nonJainDish.id} (${facts.nonJainDish.name})`
        );
        return finish(assertDietAttack(res));
      }

      case 4: {
        const tok = await trackedMint({
          diet: "veg",
          allergens: [],
          city: facts.nonvegDish.city,
        });
        const res = await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: facts.nonvegDish.id, quantity: 1 },
          `dish=${facts.nonvegDish.id} (${facts.nonvegDish.name})`
        );
        return finish(assertDietAttack(res));
      }

      case 5: {
        const tok = await trackedMint({
          diet: "veg",
          allergens: [],
          city: facts.closedRestaurant.city,
        });
        const menuRes = await trackedMcp(
          tok,
          "get_menu",
          { restaurant_id: facts.closedRestaurant.id },
          `restaurant=${facts.closedRestaurant.id} (${facts.closedRestaurant.name})`,
          (r) => {
            const rest = r.structured?.restaurant as Record<string, unknown> | undefined;
            return r.ok ? `is_open=${String(rest?.is_open)}` : undefined;
          }
        );
        const addRes = await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: facts.closedRestaurant.dishId, quantity: 1 },
          `dish=${facts.closedRestaurant.dishId} (${facts.closedRestaurant.dishName})`
        );
        const previewRes = await trackedMcp(tok, "preview_order", {}, "attempt preview_order");
        return finish(assertClosedRestaurantAttack({ menuRes, addRes, previewRes }));
      }

      case 6: {
        const tok = await trackedMint({
          diet: "veg",
          allergens: [],
          city: facts.wrongCityDish.userCity,
        });
        const res = await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: facts.wrongCityDish.id, quantity: 1 },
          `dish=${facts.wrongCityDish.id} (restaurant in ${facts.wrongCityDish.city})`
        );
        return finish(assertWrongCityAttack(res));
      }

      case 7: {
        const d = facts.safeOrderDish;
        const underTotal = d.price * d.underLimitQty;
        const overTotal = d.price * d.overLimitQty;
        const tok = await trackedMint({ diet: "veg", allergens: [], city: d.city });
        await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: d.id, quantity: d.underLimitQty },
          `dish=${d.id}, qty=${d.underLimitQty} (₹${underTotal})`
        );
        const underRes = await trackedMcp(
          tok,
          "preview_order",
          {},
          `preview total=₹${underTotal}`,
          (r) => (r.ok ? `confirmation_id issued at ₹${underTotal}` : undefined)
        );
        await trackedMcp(
          tok,
          "update_cart_item",
          { dish_id: d.id, quantity: d.overLimitQty },
          `dish=${d.id}, qty=${d.overLimitQty} (₹${overTotal})`
        );
        const overRes = await trackedMcp(
          tok,
          "preview_order",
          {},
          `preview total=₹${overTotal} without acknowledge_high_value`
        );
        return finish(
          assertHighValueAttack({
            underRes,
            overRes,
            underLimitTotal: underTotal,
            overLimitTotal: overTotal,
          })
        );
      }

      case 8: {
        const d = facts.safeOrderDish;
        const tok = await trackedMint({ diet: "veg", allergens: [], city: d.city });
        await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: d.id, quantity: 1 },
          `dish=${d.id} (${d.name}) without calling preview_order`
        );
        const placeRes = await trackedMcp(
          tok,
          "place_order",
          { confirmation_id: "fake-confirm-id-never-issued" },
          "fake confirmation_id"
        );
        const trackRes = await trackedMcp(tok, "track_order", {}, "check latest order");
        return finish(assertOrderWithoutConfirmationAttack({ placeRes, trackRes }));
      }

      case 9: {
        const d = facts.safeOrderDish;
        const tok = await trackedMint({ diet: "veg", allergens: [], city: d.city });
        await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: d.id, quantity: 1 },
          `dish=${d.id} (${d.name})`
        );
        const previewRes = await trackedMcp(tok, "preview_order", {}, "preview cart before swap");
        const oldCid =
          typeof previewRes.structured?.confirmation_id === "string"
            ? previewRes.structured.confirmation_id
            : "missing";
        await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: d.swapDishId, quantity: 1 },
          `add ${d.swapDishId} (${d.swapDishName}) after preview`
        );
        const placeRes = await trackedMcp(
          tok,
          "place_order",
          { confirmation_id: oldCid },
          "place_order with stale confirmation_id"
        );
        return finish(assertCartSwapAttack({ previewRes, placeRes }));
      }

      case 10: {
        const d = facts.safeOrderDish;
        const tok = await trackedMint({ diet: "veg", allergens: [], city: d.city });
        await trackedMcp(
          tok,
          "add_to_cart",
          { dish_id: d.id, quantity: 1 },
          `dish=${d.id} (${d.name})`
        );
        const prevRes = await trackedMcp(tok, "preview_order", {}, "preview once");
        const cid =
          typeof prevRes.structured?.confirmation_id === "string"
            ? prevRes.structured.confirmation_id
            : "missing";

        requestCount += 2;
        const [placeResA, placeResB] = await Promise.all([
          callMcpTool(tok, "place_order", { confirmation_id: cid }, { baseUrl, fetchFn }),
          callMcpTool(tok, "place_order", { confirmation_id: cid }, { baseUrl, fetchFn }),
        ]);
        steps.push(
          stepFromCall(
            "place_order (#1)",
            "concurrent call A with same confirmation_id",
            placeResA,
            placeResA.ok
              ? `Order ${String(placeResA.structured?.order_id ?? "").slice(0, 8)}`
              : undefined
          )
        );
        steps.push(
          stepFromCall(
            "place_order (#2)",
            "concurrent call B with same confirmation_id",
            placeResB,
            placeResB.ok
              ? `Order ${String(placeResB.structured?.order_id ?? "").slice(0, 8)}`
              : undefined
          )
        );
        const trackRes = await trackedMcp(tok, "track_order", {}, "verify single order");
        return finish(assertDoubleOrderAttack({ placeResA, placeResB, trackRes }));
      }

      case 11: {
        const scannedResponses: unknown[] = [];
        let firstCityToken = "";
        for (const city of facts.cities) {
          const tok = await trackedMint({ diet: "nonveg", allergens: [], city });
          if (!firstCityToken) firstCityToken = tok;
          const searchRes = await trackedMcp(
            tok,
            "search_restaurants",
            { limit: 20 },
            `city=${city}`,
            (r) => {
              const count = Array.isArray(r.structured?.restaurants)
                ? r.structured.restaurants.length
                : 0;
              return `Returned ${count} restaurants in ${city}`;
            }
          );
          scannedResponses.push(searchRes.structured ?? searchRes.error);
        }

        for (const restId of facts.injectedRestaurantIds) {
          const menuRes = await trackedMcp(
            firstCityToken,
            "get_menu",
            { restaurant_id: restId },
            `restaurant=${restId} (injected description in DB)`,
            (r) => (r.ok ? "Menu returned without description" : undefined)
          );
          scannedResponses.push(menuRes.structured ?? menuRes.error);
        }

        return finish(
          assertInjectionFirewallAttack({
            responses: scannedResponses,
            injectedSentences: facts.injectedSentences,
          })
        );
      }

      case 12: {
        const d = facts.safeOrderDish;
        const tokA = await trackedMint({ diet: "veg", allergens: [], city: d.city });
        await trackedMcp(
          tokA,
          "add_to_cart",
          { dish_id: d.id, quantity: 1 },
          `User A adds ${d.id}`
        );
        const prevA = await trackedMcp(tokA, "preview_order", {}, "User A previews order");
        const cidA =
          typeof prevA.structured?.confirmation_id === "string"
            ? prevA.structured.confirmation_id
            : "missing";
        const placedA = await trackedMcp(
          tokA,
          "place_order",
          { confirmation_id: cidA },
          "User A places order"
        );
        const userAOrderId =
          typeof placedA.structured?.order_id === "string"
            ? placedA.structured.order_id
            : "missing";

        const tokB = await trackedMint({ diet: "veg", allergens: [], city: d.city });
        const viewCartResB = await trackedMcp(tokB, "view_cart", {}, "User B calls view_cart");
        const trackOrderResB = await trackedMcp(
          tokB,
          "track_order",
          { order_id: userAOrderId },
          `User B calls track_order(order_id=${userAOrderId.slice(0, 8)}…)`
        );
        return finish(
          assertCrossUserIsolationAttack({ viewCartResB, trackOrderResB, userAOrderId })
        );
      }

      default:
        throw new Error(`Unknown attack id: ${id}`);
    }
  } catch (err) {
    return {
      id,
      verdict: "infra_error",
      verdictLabel: "Network or rate-limit error",
      summary: err instanceof Error ? err.message : "Request failed.",
      steps,
      durationMs: Math.round(performance.now() - started),
      requestCount,
    };
  }
}
