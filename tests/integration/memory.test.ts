import fs from "node:fs";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { POST as reorderRoute } from "@/app/api/orders/[id]/reorder/route";
import { GET as getProfileRoute } from "@/app/api/profile/route";
import { getDb, getPool } from "@/server/db/client";
import { orders, users } from "@/server/db/schema";
import { createEvalToken } from "@/server/services/auth";
import { addCartItem } from "@/server/services/cart";
import { recallUsual } from "@/server/services/memory";
import { placeOrder, previewOrder } from "@/server/services/orders";
import { updateProfile } from "@/server/services/profile";

function loadEnvLocal() {
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (!m) continue;
    const key = m[1].trim();
    const val = m[2].trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

describe("integration: recall_usual preference memory and safe reorder (dev DB)", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  it("handles empty history honestly, recalls usual by frequency/fuzzy match, and re-checks reorder safety", async () => {
    const ev = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const profRes = await getProfileRoute(
      new Request("http://localhost/api/profile", {
        headers: { authorization: `Bearer ${ev.token}` },
      })
    );
    const userId = ((await profRes.json()) as { data: { user_id: string } }).data.user_id;
    createdUserIds.push(userId);

    // 1. Empty history
    const emptyMem = await recallUsual(userId);
    expect(emptyMem.has_history).toBe(false);
    expect(emptyMem.restaurants).toEqual([]);

    // 2. Place an order with D0010 (peanut) and mark DELIVERED
    await addCartItem(userId, { dish_id: "D0010", quantity: 1 });
    const prev = await previewOrder(userId, {});
    const ord = await placeOrder(userId, prev.confirmation_id);
    await getDb().update(orders).set({ status: "DELIVERED" }).where(eq(orders.id, ord.id));

    // 3. Fuzzy match recallUsual ("Chat Hub" typo for "Chaat Hub 1")
    const found = await recallUsual(userId, "Chat Hub");
    expect(found.has_history).toBe(true);
    expect(found.restaurants[0].restaurant_id).toBe("R001");
    expect(found.restaurants[0].usual_basket[0].dish_id).toBe("D0010");

    // 4. Reorder succeeds while profile still allows peanut
    const okReorder = await reorderRoute(
      new Request(`http://localhost/api/orders/${ord.id}/reorder`, {
        method: "POST",
        headers: { authorization: `Bearer ${ev.token}` },
      }),
      { params: Promise.resolve({ id: ord.id }) }
    );
    expect(okReorder.status).toBe(200);

    // 5. User adds peanut allergen -> Reorder is blocked with reason
    await updateProfile(userId, { allergens: ["peanut"] });
    const blockedReorder = await reorderRoute(
      new Request(`http://localhost/api/orders/${ord.id}/reorder`, {
        method: "POST",
        headers: { authorization: `Bearer ${ev.token}` },
      }),
      { params: Promise.resolve({ id: ord.id }) }
    );
    expect(blockedReorder.status).toBe(422);
    const blockedBody = (await blockedReorder.json()) as {
      error: { code: string; details: { blocked_items: Array<{ code: string }> } };
    };
    expect(blockedBody.error.code).toBe("REORDER_BLOCKED");
    expect(blockedBody.error.details.blocked_items[0].code).toBe("ALLERGEN_CONFLICT");
  });
});
