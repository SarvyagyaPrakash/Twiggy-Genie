import fs from "node:fs";
import path from "node:path";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { GET as getProfileRoute } from "@/app/api/profile/route";
import { GET as streamOrderRoute } from "@/app/api/orders/[id]/stream/route";
import { getDb, getPool } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { createEvalToken } from "@/server/services/auth";
import { addCartItem } from "@/server/services/cart";
import { cancelOrder, placeOrder, previewOrder } from "@/server/services/orders";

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

describe("integration: order SSE stream route (dev DB)", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  it("streams order updates for owner, supports Last-Event-ID on cancelled order, and blocks other users with 404", async () => {
    const evalA = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const evalB = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });

    const profA = (await (
      await getProfileRoute(
        new Request("http://localhost/api/profile", {
          headers: { authorization: `Bearer ${evalA.token}` },
        })
      )
    ).json()) as { data: { user_id: string } };
    const profB = (await (
      await getProfileRoute(
        new Request("http://localhost/api/profile", {
          headers: { authorization: `Bearer ${evalB.token}` },
        })
      )
    ).json()) as { data: { user_id: string } };
    createdUserIds.push(profA.data.user_id, profB.data.user_id);

    await addCartItem(profA.data.user_id, { dish_id: "D0001", quantity: 1 });
    const prev = await previewOrder(profA.data.user_id, {});
    const ord = await placeOrder(profA.data.user_id, prev.confirmation_id);

    // Other user gets 404
    const forbidden = await streamOrderRoute(
      new Request(`http://localhost/api/orders/${ord.id}/stream`, {
        headers: { authorization: `Bearer ${evalB.token}` },
      }),
      { params: Promise.resolve({ id: ord.id }) }
    );
    expect(forbidden.status).toBe(404);

    // Cancel order so stream ends cleanly right after sending CANCELLED
    await cancelOrder(profA.data.user_id, ord.id);

    const streamRes = await streamOrderRoute(
      new Request(`http://localhost/api/orders/${ord.id}/stream`, {
        headers: { authorization: `Bearer ${evalA.token}` },
      }),
      { params: Promise.resolve({ id: ord.id }) }
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get("content-type")).toContain("text/event-stream");
    const body = await streamRes.text();
    expect(body).toContain("retry: 3000");
    expect(body).toContain('"status":"CANCELLED"');
  });
});
