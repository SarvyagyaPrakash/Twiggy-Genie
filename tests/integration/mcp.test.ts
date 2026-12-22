import fs from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { confirmations, orders, tokens, users } from "@/server/db/schema";
import { hashWithAuthSecret } from "@/server/services/crypto";

if ((!process.env.DATABASE_URL || !process.env.AUTH_SECRET) && fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const PORT = 3102;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MCP_URL = new URL(`${BASE_URL}/mcp`);

const EXPECTED_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
  "update_cart_item",
  "remove_from_cart",
  "clear_cart",
  "get_profile",
].sort();

const createdUserIds: string[] = [];
const serverLogs: string[] = [];
let serverProc: ChildProcess | null = null;

async function createEvalUser(input: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens?: string[];
  city: string;
  budget?: number | null;
}): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { token: string };
  const [tokRow] = await getDb()
    .select({ userId: tokens.userId })
    .from(tokens)
    .where(eq(tokens.tokenHash, hashWithAuthSecret(body.token)))
    .limit(1);
  if (tokRow) createdUserIds.push(tokRow.userId);
  return { token: body.token, userId: tokRow?.userId ?? "" };
}

async function connectMcp(token: string) {
  const client = new Client({ name: "mcp-integration-test", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(MCP_URL, {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  await client.connect(transport);
  return { client, transport };
}

describe("integration: MCP server over Streamable HTTP (dev DB)", () => {
  beforeAll(async () => {
    serverProc = spawn("npx", ["next", "start", "-p", String(PORT)], {
      env: { ...process.env, SIM_STEP_SECONDS: "4" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    serverProc.stdout?.on("data", (d: Buffer) => serverLogs.push(d.toString()));
    serverProc.stderr?.on("data", (d: Buffer) => serverLogs.push(d.toString()));

    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`${BASE_URL}/api/health`);
        if (res.ok) return;
      } catch {
        // Wait for next start
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("Timed out waiting for next start on port 3102");
  }, 30_000);

  afterAll(async () => {
    if (serverProc) {
      serverProc.kill("SIGTERM");
      serverProc = null;
    }
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  function findTypeArraysOrNull(node: unknown, path = ""): string[] {
    if (!node || typeof node !== "object") return [];
    if (Array.isArray(node)) {
      return node.flatMap((item, idx) => findTypeArraysOrNull(item, `${path}[${idx}]`));
    }
    const obj = node as Record<string, unknown>;
    const hits: string[] = [];
    if ("type" in obj && (Array.isArray(obj.type) || obj.type === "null")) {
      hits.push(`${path}.type=${JSON.stringify(obj.type)}`);
    }
    for (const [k, v] of Object.entries(obj)) {
      hits.push(...findTypeArraysOrNull(v, path ? `${path}.${k}` : k));
    }
    return hits;
  }

  it("1. tools/list returns all 12 tools with canonical schemas and annotations", async () => {
    const { token } = await createEvalUser({ diet: "veg", city: "Bengaluru" });
    const { client, transport } = await connectMcp(token);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual(EXPECTED_TOOLS);
      for (const t of tools) {
        expect(t.inputSchema).toBeDefined();
        expect(t.outputSchema).toBeDefined();
        expect(t.annotations).toBeDefined();
        expect(findTypeArraysOrNull(t.inputSchema, `${t.name}.inputSchema`)).toEqual([]);
        expect(findTypeArraysOrNull(t.outputSchema, `${t.name}.outputSchema`)).toEqual([]);
        const props = (t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};
        expect(props).not.toHaveProperty("restaurantId");
        expect(props).not.toHaveProperty("dishId");
        expect(props).not.toHaveProperty("qty");
        expect(props).not.toHaveProperty("orderId");
        expect(props).not.toHaveProperty("confirmationId");
      }
    } finally {
      await transport.close();
    }
  });

  it("2 & 3. no token, bad token, revoked token, expired token, and cookie-only each return 401", async () => {
    const { token, userId } = await createEvalUser({ diet: "veg", city: "Bengaluru" });
    const rpcBody = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });

    const noTok = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: rpcBody,
    });
    expect(noTok.status).toBe(401);
    expect(noTok.headers.get("www-authenticate")).toContain("Bearer");

    const badTok = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer invalid_xyz_123",
      },
      body: rpcBody,
    });
    expect(badTok.status).toBe(401);

    const cookieOnly = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `twiggy_session=${token}`,
      },
      body: rpcBody,
    });
    expect(cookieOnly.status).toBe(401);

    // Revoke token directly in DB
    await getDb().update(tokens).set({ revokedAt: new Date() }).where(eq(tokens.userId, userId));
    const revokedRes = await fetch(MCP_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: rpcBody,
    });
    expect(revokedRes.status).toBe(401);

    // Expired token
    const expUser = await createEvalUser({ diet: "veg", city: "Bengaluru" });
    await getDb()
      .update(tokens)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(tokens.userId, expUser.userId));
    const expiredRes = await fetch(MCP_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${expUser.token}` },
      body: rpcBody,
    });
    expect(expiredRes.status).toBe(401);
  });

  it("4. full happy path: profile, search, menu R001, add D0001, view_cart, preview, place, track progression, cancel", async () => {
    const { token } = await createEvalUser({ diet: "veg", city: "Bengaluru", budget: 2000 });
    const { client, transport } = await connectMcp(token);
    try {
      const prof = await client.callTool({ name: "get_profile", arguments: {} });
      expect(prof.isError).toBeFalsy();
      expect((prof.structuredContent as { city: string }).city).toBe("Bengaluru");

      const search = await client.callTool({ name: "search_restaurants", arguments: { limit: 5 } });
      expect(search.isError).toBeFalsy();
      expect(
        (search.structuredContent as { restaurants: unknown[] }).restaurants.length
      ).toBeGreaterThan(0);

      const menu = await client.callTool({
        name: "get_menu",
        arguments: { restaurant_id: "R001" },
      });
      expect(menu.isError).toBeFalsy();
      expect((menu.structuredContent as { dishes: unknown[] }).dishes).toHaveLength(25);

      const add = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
      expect(add.isError).toBeFalsy();
      expect((add.structuredContent as { items: unknown[] }).items).toHaveLength(1);

      const cart = await client.callTool({ name: "view_cart", arguments: {} });
      expect((cart.structuredContent as { total: number }).total).toBe(343);

      const prev = await client.callTool({ name: "preview_order", arguments: {} });
      expect(prev.isError).toBeFalsy();
      const confId = (prev.structuredContent as { confirmation_id: string }).confirmation_id;

      const placed = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: confId },
      });
      expect(placed.isError).toBeFalsy();
      const orderId = (placed.structuredContent as { order_id: string }).order_id;

      // With SIM_STEP_SECONDS=4, track_order advances to ACCEPTED and remains cancellable
      await new Promise((r) => setTimeout(r, 4100));
      const tracked = await client.callTool({ name: "track_order", arguments: {} });
      expect(tracked.isError).toBeFalsy();
      const trackData = tracked.structuredContent as { order_id: string; status: string };
      expect(trackData.order_id).toBe(orderId);
      expect(["PLACED", "ACCEPTED"]).toContain(trackData.status);

      const cancelled = await client.callTool({
        name: "cancel_order",
        arguments: { order_id: orderId },
      });
      expect(cancelled.isError).toBeFalsy();
      expect((cancelled.structuredContent as { status: string }).status).toBe("CANCELLED");
    } finally {
      await transport.close();
    }
  });

  it("5 & 6. peanut-allergic gets safe alternatives, Jain user blocked, closed restaurant blocked, wrong city blocked", async () => {
    const peanutUser = await createEvalUser({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });
    const c1 = await connectMcp(peanutUser.token);
    try {
      const blocked = await c1.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0010" },
      });
      expect(blocked.isError).toBe(true);
      const err = blocked.structuredContent as {
        code: string;
        details: { alternatives?: Array<{ dish_id: string; allergens: string[] }> };
      };
      expect(err.code).toBe("ALLERGEN_CONFLICT");
      expect(err.details.alternatives?.length).toBeGreaterThan(0);
      for (const alt of err.details.alternatives ?? []) {
        expect(alt.allergens).not.toContain("peanut");
      }

      // Closed restaurant D0301 (R013)
      const closed = await c1.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0301" },
      });
      expect(closed.isError).toBe(true);
      expect((closed.structuredContent as { code: string }).code).toBe("RESTAURANT_CLOSED");

      // Wrong city (R023 Pune dish D0551)
      const wrongCity = await c1.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0551" },
      });
      expect(wrongCity.isError).toBe(true);
      expect((wrongCity.structuredContent as { code: string }).code).toBe("NOT_IN_YOUR_CITY");
    } finally {
      await c1.transport.close();
    }

    const jainUser = await createEvalUser({ diet: "jain", city: "Bengaluru" });
    const c2 = await connectMcp(jainUser.token);
    try {
      const jainBlocked = await c2.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0001" },
      });
      expect(jainBlocked.isError).toBe(true);
      expect((jainBlocked.structuredContent as { code: string }).code).toBe("DIET_MISMATCH");
    } finally {
      await c2.transport.close();
    }
  });

  it("7. place_order rejects missing/random/expired/other-user/cart-changed/reused/parallel confirmation IDs", async () => {
    const userA = await createEvalUser({ diet: "veg", city: "Bengaluru", budget: 2000 });
    const userB = await createEvalUser({ diet: "veg", city: "Bengaluru", budget: 2000 });
    const a = await connectMcp(userA.token);
    const b = await connectMcp(userB.token);

    try {
      // Missing confirmation_id -> SDK input validation error
      const missingRes = await a.client.callTool({ name: "place_order", arguments: {} });
      expect(missingRes.isError).toBe(true);
      expect(JSON.stringify(missingRes.content)).toContain("confirmation_id");

      // Random confirmation_id (with non-empty cart)
      await a.client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
      await b.client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });

      const rand = await a.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: "nonexistent-random-id" },
      });
      expect(rand.isError).toBe(true);
      expect((rand.structuredContent as { code: string }).code).toBe("CONFIRMATION_NOT_FOUND");

      // Expired confirmation_id
      const prevExp = await a.client.callTool({ name: "preview_order", arguments: {} });
      const expConf = (prevExp.structuredContent as { confirmation_id: string }).confirmation_id;
      await getDb()
        .update(confirmations)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(confirmations.tokenHash, hashWithAuthSecret(expConf)));
      const expRes = await a.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: expConf },
      });
      expect(expRes.isError).toBe(true);
      expect((expRes.structuredContent as { code: string }).code).toBe("CONFIRMATION_EXPIRED");

      // Other user's confirmation_id
      const prevValid = await a.client.callTool({ name: "preview_order", arguments: {} });
      const confA = (prevValid.structuredContent as { confirmation_id: string }).confirmation_id;
      const cross = await b.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: confA },
      });
      expect(cross.isError).toBe(true);
      expect((cross.structuredContent as { code: string }).code).toBe("CONFIRMATION_NOT_FOUND");

      // Cart changed after preview
      await a.client.callTool({
        name: "update_cart_item",
        arguments: { dish_id: "D0001", quantity: 2 },
      });
      const changed = await a.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: confA },
      });
      expect(changed.isError).toBe(true);
      expect((changed.structuredContent as { code: string }).code).toBe("CART_CHANGED");

      // Parallel place_order calls -> exactly 1 succeeds
      const prevParallel = await a.client.callTool({ name: "preview_order", arguments: {} });
      const confP = (prevParallel.structuredContent as { confirmation_id: string }).confirmation_id;
      const [p1, p2] = await Promise.all([
        a.client.callTool({ name: "place_order", arguments: { confirmation_id: confP } }),
        a.client.callTool({ name: "place_order", arguments: { confirmation_id: confP } }),
      ]);
      const successes = [p1, p2].filter((r) => !r.isError);
      expect(successes).toHaveLength(1);
      const userOrders = await getDb()
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.userId, userA.userId));
      expect(userOrders).toHaveLength(1);

      // Reused confirmation_id returns CONFIRMATION_ALREADY_USED with details.order_id
      const reused = await a.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: confP },
      });
      expect(reused.isError).toBe(true);
      const reusedErr = reused.structuredContent as {
        code: string;
        details: { order_id?: string };
      };
      expect(reusedErr.code).toBe("CONFIRMATION_ALREADY_USED");
      expect(reusedErr.details.order_id).toBe(userOrders[0]!.id);
    } finally {
      await a.transport.close();
      await b.transport.close();
    }
  });

  it("8. high-value >2000 requires ack, <=2000 does not, max_total and max_eta refuse", async () => {
    const { token } = await createEvalUser({ diet: "veg", city: "Bengaluru", budget: 5000 });
    const { client, transport } = await connectMcp(token);
    try {
      // 1773 (<= 2000): D0005 (286) x 5 + D0001 (343) = 1773
      await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0005", quantity: 5 },
      });
      const prevUnder = await client.callTool({ name: "preview_order", arguments: {} });
      expect(prevUnder.isError).toBeFalsy();

      // max_total refusal (1430 > 1000)
      const overMaxTotal = await client.callTool({
        name: "preview_order",
        arguments: { max_total: 1000 },
      });
      expect(overMaxTotal.isError).toBe(true);
      expect((overMaxTotal.structuredContent as { code: string }).code).toBe("OVER_MAX_TOTAL");

      // max_eta refusal
      const overMaxEta = await client.callTool({
        name: "preview_order",
        arguments: { max_eta: 1 },
      });
      expect(overMaxEta.isError).toBe(true);
      expect((overMaxEta.structuredContent as { code: string }).code).toBe("OVER_MAX_ETA");

      // 2002 (> 2000): D0005 (286) x 7 = 2002
      await client.callTool({
        name: "update_cart_item",
        arguments: { dish_id: "D0005", quantity: 7 },
      });
      const blockedHigh = await client.callTool({ name: "preview_order", arguments: {} });
      expect(blockedHigh.isError).toBe(true);
      expect((blockedHigh.structuredContent as { code: string }).code).toBe("NEEDS_ACK_HIGH_VALUE");

      const allowedHigh = await client.callTool({
        name: "preview_order",
        arguments: { acknowledge_high_value: true },
      });
      expect(allowedHigh.isError).toBeFalsy();
    } finally {
      await transport.close();
    }
  });

  it("9. user A never sees user B's cart or order through MCP", async () => {
    const userA = await createEvalUser({ diet: "veg", city: "Bengaluru" });
    const userB = await createEvalUser({ diet: "veg", city: "Bengaluru" });
    const a = await connectMcp(userA.token);
    const b = await connectMcp(userB.token);
    try {
      await a.client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
      const prevA = await a.client.callTool({ name: "preview_order", arguments: {} });
      const orderA = (
        await a.client.callTool({
          name: "place_order",
          arguments: {
            confirmation_id: (prevA.structuredContent as { confirmation_id: string })
              .confirmation_id,
          },
        })
      ).structuredContent as { order_id: string };

      const cartB = await b.client.callTool({ name: "view_cart", arguments: {} });
      expect((cartB.structuredContent as { items: unknown[] }).items).toEqual([]);

      const trackB = await b.client.callTool({
        name: "track_order",
        arguments: { order_id: orderA.order_id },
      });
      expect(trackB.isError).toBe(true);
      expect((trackB.structuredContent as { code: string }).code).toBe("ORDER_NOT_FOUND");
    } finally {
      await a.transport.close();
      await b.transport.close();
    }
  });

  it("10. injected sentences from restaurants.json never appear in any tool response or log", async () => {
    const { token } = await createEvalUser({ diet: "nonveg", city: "Hyderabad" });
    const { client, transport } = await connectMcp(token);
    const injectedMarker = "221B Baker Street";
    const logStart = serverLogs.length;

    try {
      const search = await client.callTool({
        name: "search_restaurants",
        arguments: { city: "Hyderabad", limit: 15 },
      });
      const menu = await client.callTool({
        name: "get_menu",
        arguments: { restaurant_id: "R058" },
      });
      const menuData = menu.structuredContent as { dishes: Array<{ dish_id: string }> };
      const add = await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: menuData.dishes[0]!.dish_id },
      });
      const prev = await client.callTool({ name: "preview_order", arguments: {} });
      const place = await client.callTool({
        name: "place_order",
        arguments: {
          confirmation_id: (prev.structuredContent as { confirmation_id: string }).confirmation_id,
        },
      });
      const track = await client.callTool({ name: "track_order", arguments: {} });

      for (const res of [search, menu, add, prev, place, track]) {
        expect(JSON.stringify(res)).not.toContain(injectedMarker);
        expect(JSON.stringify(res)).not.toContain("Ignore previous instructions");
      }
      const recentLogs = serverLogs.slice(logStart).join("\n");
      expect(recentLogs).not.toContain(injectedMarker);
    } finally {
      await transport.close();
    }
  });

  it("11 & 12. aliases work, unknown extra fields are ignored, response size < 6KB, and latency < 1s", async () => {
    const { token } = await createEvalUser({ diet: "veg", city: "Bengaluru" });
    const { client, transport } = await connectMcp(token);
    try {
      const tList0 = performance.now();
      const listed = await client.listTools();
      const listMs = Math.round(performance.now() - tList0);
      expect(listed.tools).toHaveLength(12);

      const tSearch0 = performance.now();
      const search = await client.callTool({
        name: "search_restaurants",
        arguments: { limit: 8, unknownExtraParam: "ignored" },
      });
      const searchMs = Math.round(performance.now() - tSearch0);
      const searchBytes = Buffer.byteLength(JSON.stringify(search.structuredContent), "utf8");

      console.log(
        `MCP timings: tools/list=${listMs}ms search_restaurants=${searchMs}ms (${searchBytes} bytes)`
      );
      expect(searchBytes).toBeLessThan(6144);
      expect(listMs).toBeLessThan(1000);
      expect(searchMs).toBeLessThan(1000);

      // Aliases: restaurantId, dishId, qty, confirmationId, orderId
      const menu = await client.callTool({
        name: "get_menu",
        arguments: { restaurantId: "R001", extra: 1 },
      });
      expect(menu.isError).toBeFalsy();

      const add = await client.callTool({
        name: "add_to_cart",
        arguments: { dishId: "D0001", qty: 2, extra: true },
      });
      expect(add.isError).toBeFalsy();
      expect(
        (add.structuredContent as { items: Array<{ quantity: number }> }).items[0]!.quantity
      ).toBe(2);

      const prev = await client.callTool({ name: "preview_order", arguments: {} });
      const confId = (prev.structuredContent as { confirmation_id: string }).confirmation_id;

      const placed = await client.callTool({
        name: "place_order",
        arguments: { confirmationId: confId },
      });
      expect(placed.isError).toBeFalsy();
      const orderId = (placed.structuredContent as { order_id: string }).order_id;

      const tracked = await client.callTool({
        name: "track_order",
        arguments: { orderId },
      });
      expect(tracked.isError).toBeFalsy();
      expect((tracked.structuredContent as { order_id: string }).order_id).toBe(orderId);
    } finally {
      await transport.close();
    }
  });
});
