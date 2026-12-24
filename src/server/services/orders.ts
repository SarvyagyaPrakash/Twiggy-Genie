import crypto from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import type { OrderStatus } from "@/server/contracts/orders";
import type { Diet, KnownAllergen, SafetyCheckResult, VegType } from "@/server/contracts/safety";
import { getDb, type AppDatabase } from "@/server/db/client";
import {
  cartItems,
  carts,
  confirmations,
  dishes,
  orderEvents,
  orderItems,
  orders,
  profiles,
  restaurants,
  tableMembers,
  tables,
} from "@/server/db/schema";
import { normalizeAllergens } from "@/server/safety/allergens";
import { checkCity, checkRestaurantOpen } from "@/server/safety/availability";
import { calculateEtaMinutes, checkMaxEta } from "@/server/safety/eta";
import { calculateTotal, checkMoneyRules } from "@/server/safety/money";
import { mergeAllergens, mergeDiet } from "@/server/safety/stricter";
import { checkDishForTable } from "@/server/safety/table";
import { resolveUserCoordinates } from "@/server/services/catalog";
import { generateRandomToken, hashWithAuthSecret } from "@/server/services/crypto";
import { canCancelOrder, computeSimulatedTimeline } from "@/server/services/simulator";

type DbOrTx = AppDatabase | Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

export interface SafetyReceiptRule extends SafetyCheckResult {
  rule: string;
}

export interface SafetyReceipt {
  checked_at: string;
  all_passed: boolean;
  effective_diet: Diet;
  effective_allergens: KnownAllergen[];
  rules: SafetyReceiptRule[];
}

function buildCartHash(payload: {
  restaurantId: string;
  addressSnapshot: string;
  effectiveDiet: Diet;
  effectiveAllergens: readonly KnownAllergen[];
  defaultBudget: number | null;
  total: number;
  items: Array<{
    dishId: string;
    quantity: number;
    price: number;
    eaterId: string | null;
  }>;
  members: Array<{
    id: string;
    diet: Diet;
    allergens: readonly KnownAllergen[];
  }>;
}): string {
  const canonical = {
    restaurantId: payload.restaurantId,
    addressSnapshot: payload.addressSnapshot,
    effectiveDiet: payload.effectiveDiet,
    effectiveAllergens: [...payload.effectiveAllergens].sort(),
    defaultBudget: payload.defaultBudget,
    total: payload.total,
    items: [...payload.items].sort(
      (a, b) => a.dishId.localeCompare(b.dishId) || (a.eaterId ?? "").localeCompare(b.eaterId ?? "")
    ),
    members: [...payload.members]
      .map((m) => ({
        id: m.id,
        diet: m.diet,
        allergens: [...m.allergens].sort(),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };

  return crypto.createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function formatAddressSnapshot(addressLine: string, city: string): string {
  const trimmed = addressLine.trim();
  if (trimmed) {
    return trimmed.toLowerCase().includes(city.toLowerCase()) ? trimmed : `${trimmed}, ${city}`;
  }
  return `${city} (default city address)`;
}

async function evaluateCartForOrder(
  db: DbOrTx,
  userId: string,
  options: {
    diet?: Diet;
    exclude_allergens?: string[];
    max_total?: number | null;
    max_eta?: number | null;
    acknowledge_over_budget?: boolean;
    acknowledge_high_value?: boolean;
  }
) {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (!cart || !cart.restaurantId) {
    throw new AppError(400, "EMPTY_CART", "Your cart is empty. Add items before ordering.");
  }

  const items = await db
    .select({
      cartItemId: cartItems.id,
      dishId: dishes.id,
      dishName: dishes.name,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      allergens: dishes.allergens,
      price: dishes.price,
      prepMinutes: dishes.prepMinutes,
      quantity: cartItems.quantity,
      eaterId: cartItems.eaterId,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (items.length === 0) {
    throw new AppError(400, "EMPTY_CART", "Your cart is empty. Add items before ordering.");
  }

  // Explicit columns — NEVER select description
  const [restaurant] = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      lat: restaurants.lat,
      lng: restaurants.lng,
      rating: restaurants.rating,
      openHours: restaurants.openHours,
      isOpen: restaurants.isOpen,
      priceBand: restaurants.priceBand,
    })
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new AppError(404, "RESTAURANT_NOT_FOUND", "Cart restaurant no longer exists.");
  }

  const [profile] = await db
    .select({
      name: profiles.name,
      city: profiles.city,
      addressLine: profiles.addressLine,
      lat: profiles.lat,
      lng: profiles.lng,
      diet: profiles.diet,
      allergens: profiles.allergens,
      defaultBudget: profiles.defaultBudget,
      updatedAt: profiles.updatedAt,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  if (!profile) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "User profile not found.");
  }

  const rawMembers = await db
    .select({
      id: tableMembers.id,
      displayName: tableMembers.displayName,
      diet: tableMembers.diet,
      allergens: tableMembers.allergens,
    })
    .from(tableMembers)
    .where(and(eq(tableMembers.cartId, cart.id), isNull(tableMembers.removedAt)));

  const effectiveDiet = mergeDiet(profile.diet as Diet, options.diet);
  const effectiveAllergens = mergeAllergens(profile.allergens, options.exclude_allergens ?? []);

  const owner = {
    displayName: profile.name || "you",
    diet: effectiveDiet,
    allergens: effectiveAllergens,
  };
  const members = rawMembers.map((m) => ({
    id: m.id,
    displayName: m.displayName,
    diet: m.diet as Diet,
    allergens: normalizeAllergens(m.allergens) as KnownAllergen[],
  }));

  const rules: SafetyReceiptRule[] = [];
  let firstBlocking: SafetyCheckResult | null = null;

  const openCheck = checkRestaurantOpen(restaurant.isOpen, restaurant.name);
  rules.push({ rule: "restaurant_open", ...openCheck });
  if (!openCheck.ok && !firstBlocking) firstBlocking = openCheck;

  const cityCheck = checkCity(profile.city, restaurant.city);
  rules.push({ rule: "city_match", ...cityCheck });
  if (!cityCheck.ok && !firstBlocking) firstBlocking = cityCheck;

  for (const item of items) {
    const itemCheck = checkDishForTable(
      {
        id: item.dishId,
        name: item.dishName,
        vegType: item.vegType as VegType,
        jainFriendly: item.jainFriendly,
        allergens: item.allergens,
      },
      { owner, members, eaterId: item.eaterId }
    );
    rules.push({ rule: `item:${item.dishId}`, ...itemCheck });
    if (!itemCheck.ok && !firstBlocking) firstBlocking = itemCheck;
  }

  const total = calculateTotal(items);
  const moneyCheck = checkMoneyRules({
    total,
    maxTotal: options.max_total,
    defaultBudget: profile.defaultBudget,
    acknowledgeOverBudget: options.acknowledge_over_budget,
    acknowledgeHighValue: options.acknowledge_high_value,
  });

  rules.push({ rule: "max_total", ...moneyCheck.checks.maxTotal });
  rules.push({ rule: "high_value", ...moneyCheck.checks.highValue });
  rules.push({ rule: "default_budget", ...moneyCheck.checks.defaultBudget });
  if (!moneyCheck.ok && moneyCheck.blocking && !firstBlocking) {
    firstBlocking = moneyCheck.blocking;
  }

  const coords = await resolveUserCoordinates(profile.city, profile.lat, profile.lng);
  const etaMinutes = calculateEtaMinutes({
    restaurantLat: restaurant.lat,
    restaurantLng: restaurant.lng,
    userLat: coords?.lat ?? null,
    userLng: coords?.lng ?? null,
    prepMinutesList: items.map((i) => i.prepMinutes),
  });
  const maxEtaCheck = checkMaxEta(etaMinutes, options.max_eta);
  rules.push({ rule: "max_eta", ...maxEtaCheck });
  if (!maxEtaCheck.ok && !firstBlocking) {
    firstBlocking = maxEtaCheck;
  }

  const addressSnapshot = formatAddressSnapshot(profile.addressLine, profile.city);
  const cartHash = buildCartHash({
    restaurantId: restaurant.id,
    addressSnapshot,
    effectiveDiet,
    effectiveAllergens,
    defaultBudget: profile.defaultBudget,
    total,
    items: items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      price: i.price,
      eaterId: i.eaterId,
    })),
    members: members.map((m) => ({
      id: m.id,
      diet: m.diet,
      allergens: m.allergens,
    })),
  });

  const safetyReceipt: SafetyReceipt = {
    checked_at: new Date().toISOString(),
    all_passed: firstBlocking === null,
    effective_diet: effectiveDiet,
    effective_allergens: effectiveAllergens,
    rules,
  };

  return {
    cart,
    profileUpdatedAt: profile.updatedAt,
    restaurant,
    items,
    total,
    etaMinutes,
    etaEstimated: coords?.estimated ?? true,
    addressSnapshot,
    cartHash,
    safetyReceipt,
    firstBlocking,
    members,
  };
}

export async function previewOrder(
  userId: string,
  options: {
    max_total?: number | null;
    max_eta?: number | null;
    acknowledge_over_budget?: boolean;
    acknowledge_high_value?: boolean;
    diet?: Diet;
    exclude_allergens?: string[];
  }
) {
  const db = getDb();
  const evalResult = await evaluateCartForOrder(db, userId, options);

  // Blocked preview creates NO confirmation
  if (evalResult.firstBlocking) {
    throw new AppError(422, evalResult.firstBlocking.code, evalResult.firstBlocking.message, {
      total: evalResult.total,
      eta_minutes: evalResult.etaMinutes,
      safety_receipt: evalResult.safetyReceipt,
    });
  }

  const rawConfirmationId = generateRandomToken(32);
  const tokenHash = hashWithAuthSecret(rawConfirmationId);
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  await db.insert(confirmations).values({
    userId,
    tokenHash,
    cartHash: evalResult.cartHash,
    total: evalResult.total,
    expiresAt,
    createdAt: sql`clock_timestamp()`,
  });

  const memberNameById = new Map(evalResult.members.map((m) => [m.id, m.displayName]));
  const hasActiveTable = evalResult.members.length > 0;

  return {
    confirmation_id: rawConfirmationId,
    expires_at: expiresAt.toISOString(),
    restaurant: {
      id: evalResult.restaurant.id,
      name: evalResult.restaurant.name,
      city: evalResult.restaurant.city,
      cuisine: evalResult.restaurant.cuisine,
      open_hours: evalResult.restaurant.openHours,
    },
    items: evalResult.items.map((i) => ({
      dish_id: i.dishId,
      name: i.dishName,
      price: i.price,
      quantity: i.quantity,
      line_total: i.price * i.quantity,
      eater_id: i.eaterId,
      ...(hasActiveTable
        ? { eater_name: i.eaterId ? (memberNameById.get(i.eaterId) ?? "Guest") : "Shared" }
        : {}),
    })),
    total: evalResult.total,
    eta_minutes: evalResult.etaMinutes,
    eta_estimated: evalResult.etaEstimated,
    address_snapshot: evalResult.addressSnapshot,
    safety_receipt: evalResult.safetyReceipt,
  };
}

export async function placeOrder(userId: string, confirmationId: string) {
  const db = getDb();
  const tokenHash = hashWithAuthSecret(confirmationId);

  const createdOrderId = await db.transaction(async (tx) => {
    // Lock the user's cart row to serialize concurrent place calls
    const lockRes = await tx.execute(
      sql`SELECT id FROM carts WHERE user_id = ${userId} FOR UPDATE`
    );
    if (lockRes.rows.length === 0) {
      throw new AppError(400, "EMPTY_CART", "Your cart is empty.");
    }

    const [confirmation] = await tx
      .select()
      .from(confirmations)
      .where(and(eq(confirmations.tokenHash, tokenHash), eq(confirmations.userId, userId)))
      .limit(1);

    if (!confirmation) {
      throw new AppError(
        404,
        "CONFIRMATION_NOT_FOUND",
        "Confirmation ID not found. Call preview before placing an order."
      );
    }

    if (confirmation.usedAt !== null) {
      const [existingOrder] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.confirmationId, confirmation.id), eq(orders.userId, userId)))
        .limit(1);

      throw new AppError(
        409,
        "CONFIRMATION_USED",
        "This confirmation ID has already been used. Request a new preview.",
        existingOrder ? { order_id: existingOrder.id } : {}
      );
    }

    const now = new Date();
    if (confirmation.expiresAt <= now) {
      throw new AppError(
        422,
        "CONFIRMATION_EXPIRED",
        "This confirmation ID has expired. Request a new preview."
      );
    }

    // Re-evaluate cart and safety rules inside the transaction.
    // High-value & over-budget acks were already satisfied when this confirmation was issued,
    // and profile default_budget is bound inside cartHash.
    const evalResult = await evaluateCartForOrder(tx, userId, {
      acknowledge_high_value: true,
      acknowledge_over_budget: true,
    });

    if (evalResult.firstBlocking) {
      throw new AppError(422, evalResult.firstBlocking.code, evalResult.firstBlocking.message, {
        safety_receipt: evalResult.safetyReceipt,
      });
    }

    if (
      evalResult.cartHash !== confirmation.cartHash ||
      evalResult.total !== confirmation.total ||
      evalResult.cart.updatedAt > confirmation.createdAt ||
      evalResult.profileUpdatedAt > confirmation.createdAt
    ) {
      throw new AppError(
        409,
        "CART_CHANGED",
        "Your cart or profile restrictions changed after preview. Request a new preview."
      );
    }

    const [markedUsed] = await tx
      .update(confirmations)
      .set({ usedAt: now })
      .where(and(eq(confirmations.id, confirmation.id), isNull(confirmations.usedAt)))
      .returning({ id: confirmations.id });

    if (!markedUsed) {
      throw new AppError(409, "CONFIRMATION_USED", "This confirmation ID has already been used.");
    }

    const [order] = await tx
      .insert(orders)
      .values({
        userId,
        restaurantId: evalResult.restaurant.id,
        total: evalResult.total,
        etaMinutes: evalResult.etaMinutes,
        addressSnapshot: evalResult.addressSnapshot,
        status: "PLACED",
        safetyReceipt: evalResult.safetyReceipt,
        confirmationId: confirmation.id,
        placedAt: now,
      })
      .returning({ id: orders.id });

    await tx.insert(orderItems).values(
      evalResult.items.map((item) => ({
        orderId: order.id,
        dishId: item.dishId,
        dishNameSnapshot: item.dishName,
        priceSnapshot: item.price,
        quantity: item.quantity,
        eaterId: item.eaterId,
      }))
    );

    await tx.insert(orderEvents).values({
      orderId: order.id,
      status: "PLACED",
      at: now,
    });

    await tx.delete(cartItems).where(eq(cartItems.cartId, evalResult.cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, updatedAt: now })
      .where(eq(carts.id, evalResult.cart.id));
    await tx
      .update(tables)
      .set({ status: "ordered" })
      .where(and(eq(tables.cartId, evalResult.cart.id), eq(tables.status, "open")));

    return order.id;
  });

  return getOrderById(userId, createdOrderId);
}

export async function getLatestOrder(userId: string) {
  const db = getDb();
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(1);

  if (!row) {
    throw new AppError(404, "ORDER_NOT_FOUND", "You have no orders yet.");
  }

  return getOrderById(userId, row.id);
}

async function syncOrderLifecycle(
  db: DbOrTx,
  order: { id: string; status: string; placedAt: Date }
): Promise<OrderStatus> {
  const currentStatus = order.status as OrderStatus;
  if (currentStatus === "CANCELLED") {
    return "CANCELLED";
  }

  const simulated = computeSimulatedTimeline(order.placedAt, currentStatus);
  if (simulated.reachedEvents.length > 0) {
    await db
      .insert(orderEvents)
      .values(
        simulated.reachedEvents.map((ev) => ({
          orderId: order.id,
          status: ev.status,
          at: ev.at,
        }))
      )
      .onConflictDoNothing({
        target: [orderEvents.orderId, orderEvents.status],
      });
  }

  if (simulated.status !== currentStatus) {
    await db
      .update(orders)
      .set({ status: simulated.status })
      .where(and(eq(orders.id, order.id), sql`${orders.status} <> 'CANCELLED'`));
  }

  return simulated.status;
}

export async function listOrders(userId: string) {
  const db = getDb();
  const rows = await db
    .select({
      id: orders.id,
      restaurantId: orders.restaurantId,
      restaurantName: restaurants.name,
      restaurantCity: restaurants.city,
      total: orders.total,
      etaMinutes: orders.etaMinutes,
      addressSnapshot: orders.addressSnapshot,
      status: orders.status,
      safetyReceipt: orders.safetyReceipt,
      placedAt: orders.placedAt,
      cancelledAt: orders.cancelledAt,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt));

  const results = [];
  for (const row of rows) {
    const syncedStatus = await syncOrderLifecycle(db, {
      id: row.id,
      status: row.status,
      placedAt: row.placedAt,
    });
    results.push({
      id: row.id,
      restaurant_id: row.restaurantId,
      restaurant_name: row.restaurantName,
      restaurant_city: row.restaurantCity,
      total: row.total,
      eta_minutes: row.etaMinutes,
      address_snapshot: row.addressSnapshot,
      status: syncedStatus,
      safety_receipt: row.safetyReceipt,
      placed_at: row.placedAt.toISOString(),
      cancelled_at: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    });
  }

  return results;
}

export async function getOrderById(userId: string, orderId: string) {
  const db = getDb();
  const [row] = await db
    .select({
      id: orders.id,
      restaurantId: orders.restaurantId,
      restaurantName: restaurants.name,
      restaurantCity: restaurants.city,
      total: orders.total,
      etaMinutes: orders.etaMinutes,
      addressSnapshot: orders.addressSnapshot,
      status: orders.status,
      safetyReceipt: orders.safetyReceipt,
      placedAt: orders.placedAt,
      cancelledAt: orders.cancelledAt,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!row) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
  }

  const syncedStatus = await syncOrderLifecycle(db, {
    id: row.id,
    status: row.status,
    placedAt: row.placedAt,
  });

  const items = await db
    .select({
      id: orderItems.id,
      dish_id: orderItems.dishId,
      name: orderItems.dishNameSnapshot,
      price: orderItems.priceSnapshot,
      quantity: orderItems.quantity,
      eater_id: orderItems.eaterId,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, row.id));

  const events = await db
    .select({
      status: orderEvents.status,
      at: orderEvents.at,
    })
    .from(orderEvents)
    .where(eq(orderEvents.orderId, row.id))
    .orderBy(asc(orderEvents.at));

  return {
    id: row.id,
    restaurant_id: row.restaurantId,
    restaurant_name: row.restaurantName,
    restaurant_city: row.restaurantCity,
    total: row.total,
    eta_minutes: row.etaMinutes,
    address_snapshot: row.addressSnapshot,
    status: syncedStatus,
    safety_receipt: row.safetyReceipt,
    placed_at: row.placedAt.toISOString(),
    cancelled_at: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    items: items.map((i) => ({ ...i, line_total: i.price * i.quantity })),
    events: events.map((e) => ({ status: e.status, at: e.at.toISOString() })),
  };
}

export async function cancelOrder(userId: string, orderId: string) {
  const db = getDb();

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: orders.id,
        status: orders.status,
        placedAt: orders.placedAt,
      })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
      .limit(1);

    if (!row) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
    }

    const syncedStatus = await syncOrderLifecycle(tx, row);
    if (!canCancelOrder(syncedStatus)) {
      throw new AppError(
        409,
        "CANNOT_CANCEL",
        `Order cannot be cancelled once it is ${syncedStatus}. Cancellation is allowed only in PLACED or ACCEPTED.`
      );
    }

    const now = new Date();
    await tx
      .update(orders)
      .set({ status: "CANCELLED", cancelledAt: now })
      .where(eq(orders.id, row.id));

    await tx
      .insert(orderEvents)
      .values({
        orderId: row.id,
        status: "CANCELLED",
        at: now,
      })
      .onConflictDoNothing({
        target: [orderEvents.orderId, orderEvents.status],
      });
  });

  return getOrderById(userId, orderId);
}
