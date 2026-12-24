import { and, eq, isNull, or, sql } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import type { Diet, KnownAllergen, VegType } from "@/server/contracts/safety";
import { getDb, type AppDatabase } from "@/server/db/client";
import { cartItems, carts, dishes, profiles, restaurants, tableMembers } from "@/server/db/schema";
import { normalizeAllergens } from "@/server/safety/allergens";
import { checkCity, checkRestaurantOpen } from "@/server/safety/availability";
import { calculateEtaMinutes } from "@/server/safety/eta";
import { calculateTotal } from "@/server/safety/money";
import { checkDishForTable, suggestAlternatives } from "@/server/safety/table";
import { resolveUserCoordinates } from "@/server/services/catalog";

type DbOrTx = AppDatabase | Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

async function getOrCreateCart(db: DbOrTx, userId: string) {
  const [existing] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (existing) {
    return existing;
  }
  const [created] = await db
    .insert(carts)
    .values({ userId, restaurantId: null })
    .onConflictDoNothing({ target: carts.userId })
    .returning();

  if (created) {
    return created;
  }

  const [fetched] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (!fetched) {
    throw new AppError(500, "CART_ERROR", "Failed to initialize cart.");
  }
  return fetched;
}

async function loadOwnerAndMembers(db: DbOrTx, userId: string, cartId: string) {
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
    .where(and(eq(tableMembers.cartId, cartId), isNull(tableMembers.removedAt)));

  const owner = {
    displayName: profile.name || "you",
    diet: profile.diet as Diet,
    allergens: normalizeAllergens(profile.allergens) as KnownAllergen[],
  };

  const members = rawMembers.map((m) => ({
    id: m.id,
    displayName: m.displayName,
    diet: m.diet as Diet,
    allergens: normalizeAllergens(m.allergens) as KnownAllergen[],
  }));

  return { profile, owner, members };
}

export async function getCart(userId: string) {
  const db = getDb();
  const cart = await getOrCreateCart(db, userId);

  const items = await db
    .select({
      id: cartItems.id,
      dish_id: dishes.id,
      name: dishes.name,
      veg_type: dishes.vegType,
      jain_friendly: dishes.jainFriendly,
      allergens: dishes.allergens,
      price: dishes.price,
      prep_minutes: dishes.prepMinutes,
      quantity: cartItems.quantity,
      eater_id: cartItems.eaterId,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (items.length === 0 || !cart.restaurantId) {
    return {
      cart_id: cart.id,
      restaurant: null,
      items: [],
      total: 0,
      eta_minutes: null,
      eta_estimated: false,
    };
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
      open_hours: restaurants.openHours,
      is_open: restaurants.isOpen,
      price_band: restaurants.priceBand,
    })
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  const [profile] = await db
    .select({
      city: profiles.city,
      lat: profiles.lat,
      lng: profiles.lng,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  const coords = await resolveUserCoordinates(
    profile?.city ?? restaurant?.city ?? "Bengaluru",
    profile?.lat ?? null,
    profile?.lng ?? null
  );

  const etaMinutes = restaurant
    ? calculateEtaMinutes({
        restaurantLat: restaurant.lat,
        restaurantLng: restaurant.lng,
        userLat: coords?.lat ?? null,
        userLng: coords?.lng ?? null,
        prepMinutesList: items.map((i) => i.prep_minutes),
      })
    : null;

  const { owner, members } = await loadOwnerAndMembers(db, userId, cart.id);

  const formattedItems = items.map((item) => {
    const check = checkDishForTable(
      {
        id: item.dish_id,
        name: item.name,
        vegType: item.veg_type as VegType,
        jainFriendly: item.jain_friendly,
        allergens: item.allergens,
      },
      { owner, members, eaterId: item.eater_id }
    );
    return {
      ...item,
      line_total: item.price * item.quantity,
      safe: check.ok,
    };
  });

  return {
    cart_id: cart.id,
    restaurant: restaurant ?? null,
    items: formattedItems,
    total: calculateTotal(formattedItems),
    eta_minutes: etaMinutes,
    eta_estimated: coords?.estimated ?? true,
  };
}

export async function addCartItem(
  userId: string,
  input: {
    dish_id: string;
    quantity: number;
    eater_id?: string | null;
    replace?: boolean;
  }
) {
  const db = getDb();

  await db.transaction(async (tx) => {
    const cart = await getOrCreateCart(tx, userId);

    const [dishRow] = await tx
      .select({
        dishId: dishes.id,
        dishName: dishes.name,
        vegType: dishes.vegType,
        jainFriendly: dishes.jainFriendly,
        allergens: dishes.allergens,
        dishPrice: dishes.price,
        restaurantId: restaurants.id,
        restaurantName: restaurants.name,
        restaurantCity: restaurants.city,
        restaurantIsOpen: restaurants.isOpen,
      })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, input.dish_id))
      .limit(1);

    if (!dishRow) {
      throw new AppError(404, "DISH_NOT_FOUND", `Dish "${input.dish_id}" was not found.`);
    }

    const openCheck = checkRestaurantOpen(dishRow.restaurantIsOpen, dishRow.restaurantName);
    if (!openCheck.ok) {
      throw new AppError(422, openCheck.code, openCheck.message);
    }

    const { profile, owner, members } = await loadOwnerAndMembers(tx, userId, cart.id);

    const cityCheck = checkCity(profile.city, dishRow.restaurantCity);
    if (!cityCheck.ok) {
      throw new AppError(422, cityCheck.code, cityCheck.message);
    }

    const safetyCheck = checkDishForTable(
      {
        id: dishRow.dishId,
        name: dishRow.dishName,
        vegType: dishRow.vegType as VegType,
        jainFriendly: dishRow.jainFriendly,
        allergens: dishRow.allergens,
      },
      {
        owner,
        members,
        eaterId: input.eater_id ?? null,
      }
    );

    if (!safetyCheck.ok) {
      if (safetyCheck.code === "EATER_NOT_FOUND") {
        throw new AppError(404, safetyCheck.code, safetyCheck.message);
      }
      const candidates = await tx
        .select({
          id: dishes.id,
          name: dishes.name,
          vegType: dishes.vegType,
          jainFriendly: dishes.jainFriendly,
          allergens: dishes.allergens,
          price: dishes.price,
          spiceLevel: dishes.spiceLevel,
          prepMinutes: dishes.prepMinutes,
          rating: dishes.rating,
        })
        .from(dishes)
        .where(eq(dishes.restaurantId, dishRow.restaurantId));

      const alternatives = suggestAlternatives({
        targetDish: {
          id: dishRow.dishId,
          vegType: dishRow.vegType as VegType,
          price: dishRow.dishPrice,
        },
        candidates: candidates.map((c) => ({ ...c, vegType: c.vegType as VegType })),
        owner,
        members,
        eaterId: input.eater_id ?? null,
        limit: 3,
      });

      throw new AppError(422, safetyCheck.code, safetyCheck.message, { alternatives });
    }

    // Check existing items in cart for single-restaurant rule
    const existingItems = await tx
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id))
      .limit(1);

    if (
      existingItems.length > 0 &&
      cart.restaurantId &&
      cart.restaurantId !== dishRow.restaurantId
    ) {
      if (!input.replace) {
        throw new AppError(
          409,
          "CART_OTHER_RESTAURANT",
          "Your cart contains items from another restaurant. Pass replace = true to clear your cart and switch restaurants.",
          { current_restaurant_id: cart.restaurantId, new_restaurant_id: dishRow.restaurantId }
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }

    await tx
      .update(carts)
      .set({ restaurantId: dishRow.restaurantId, updatedAt: sql`clock_timestamp()` })
      .where(eq(carts.id, cart.id));

    const eaterId = input.eater_id ?? null;
    const [existingLine] = await tx
      .select({ id: cartItems.id, quantity: cartItems.quantity })
      .from(cartItems)
      .where(
        and(
          eq(cartItems.cartId, cart.id),
          eq(cartItems.dishId, dishRow.dishId),
          eaterId ? eq(cartItems.eaterId, eaterId) : isNull(cartItems.eaterId)
        )
      )
      .limit(1);

    if (existingLine) {
      const nextQty = existingLine.quantity + input.quantity;
      if (nextQty > 50) {
        throw new AppError(400, "QUANTITY_EXCEEDED", "Maximum quantity per cart item is 50.");
      }
      await tx
        .update(cartItems)
        .set({ quantity: nextQty })
        .where(eq(cartItems.id, existingLine.id));
    } else {
      await tx.insert(cartItems).values({
        cartId: cart.id,
        dishId: dishRow.dishId,
        quantity: input.quantity,
        eaterId,
      });
    }
  });

  return getCart(userId);
}

export async function updateCartItemQuantity(userId: string, itemId: string, quantity: number) {
  const db = getDb();

  await db.transaction(async (tx) => {
    const [item] = await tx
      .select({
        id: cartItems.id,
        cartId: cartItems.cartId,
        dishId: cartItems.dishId,
        eaterId: cartItems.eaterId,
      })
      .from(cartItems)
      .innerJoin(carts, eq(cartItems.cartId, carts.id))
      .where(and(eq(cartItems.id, itemId), eq(carts.userId, userId)))
      .limit(1);

    if (!item) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", "Cart item not found.");
    }

    const [dishRow] = await tx
      .select({
        dishId: dishes.id,
        dishName: dishes.name,
        vegType: dishes.vegType,
        jainFriendly: dishes.jainFriendly,
        allergens: dishes.allergens,
        restaurantName: restaurants.name,
        restaurantCity: restaurants.city,
        restaurantIsOpen: restaurants.isOpen,
      })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, item.dishId))
      .limit(1);

    if (!dishRow) {
      throw new AppError(404, "DISH_NOT_FOUND", "Dish not found.");
    }

    const openCheck = checkRestaurantOpen(dishRow.restaurantIsOpen, dishRow.restaurantName);
    if (!openCheck.ok) {
      throw new AppError(422, openCheck.code, openCheck.message);
    }

    const { profile, owner, members } = await loadOwnerAndMembers(tx, userId, item.cartId);
    const cityCheck = checkCity(profile.city, dishRow.restaurantCity);
    if (!cityCheck.ok) {
      throw new AppError(422, cityCheck.code, cityCheck.message);
    }

    const safetyCheck = checkDishForTable(
      {
        id: dishRow.dishId,
        name: dishRow.dishName,
        vegType: dishRow.vegType as VegType,
        jainFriendly: dishRow.jainFriendly,
        allergens: dishRow.allergens,
      },
      {
        owner,
        members,
        eaterId: item.eaterId,
      }
    );
    if (!safetyCheck.ok) {
      throw new AppError(422, safetyCheck.code, safetyCheck.message);
    }

    await tx.update(cartItems).set({ quantity }).where(eq(cartItems.id, item.id));
    await tx
      .update(carts)
      .set({ updatedAt: sql`clock_timestamp()` })
      .where(eq(carts.id, item.cartId));
  });

  return getCart(userId);
}

export async function deleteCartItem(userId: string, itemId: string) {
  const db = getDb();

  await db.transaction(async (tx) => {
    const [item] = await tx
      .select({
        id: cartItems.id,
        cartId: cartItems.cartId,
      })
      .from(cartItems)
      .innerJoin(carts, eq(cartItems.cartId, carts.id))
      .where(and(eq(cartItems.id, itemId), eq(carts.userId, userId)))
      .limit(1);

    if (!item) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", "Cart item not found.");
    }

    await tx.delete(cartItems).where(eq(cartItems.id, item.id));

    const remaining = await tx
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, item.cartId))
      .limit(1);

    await tx
      .update(carts)
      .set({
        restaurantId: remaining.length === 0 ? null : undefined,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(eq(carts.id, item.cartId));
  });

  return getCart(userId);
}

export async function clearCart(userId: string) {
  const db = getDb();
  const cart = await getOrCreateCart(db, userId);

  await db.transaction(async (tx) => {
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, updatedAt: sql`clock_timestamp()` })
      .where(eq(carts.id, cart.id));
  });

  return getCart(userId);
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findCartItemIdByDishOrItem(userId: string, dishOrItemId: string): Promise<string> {
  const db = getDb();
  const matchCond = UUID_REGEX.test(dishOrItemId)
    ? or(eq(cartItems.id, dishOrItemId), eq(cartItems.dishId, dishOrItemId))
    : eq(cartItems.dishId, dishOrItemId);

  const [item] = await db
    .select({ id: cartItems.id })
    .from(cartItems)
    .innerJoin(carts, eq(cartItems.cartId, carts.id))
    .where(and(eq(carts.userId, userId), matchCond))
    .limit(1);

  if (!item) {
    throw new AppError(404, "CART_ITEM_NOT_FOUND", `Dish "${dishOrItemId}" is not in your cart.`);
  }
  return item.id;
}

export async function updateCartDishQuantity(
  userId: string,
  dishOrItemId: string,
  quantity: number
) {
  const itemId = await findCartItemIdByDishOrItem(userId, dishOrItemId);
  if (quantity === 0) {
    return deleteCartItem(userId, itemId);
  }
  return updateCartItemQuantity(userId, itemId, quantity);
}

export async function removeCartDish(userId: string, dishOrItemId: string) {
  const itemId = await findCartItemIdByDishOrItem(userId, dishOrItemId);
  return deleteCartItem(userId, itemId);
}
