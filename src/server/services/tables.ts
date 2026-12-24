import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import type { Diet, KnownAllergen, VegType } from "@/server/contracts/safety";
import { getDb } from "@/server/db/client";
import {
  cartItems,
  carts,
  dishes,
  profiles,
  restaurants,
  tableMembers,
  tableRateEvents,
  tables,
} from "@/server/db/schema";
import { normalizeAllergens } from "@/server/safety/allergens";
import { checkCity, checkRestaurantOpen } from "@/server/safety/availability";
import { calculateTotal } from "@/server/safety/money";
import { checkDishForPerson, checkDishForTable, suggestAlternatives } from "@/server/safety/table";
import { generateRandomToken, hashWithAuthSecret } from "@/server/services/crypto";

export const MAX_TABLE_MEMBERS = 8;
export const MAX_ITEMS_PER_MEMBER = 20;
export const TABLE_TTL_MS = 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_JOINS_PER_WINDOW = 25;
const MAX_ADDS_PER_WINDOW = 60;

export const TABLE_GUEST_COOKIE_PREFIX = "twiggy_table_member_";

export function guestCookieNameForTable(tableId: string): string {
  return `${TABLE_GUEST_COOKIE_PREFIX}${tableId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

export function extractGuestMemberToken(request: Request, tableId: string): string | null {
  const headerToken = request.headers.get("x-table-member")?.trim();
  if (headerToken) return headerToken;
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  const target = `${guestCookieNameForTable(tableId)}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      return decodeURIComponent(trimmed.slice(target.length));
    }
  }
  return null;
}

export function extractTableCookiesMap(request: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const headerTok = request.headers.get("x-table-member")?.trim();
  if (headerTok) out.__header = headerTok;
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(TABLE_GUEST_COOKIE_PREFIX)) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = trimmed.slice(0, eqIdx);
    out[name] = decodeURIComponent(trimmed.slice(eqIdx + 1));
  }
  return out;
}

export function getTableRateBucketKey(request: Request, scopeToken: string): string {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return hashWithAuthSecret(`${scopeToken}:${fwd}`).slice(0, 32);
}

export async function resolveTableIdFromShareToken(rawToken: string): Promise<string> {
  const t = await resolveActiveTableByShareToken(rawToken);
  return t.id;
}

export async function enforceTableRateLimit(
  action: "join" | "add",
  bucketKey: string
): Promise<void> {
  const db = getDb();
  const cutoff = new Date(Date.now() - RATE_WINDOW_MS);
  const limit = action === "join" ? MAX_JOINS_PER_WINDOW : MAX_ADDS_PER_WINDOW;

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tableRateEvents)
    .where(
      and(
        eq(tableRateEvents.action, action),
        eq(tableRateEvents.bucketKey, bucketKey),
        gt(tableRateEvents.createdAt, cutoff)
      )
    );

  if ((countRow?.count ?? 0) >= limit) {
    throw new AppError(
      429,
      "RATE_LIMITED",
      "Too many table requests right now. Please wait a few minutes."
    );
  }

  await db.insert(tableRateEvents).values({
    action,
    bucketKey,
  });
}

async function getHostProfile(userId: string) {
  const db = getDb();
  const [profile] = await db
    .select({
      name: profiles.name,
      city: profiles.city,
      diet: profiles.diet,
      allergens: profiles.allergens,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  if (!profile) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "User profile not found.");
  }
  return profile;
}

export async function startTable(input: {
  hostUserId: string;
  restaurantId?: string;
  replace?: boolean;
}) {
  const db = getDb();
  const hostProfile = await getHostProfile(input.hostUserId);

  const created = await db.transaction(async (tx) => {
    let [cart] = await tx.select().from(carts).where(eq(carts.userId, input.hostUserId)).limit(1);
    if (!cart) {
      const [inserted] = await tx
        .insert(carts)
        .values({ userId: input.hostUserId, restaurantId: null })
        .returning();
      cart = inserted;
    }

    const targetRestaurantId = input.restaurantId?.trim() || cart.restaurantId;
    if (!targetRestaurantId) {
      throw new AppError(
        400,
        "RESTAURANT_REQUIRED",
        "Choose a restaurant first (or add one dish) before starting a group table."
      );
    }

    const [restaurant] = await tx
      .select({
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        cuisine: restaurants.cuisine,
        open_hours: restaurants.openHours,
        is_open: restaurants.isOpen,
        price_band: restaurants.priceBand,
      })
      .from(restaurants)
      .where(eq(restaurants.id, targetRestaurantId))
      .limit(1);

    if (!restaurant) {
      throw new AppError(404, "RESTAURANT_NOT_FOUND", "Restaurant not found.");
    }

    const openCheck = checkRestaurantOpen(restaurant.is_open, restaurant.name);
    if (!openCheck.ok) {
      throw new AppError(422, openCheck.code, openCheck.message);
    }

    const cityCheck = checkCity(hostProfile.city, restaurant.city);
    if (!cityCheck.ok) {
      throw new AppError(422, cityCheck.code, cityCheck.message);
    }

    const existingItems = await tx
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id))
      .limit(1);

    if (existingItems.length > 0 && cart.restaurantId && cart.restaurantId !== targetRestaurantId) {
      if (!input.replace) {
        throw new AppError(
          409,
          "DIFFERENT_RESTAURANT",
          "Your cart currently holds items from another restaurant. Clear cart or pass replace=true."
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }

    const now = new Date();
    // Close any previous open table and retire old members tied to this host cart.
    await tx
      .update(tables)
      .set({ status: "closed" })
      .where(and(eq(tables.hostUserId, input.hostUserId), eq(tables.status, "open")));

    await tx
      .update(tableMembers)
      .set({ removedAt: now })
      .where(and(eq(tableMembers.cartId, cart.id), isNull(tableMembers.removedAt)));

    await tx
      .update(carts)
      .set({ restaurantId: restaurant.id, updatedAt: now })
      .where(eq(carts.id, cart.id));

    const rawShareToken = generateRandomToken(32);
    const joinTokenHash = hashWithAuthSecret(rawShareToken);
    const expiresAt = new Date(Date.now() + TABLE_TTL_MS);

    const [table] = await tx
      .insert(tables)
      .values({
        hostUserId: input.hostUserId,
        cartId: cart.id,
        restaurantId: restaurant.id,
        joinTokenHash,
        status: "open",
        expiresAt,
      })
      .returning();

    await tx.insert(tableMembers).values({
      tableId: table.id,
      cartId: cart.id,
      displayName: hostProfile.name?.trim() || "Host",
      diet: hostProfile.diet,
      allergens: normalizeAllergens(hostProfile.allergens),
      joinTokenHash: hashWithAuthSecret(generateRandomToken(16)),
      kind: "host",
      joinedAt: now,
    });

    return {
      table_id: table.id,
      status: table.status,
      expires_at: table.expiresAt.toISOString(),
      share_token: rawShareToken,
      share_path: `/t/${rawShareToken}`,
      restaurant,
    };
  });

  return created;
}

async function resolveActiveTableByShareToken(rawToken: string) {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    throw new AppError(404, "TABLE_NOT_FOUND", "Invalid group table link.");
  }

  const db = getDb();
  const tokenHash = hashWithAuthSecret(trimmed);
  const [table] = await db
    .select()
    .from(tables)
    .where(eq(tables.joinTokenHash, tokenHash))
    .limit(1);

  if (!table) {
    throw new AppError(404, "TABLE_NOT_FOUND", "This group table link is invalid.");
  }

  if (table.status !== "open") {
    throw new AppError(
      410,
      "TABLE_CLOSED",
      table.status === "ordered"
        ? "This group table order has already been placed."
        : "This group table has been closed by the host."
    );
  }

  if (table.expiresAt <= new Date()) {
    throw new AppError(410, "TABLE_EXPIRED", "This group table link has expired (24-hour limit).");
  }

  return table;
}

async function buildTableSnapshot(table: typeof tables.$inferSelect, currentMemberId?: string) {
  const db = getDb();
  const hostProfile = await getHostProfile(table.hostUserId);

  const [restaurant] = table.restaurantId
    ? await db
        .select({
          id: restaurants.id,
          name: restaurants.name,
          city: restaurants.city,
          cuisine: restaurants.cuisine,
          open_hours: restaurants.openHours,
          is_open: restaurants.isOpen,
          price_band: restaurants.priceBand,
        })
        .from(restaurants)
        .where(eq(restaurants.id, table.restaurantId))
        .limit(1)
    : [];

  const activeMemberRows = await db
    .select({
      id: tableMembers.id,
      displayName: tableMembers.displayName,
      diet: tableMembers.diet,
      allergens: tableMembers.allergens,
      kind: tableMembers.kind,
      joinedAt: tableMembers.joinedAt,
    })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, table.id), isNull(tableMembers.removedAt)))
    .orderBy(asc(tableMembers.joinedAt));

  const itemRows = await db
    .select({
      id: cartItems.id,
      dish_id: dishes.id,
      name: dishes.name,
      veg_type: dishes.vegType,
      jain_friendly: dishes.jainFriendly,
      allergens: dishes.allergens,
      price: dishes.price,
      quantity: cartItems.quantity,
      eater_id: cartItems.eaterId,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, table.cartId));

  const ownerRestrictions = {
    displayName: hostProfile.name?.trim() || "Host",
    diet: hostProfile.diet as Diet,
    allergens: normalizeAllergens(hostProfile.allergens) as KnownAllergen[],
  };

  const memberRestrictions = activeMemberRows.map((m) => ({
    id: m.id,
    displayName: m.displayName,
    diet: m.diet as Diet,
    allergens: normalizeAllergens(m.allergens) as KnownAllergen[],
  }));

  const memberMap = new Map(activeMemberRows.map((m) => [m.id, m]));
  const countByMember = new Map<string, number>();
  const subtotalByMember = new Map<string, number>();

  const conflicts: Array<{
    cart_item_id: string;
    dish_id: string;
    dish_name: string;
    eater_id: string | null;
    eater_name: string;
    code: string;
    message: string;
  }> = [];

  const formattedItems = itemRows.map((item) => {
    const check = checkDishForTable(
      {
        id: item.dish_id,
        name: item.name,
        vegType: item.veg_type as VegType,
        jainFriendly: item.jain_friendly,
        allergens: item.allergens,
      },
      {
        owner: ownerRestrictions,
        members: memberRestrictions,
        eaterId: item.eater_id,
      }
    );

    const eaterName = item.eater_id
      ? (memberMap.get(item.eater_id)?.displayName ?? "Removed guest")
      : "Shared (Everyone)";

    if (item.eater_id) {
      countByMember.set(item.eater_id, (countByMember.get(item.eater_id) ?? 0) + item.quantity);
      subtotalByMember.set(
        item.eater_id,
        (subtotalByMember.get(item.eater_id) ?? 0) + item.price * item.quantity
      );
    }

    if (!check.ok) {
      conflicts.push({
        cart_item_id: item.id,
        dish_id: item.dish_id,
        dish_name: item.name,
        eater_id: item.eater_id,
        eater_name: eaterName,
        code: check.code,
        message: check.message,
      });
    }

    return {
      id: item.id,
      dish_id: item.dish_id,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      line_total: item.price * item.quantity,
      eater_id: item.eater_id,
      eater_name: eaterName,
      safe: check.ok,
      conflict_reason: check.ok ? null : check.message,
    };
  });

  const formattedMembers = activeMemberRows.map((m) => ({
    id: m.id,
    display_name: m.displayName,
    diet: m.diet as Diet,
    allergens: normalizeAllergens(m.allergens),
    kind: m.kind,
    joined_at: m.joinedAt.toISOString(),
    item_count: countByMember.get(m.id) ?? 0,
    subtotal: subtotalByMember.get(m.id) ?? 0,
  }));

  const waitingMembers = formattedMembers
    .filter((m) => m.item_count === 0)
    .map((m) => m.display_name);

  const currentMember = currentMemberId
    ? (formattedMembers.find((m) => m.id === currentMemberId) ?? null)
    : null;

  let menu: Array<{
    id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    price: number;
    prep_minutes: number;
    rating: number;
    safe: boolean;
    safety_reason: string;
  }> = [];

  if (table.restaurantId) {
    const dishRows = await db
      .select({
        id: dishes.id,
        name: dishes.name,
        veg_type: dishes.vegType,
        jain_friendly: dishes.jainFriendly,
        spice_level: dishes.spiceLevel,
        allergens: dishes.allergens,
        price: dishes.price,
        prep_minutes: dishes.prepMinutes,
        rating: dishes.rating,
      })
      .from(dishes)
      .where(eq(dishes.restaurantId, table.restaurantId))
      .orderBy(asc(dishes.name));

    const personForMenu = currentMember
      ? {
          displayName: currentMember.display_name,
          diet: currentMember.diet,
          allergens: currentMember.allergens as KnownAllergen[],
        }
      : null;

    menu = dishRows.map((d) => {
      if (!personForMenu) {
        return {
          ...d,
          safe: true,
          safety_reason: "Join with your diet and allergens to check safety.",
        };
      }
      const res = checkDishForPerson(
        {
          id: d.id,
          name: d.name,
          vegType: d.veg_type as VegType,
          jainFriendly: d.jain_friendly,
          allergens: d.allergens,
        },
        personForMenu
      );
      return {
        ...d,
        safe: res.ok,
        safety_reason: res.message,
      };
    });
  }

  return {
    table_id: table.id,
    status: table.status,
    expires_at: table.expiresAt.toISOString(),
    max_members: MAX_TABLE_MEMBERS,
    max_items_per_member: MAX_ITEMS_PER_MEMBER,
    restaurant: restaurant ?? null,
    current_member: currentMember,
    members: formattedMembers,
    waiting_members: waitingMembers,
    items: formattedItems,
    total: calculateTotal(formattedItems),
    conflicts,
    menu,
  };
}

export async function getGuestTableView(rawToken: string, rawMemberToken?: string | null) {
  const table = await resolveActiveTableByShareToken(rawToken);
  const db = getDb();

  let currentMemberId: string | undefined;
  if (rawMemberToken?.trim()) {
    const memberHash = hashWithAuthSecret(rawMemberToken.trim());
    const [member] = await db
      .select({ id: tableMembers.id, removedAt: tableMembers.removedAt })
      .from(tableMembers)
      .where(and(eq(tableMembers.tableId, table.id), eq(tableMembers.joinTokenHash, memberHash)))
      .limit(1);

    if (member) {
      if (member.removedAt !== null) {
        throw new AppError(403, "MEMBER_REMOVED", "You were removed from this table by the host.");
      }
      currentMemberId = member.id;
    }
  }

  return buildTableSnapshot(table, currentMemberId);
}

export async function joinOrUpdateGuestMember(
  rawToken: string,
  input: {
    memberToken?: string | null;
    display_name: string;
    diet: Diet;
    allergens: string[];
  },
  bucketKey: string
) {
  const db = getDb();
  await enforceTableRateLimit("join", bucketKey);
  const table = await resolveActiveTableByShareToken(rawToken);
  const normalizedAllergens = normalizeAllergens(input.allergens);
  const displayName = input.display_name.trim();
  if (!displayName) {
    throw new AppError(400, "INVALID_INPUT", "Display name is required.");
  }

  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM tables WHERE id = ${table.id} FOR UPDATE`);

    if (input.memberToken?.trim()) {
      const memberHash = hashWithAuthSecret(input.memberToken.trim());
      const [existing] = await tx
        .select()
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, table.id), eq(tableMembers.joinTokenHash, memberHash)))
        .limit(1);

      if (existing) {
        if (existing.removedAt !== null) {
          throw new AppError(
            403,
            "MEMBER_REMOVED",
            "You were removed from this table by the host."
          );
        }
        await tx
          .update(tableMembers)
          .set({
            displayName,
            diet: input.diet,
            allergens: normalizedAllergens,
          })
          .where(eq(tableMembers.id, existing.id));

        return { memberId: existing.id, newMemberToken: null as string | null };
      }
    }

    const [activeCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(tableMembers)
      .where(and(eq(tableMembers.tableId, table.id), isNull(tableMembers.removedAt)));

    if ((activeCount?.count ?? 0) >= MAX_TABLE_MEMBERS) {
      throw new AppError(
        409,
        "TABLE_FULL",
        `This table already reached the maximum limit of ${MAX_TABLE_MEMBERS} members.`
      );
    }

    const rawMemberToken = generateRandomToken(32);
    const joinTokenHash = hashWithAuthSecret(rawMemberToken);

    const [createdMember] = await tx
      .insert(tableMembers)
      .values({
        tableId: table.id,
        cartId: table.cartId,
        displayName,
        diet: input.diet,
        allergens: normalizedAllergens,
        joinTokenHash,
        kind: "guest",
      })
      .returning({ id: tableMembers.id });

    return { memberId: createdMember.id, newMemberToken: rawMemberToken };
  });

  const snapshot = await buildTableSnapshot(table, outcome.memberId);
  return {
    table: snapshot,
    member_token: outcome.newMemberToken,
  };
}

async function resolveActiveGuestMember(tableId: string, rawMemberToken?: string | null) {
  if (!rawMemberToken?.trim()) {
    throw new AppError(
      401,
      "GUEST_SESSION_REQUIRED",
      "Join the table with your name and restrictions first."
    );
  }
  const db = getDb();
  const memberHash = hashWithAuthSecret(rawMemberToken.trim());
  const [member] = await db
    .select()
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.joinTokenHash, memberHash)))
    .limit(1);

  if (!member) {
    throw new AppError(
      401,
      "GUEST_SESSION_REQUIRED",
      "Guest membership not found. Join the table first."
    );
  }
  if (member.removedAt !== null) {
    throw new AppError(403, "MEMBER_REMOVED", "You were removed from this table by the host.");
  }
  return member;
}

export async function mutateGuestItem(
  rawToken: string,
  rawMemberToken: string | null | undefined,
  action: "add" | "set" | "remove",
  payload: { dish_id?: string; item_id?: string; quantity?: number },
  bucketKey: string
) {
  const db = getDb();
  await enforceTableRateLimit("add", bucketKey);
  const table = await resolveActiveTableByShareToken(rawToken);
  const member = await resolveActiveGuestMember(table.id, rawMemberToken);

  if (action === "add") {
    const dishId = payload.dish_id?.trim();
    const qty = payload.quantity ?? 1;
    if (!dishId || !Number.isInteger(qty) || qty < 1 || qty > MAX_ITEMS_PER_MEMBER) {
      throw new AppError(
        400,
        "INVALID_QUANTITY",
        `Quantity must be between 1 and ${MAX_ITEMS_PER_MEMBER}.`
      );
    }

    await db.transaction(async (tx) => {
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
          restaurantIsOpen: restaurants.isOpen,
        })
        .from(dishes)
        .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
        .where(eq(dishes.id, dishId))
        .limit(1);

      if (!dishRow) {
        throw new AppError(404, "DISH_NOT_FOUND", `Dish "${dishId}" was not found.`);
      }
      if (dishRow.restaurantId !== table.restaurantId) {
        throw new AppError(
          409,
          "DIFFERENT_RESTAURANT",
          "You can only add dishes from this table's restaurant."
        );
      }

      const openCheck = checkRestaurantOpen(dishRow.restaurantIsOpen, dishRow.restaurantName);
      if (!openCheck.ok) {
        throw new AppError(422, openCheck.code, openCheck.message);
      }

      const safety = checkDishForPerson(
        {
          id: dishRow.dishId,
          name: dishRow.dishName,
          vegType: dishRow.vegType as VegType,
          jainFriendly: dishRow.jainFriendly,
          allergens: dishRow.allergens,
        },
        {
          displayName: member.displayName,
          diet: member.diet as Diet,
          allergens: normalizeAllergens(member.allergens) as KnownAllergen[],
        }
      );

      if (!safety.ok) {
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

        const alts = suggestAlternatives({
          targetDish: {
            id: dishRow.dishId,
            vegType: dishRow.vegType as VegType,
            price: dishRow.dishPrice,
          },
          candidates: candidates.map((c) => ({
            ...c,
            vegType: c.vegType as VegType,
          })),
          owner: {
            displayName: member.displayName,
            diet: member.diet as Diet,
            allergens: normalizeAllergens(member.allergens) as KnownAllergen[],
          },
          members: [],
          limit: 3,
        });

        throw new AppError(422, safety.code, safety.message, {
          dish_id: dishRow.dishId,
          safe_alternatives: alts,
        });
      }

      const memberItems = await tx
        .select({ id: cartItems.id, dishId: cartItems.dishId, quantity: cartItems.quantity })
        .from(cartItems)
        .where(and(eq(cartItems.cartId, table.cartId), eq(cartItems.eaterId, member.id)));

      const currentTotalQty = memberItems.reduce((s, r) => s + r.quantity, 0);
      if (currentTotalQty + qty > MAX_ITEMS_PER_MEMBER) {
        throw new AppError(
          422,
          "MEMBER_ITEM_LIMIT",
          `Each member can add at most ${MAX_ITEMS_PER_MEMBER} items to a table.`
        );
      }

      const existing = memberItems.find((r) => r.dishId === dishRow.dishId);
      if (existing) {
        await tx
          .update(cartItems)
          .set({ quantity: existing.quantity + qty })
          .where(eq(cartItems.id, existing.id));
      } else {
        await tx.insert(cartItems).values({
          cartId: table.cartId,
          dishId: dishRow.dishId,
          quantity: qty,
          eaterId: member.id,
        });
      }

      await tx.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, table.cartId));
    });

    return buildTableSnapshot(table, member.id);
  }

  // set or remove existing item (strict ownership check: item.eaterId === member.id)
  const itemId = payload.item_id?.trim();
  if (!itemId) {
    throw new AppError(400, "INVALID_INPUT", "item_id is required.");
  }

  await db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, table.cartId)))
      .limit(1);

    if (!item) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", "Cart item not found at this table.");
    }

    if (item.eaterId !== member.id) {
      throw new AppError(403, "FORBIDDEN", "You can only modify your own items at this table.");
    }

    const nextQty = action === "remove" ? 0 : (payload.quantity ?? 0);
    if (!Number.isInteger(nextQty) || nextQty < 0 || nextQty > MAX_ITEMS_PER_MEMBER) {
      throw new AppError(
        400,
        "INVALID_QUANTITY",
        `Quantity must be between 0 and ${MAX_ITEMS_PER_MEMBER}.`
      );
    }

    if (nextQty === 0) {
      await tx.delete(cartItems).where(eq(cartItems.id, item.id));
    } else {
      const memberItems = await tx
        .select({ id: cartItems.id, quantity: cartItems.quantity })
        .from(cartItems)
        .where(and(eq(cartItems.cartId, table.cartId), eq(cartItems.eaterId, member.id)));

      const otherQty = memberItems
        .filter((r) => r.id !== item.id)
        .reduce((s, r) => s + r.quantity, 0);
      if (otherQty + nextQty > MAX_ITEMS_PER_MEMBER) {
        throw new AppError(
          422,
          "MEMBER_ITEM_LIMIT",
          `Each member can add at most ${MAX_ITEMS_PER_MEMBER} items to a table.`
        );
      }

      await tx.update(cartItems).set({ quantity: nextQty }).where(eq(cartItems.id, item.id));
    }

    await tx.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, table.cartId));
  });

  return buildTableSnapshot(table, member.id);
}

export async function getHostTableStatus(hostUserId: string, tableId?: string) {
  const db = getDb();
  const [table] = tableId
    ? await db
        .select()
        .from(tables)
        .where(and(eq(tables.id, tableId), eq(tables.hostUserId, hostUserId)))
        .limit(1)
    : await db
        .select()
        .from(tables)
        .where(and(eq(tables.hostUserId, hostUserId), eq(tables.status, "open")))
        .orderBy(desc(tables.createdAt))
        .limit(1);

  if (!table) {
    return null;
  }

  const snapshot = await buildTableSnapshot(table);
  return {
    table_id: snapshot.table_id,
    status: snapshot.status,
    expires_at: snapshot.expires_at,
    max_members: snapshot.max_members,
    restaurant: snapshot.restaurant,
    members: snapshot.members,
    waiting_members: snapshot.waiting_members,
    items: snapshot.items,
    total: snapshot.total,
    conflicts: snapshot.conflicts,
  };
}

export async function removeTableMember(hostUserId: string, tableId: string, memberId: string) {
  const db = getDb();
  const [table] = await db
    .select()
    .from(tables)
    .where(and(eq(tables.id, tableId), eq(tables.hostUserId, hostUserId)))
    .limit(1);

  if (!table) {
    throw new AppError(404, "TABLE_NOT_FOUND", "Table not found.");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    const [member] = await tx
      .select()
      .from(tableMembers)
      .where(and(eq(tableMembers.id, memberId), eq(tableMembers.tableId, table.id)))
      .limit(1);

    if (!member) {
      throw new AppError(404, "MEMBER_NOT_FOUND", "Member not found at this table.");
    }
    if (member.kind === "host") {
      throw new AppError(400, "CANNOT_REMOVE_HOST", "The table host cannot be removed.");
    }

    await tx.update(tableMembers).set({ removedAt: now }).where(eq(tableMembers.id, member.id));

    await tx
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, table.cartId), eq(cartItems.eaterId, member.id)));

    await tx.update(carts).set({ updatedAt: now }).where(eq(carts.id, table.cartId));
  });

  return getHostTableStatus(hostUserId, table.id);
}

export async function closeTable(hostUserId: string, tableId: string) {
  const db = getDb();
  const [updated] = await db
    .update(tables)
    .set({ status: "closed" })
    .where(and(eq(tables.id, tableId), eq(tables.hostUserId, hostUserId)))
    .returning();

  if (!updated) {
    throw new AppError(404, "TABLE_NOT_FOUND", "Table not found.");
  }

  return getHostTableStatus(hostUserId, updated.id);
}
