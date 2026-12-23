import fs from "node:fs";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { GET as getCartRoute } from "@/app/api/cart/route";
import { GET as getProfileRoute } from "@/app/api/profile/route";
import { POST as tryGuestRoute } from "@/app/api/try/route";
import { POST as mcpPostRoute } from "@/app/mcp/route";
import { getDb, getPool } from "@/server/db/client";
import { mcpCallLog, users } from "@/server/db/schema";
import { addCartItem } from "@/server/services/cart";
import { createEvalToken } from "@/server/services/auth";
import { signInternalToken } from "@/server/services/crypto";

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

describe("integration: internal gi_ token & /try guest flow (dev DB)", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  it("internal gi_ token works on /mcp (logged as client genie), isolates users, and fails on /api/cart", async () => {
    const evalA = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const evalB = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });

    // Resolve user IDs via /api/profile
    const profA = await getProfileRoute(
      new Request("http://localhost/api/profile", {
        headers: { authorization: `Bearer ${evalA.token}` },
      })
    );
    const profB = await getProfileRoute(
      new Request("http://localhost/api/profile", {
        headers: { authorization: `Bearer ${evalB.token}` },
      })
    );
    const userAId = ((await profA.json()) as { data: { user_id: string } }).data.user_id;
    const userBId = ((await profB.json()) as { data: { user_id: string } }).data.user_id;
    createdUserIds.push(userAId, userBId);

    await addCartItem(userAId, { dish_id: "D0001", quantity: 1 });

    const giTokenA = signInternalToken(userAId, 300);
    const giTokenB = signInternalToken(userBId, 300);

    // 1. /api/cart rejects gi_ token
    const apiRes = await getCartRoute(
      new Request("http://localhost/api/cart", {
        headers: { authorization: `Bearer ${giTokenA}` },
      })
    );
    expect(apiRes.status).toBe(401);

    // 2. /mcp accepts gi_ token for user B and shows empty cart (isolated from user A)
    const mcpResB = await mcpPostRoute(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${giTokenB}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "view_cart", arguments: {} },
        }),
      })
    );
    expect(mcpResB.status).toBe(200);
    const textB = await mcpResB.text();
    const dataLine = textB.split("\n").find((l) => l.startsWith("data: "));
    const payloadB = JSON.parse(dataLine ? dataLine.slice(6) : textB);
    const cartB = JSON.parse(payloadB.result.content[0].text);
    expect(cartB.items).toEqual([]);

    // 3. Wait briefly for fire-and-forget log and check client = "genie"
    await new Promise((r) => setTimeout(r, 400));
    const logs = await getDb().select().from(mcpCallLog).where(eq(mcpCallLog.userId, userBId));
    expect(logs.some((l) => l.tool === "view_cart" && l.client === "genie")).toBe(true);

    // 4. Expired & tampered gi_ tokens fail with 401 on /mcp
    const expiredToken = signInternalToken(userAId, -10);
    const expiredRes = await mcpPostRoute(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${expiredToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      })
    );
    expect(expiredRes.status).toBe(401);

    const tamperedRes = await mcpPostRoute(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${giTokenA.slice(0, -1)}x`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
      })
    );
    expect(tamperedRes.status).toBe(401);
  });

  it("POST /api/try creates a demo guest user with cookie and rejects unserved city", async () => {
    const badRes = await tryGuestRoute(
      new Request("http://localhost/api/try", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ diet: "veg", allergens: [], city: "Goa" }),
      })
    );
    expect(badRes.status).toBe(400);

    const okRes = await tryGuestRoute(
      new Request("http://localhost/api/try", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({
          diet: "jain",
          allergens: ["peanut"],
          city: "Bangalore",
          name: "Judge Guest",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      data: { user_id: string; is_demo: boolean; profile: { city: string; diet: string } };
    };
    createdUserIds.push(body.data.user_id);
    expect(body.data.is_demo).toBe(true);
    expect(body.data.profile.city).toBe("Bengaluru");
    expect(body.data.profile.diet).toBe("jain");

    const setCookie = okRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("twiggy_session=");
    const cookiePair = setCookie.split(";")[0];

    const profRes = await getProfileRoute(
      new Request("http://localhost/api/profile", {
        headers: { cookie: cookiePair },
      })
    );
    expect(profRes.status).toBe(200);
  });
});
