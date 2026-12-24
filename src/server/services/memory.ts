import { and, desc, eq, inArray } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import { getDb } from "@/server/db/client";
import { orderItems, orders, restaurants } from "@/server/db/schema";
import { addCartItem, clearCart } from "@/server/services/cart";

export interface UsualBasketItem {
  dish_id: string;
  name: string;
  quantity: number;
  price: number;
}

export interface UsualRestaurantSummary {
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  order_count: number;
  last_ordered_at: string;
  usual_basket: UsualBasketItem[];
  match_score?: number;
}

export interface RecallUsualResult {
  has_history: boolean;
  message: string;
  restaurants: UsualRestaurantSummary[];
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function fuzzyScoreRestaurant(name: string, hint: string): number {
  const cleanName = name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cleanHint = hint
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleanHint || !cleanName) return 0;
  if (cleanName === cleanHint) return 1;
  if (cleanName.includes(cleanHint) || cleanHint.includes(cleanName)) return 0.9;

  const hintWords = cleanHint.split(" ").filter((w) => w.length >= 2);
  const nameWords = cleanName.split(" ").filter((w) => w.length >= 2);
  if (hintWords.length === 0 || nameWords.length === 0) return 0;

  let bestWordScore = 0;
  for (const hw of hintWords) {
    for (const nw of nameWords) {
      if (nw.includes(hw) || hw.includes(nw)) {
        bestWordScore = Math.max(bestWordScore, 0.8);
      } else {
        const dist = editDistance(hw, nw);
        const maxLen = Math.max(hw.length, nw.length);
        const sim = maxLen > 0 ? 1 - dist / maxLen : 0;
        if (dist <= 2 || sim >= 0.65) {
          bestWordScore = Math.max(bestWordScore, sim * 0.78);
        }
      }
    }
  }
  return Number(bestWordScore.toFixed(3));
}

export async function recallUsual(
  userId: string,
  restaurantHint?: string
): Promise<RecallUsualResult> {
  const db = getDb();
  const orderRows = await db
    .select({
      id: orders.id,
      restaurantId: orders.restaurantId,
      restaurantName: restaurants.name,
      city: restaurants.city,
      placedAt: orders.placedAt,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.userId, userId), eq(orders.status, "DELIVERED")))
    .orderBy(desc(orders.placedAt));

  if (orderRows.length === 0) {
    return {
      has_history: false,
      message: "No past delivered orders found yet. Tell me what you feel like ordering today.",
      restaurants: [],
    };
  }

  const orderIds = orderRows.map((o) => o.id);
  const itemRows = await db
    .select({
      orderId: orderItems.orderId,
      dishId: orderItems.dishId,
      dishName: orderItems.dishNameSnapshot,
      price: orderItems.priceSnapshot,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds));

  const itemsByOrder = new Map<string, UsualBasketItem[]>();
  for (const row of itemRows) {
    const list = itemsByOrder.get(row.orderId) ?? [];
    list.push({
      dish_id: row.dishId,
      name: row.dishName,
      quantity: row.quantity,
      price: row.price,
    });
    itemsByOrder.set(row.orderId, list);
  }

  const byRestaurant = new Map<
    string,
    {
      restaurant_id: string;
      restaurant_name: string;
      city: string;
      order_count: number;
      last_ordered_at: Date;
      baskets: Map<string, { count: number; items: UsualBasketItem[] }>;
    }
  >();

  for (const ord of orderRows) {
    const items = itemsByOrder.get(ord.id) ?? [];
    const sig = [...items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => `${i.dish_id}:${i.quantity}`)
      .join(",");

    let bucket = byRestaurant.get(ord.restaurantId);
    if (!bucket) {
      bucket = {
        restaurant_id: ord.restaurantId,
        restaurant_name: ord.restaurantName,
        city: ord.city,
        order_count: 0,
        last_ordered_at: ord.placedAt,
        baskets: new Map(),
      };
      byRestaurant.set(ord.restaurantId, bucket);
    }
    bucket.order_count += 1;
    if (ord.placedAt > bucket.last_ordered_at) {
      bucket.last_ordered_at = ord.placedAt;
    }
    if (items.length > 0) {
      const existingBasket = bucket.baskets.get(sig);
      if (existingBasket) {
        existingBasket.count += 1;
      } else {
        bucket.baskets.set(sig, { count: 1, items });
      }
    }
  }

  const summaries: UsualRestaurantSummary[] = [...byRestaurant.values()].map((b) => {
    const topBasket = [...b.baskets.values()].sort((x, y) => y.count - x.count)[0];
    return {
      restaurant_id: b.restaurant_id,
      restaurant_name: b.restaurant_name,
      city: b.city,
      order_count: b.order_count,
      last_ordered_at: b.last_ordered_at.toISOString(),
      usual_basket: topBasket?.items ?? [],
    };
  });

  if (restaurantHint?.trim()) {
    const hint = restaurantHint.trim();
    const scored = summaries
      .map((s) => ({ ...s, match_score: fuzzyScoreRestaurant(s.restaurant_name, hint) }))
      .sort((a, b) => (b.match_score ?? 0) - (a.match_score ?? 0) || b.order_count - a.order_count);
    const matched = scored.filter((s) => (s.match_score ?? 0) >= 0.5);
    if (matched.length === 0) {
      return {
        has_history: true,
        message: `No past delivered orders matched "${hint}". Showing your most frequent past restaurants instead.`,
        restaurants: scored.slice(0, 5),
      };
    }
    return {
      has_history: true,
      message: `Found ${matched.length} matching restaurant(s) in your past delivered orders.`,
      restaurants: matched.slice(0, 5),
    };
  }

  summaries.sort(
    (a, b) => b.order_count - a.order_count || b.last_ordered_at.localeCompare(a.last_ordered_at)
  );

  return {
    has_history: true,
    message: `Found ${orderRows.length} delivered order(s) across ${summaries.length} restaurant(s).`,
    restaurants: summaries.slice(0, 5),
  };
}

export interface BlockedReorderItem {
  dish_id: string;
  name: string;
  code: string;
  message: string;
}

export async function reorderFromOrder(userId: string, orderId: string) {
  const db = getDb();
  const [orderRow] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!orderRow) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found.");
  }

  const pastItems = await db
    .select({
      dishId: orderItems.dishId,
      dishName: orderItems.dishNameSnapshot,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderRow.id));

  if (pastItems.length === 0) {
    throw new AppError(400, "EMPTY_ORDER", "This order has no items to reorder.");
  }

  await clearCart(userId);

  const addedItems: Array<{ dish_id: string; name: string; quantity: number }> = [];
  const blockedItems: BlockedReorderItem[] = [];
  let latestCart = null;

  for (const item of pastItems) {
    try {
      latestCart = await addCartItem(userId, {
        dish_id: item.dishId,
        quantity: item.quantity,
        replace: addedItems.length === 0,
      });
      addedItems.push({
        dish_id: item.dishId,
        name: item.dishName,
        quantity: item.quantity,
      });
    } catch (err) {
      blockedItems.push({
        dish_id: item.dishId,
        name: item.dishName,
        code: err instanceof AppError ? err.code : "SAFETY_BLOCKED",
        message: err instanceof Error ? err.message : "Item blocked by current safety rules.",
      });
    }
  }

  if (addedItems.length === 0) {
    throw new AppError(
      422,
      "REORDER_BLOCKED",
      blockedItems[0]?.message ??
        "None of the items from this order can be reordered safely today.",
      { blocked_items: blockedItems }
    );
  }

  return {
    added_items: addedItems,
    blocked_items: blockedItems,
    cart: latestCart,
  };
}
