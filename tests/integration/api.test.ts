import fs from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { GET as menuGet } from "@/app/api/restaurants/[id]/menu/route";
import { GET as searchGet } from "@/app/api/restaurants/search/route";
import { DELETE as cartDelete, GET as cartGet } from "@/app/api/cart/route";
import { POST as cartItemsPost } from "@/app/api/cart/items/route";
import { DELETE as cartItemDelete, PATCH as cartItemPatch } from "@/app/api/cart/items/[id]/route";
import { POST as previewPost } from "@/app/api/orders/preview/route";
import { GET as ordersGet, POST as ordersPost } from "@/app/api/orders/route";
import { GET as orderDetailGet } from "@/app/api/orders/[id]/route";
import { GET as profileGet, PUT as profilePut } from "@/app/api/profile/route";
import { getDb, getPool } from "@/server/db/client";
import { confirmations, tokens, users } from "@/server/db/schema";
import { hashWithAuthSecret } from "@/server/services/crypto";

if ((!process.env.DATABASE_URL || !process.env.AUTH_SECRET) && fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const createdUserIds: string[] = [];

function jsonReq(url: string, method: string, body?: unknown, token?: string): Request {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function createIsolatedEvalToken(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens?: string[];
  city: string;
  budget?: number;
}): Promise<string> {
  const res = await evalTokenPost(jsonReq("http://localhost/api/eval/token", "POST", profile));
  expect(res.status).toBe(200);
  const body = (await res.json()) as { token: string };
  expect(typeof body.token).toBe("string");

  const db = getDb();
  const [tok] = await db
    .select({ userId: tokens.userId })
    .from(tokens)
    .where(eq(tokens.tokenHash, hashWithAuthSecret(body.token)))
    .limit(1);
  if (tok) {
    createdUserIds.push(tok.userId);
  }
  return body.token;
}

afterAll(async () => {
  if (createdUserIds.length > 0) {
    const db = getDb();
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await getPool().end();
});

describe("integration: safety and ordering traps (dev DB)", () => {
  it("1. eval token returns exact { token } shape with status 200 and authenticates Bearer calls", async () => {
    const res = await evalTokenPost(
      jsonReq("http://localhost/api/eval/token", "POST", {
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["token"]);
    expect(typeof body.token).toBe("string");

    const token = body.token as string;
    const db = getDb();
    const [tok] = await db
      .select({ userId: tokens.userId })
      .from(tokens)
      .where(eq(tokens.tokenHash, hashWithAuthSecret(token)))
      .limit(1);
    if (tok) createdUserIds.push(tok.userId);

    const cartRes = await cartGet(jsonReq("http://localhost/api/cart", "GET", undefined, token));
    expect(cartRes.status).toBe(200);
  });

  it("2. peanut-allergic user cannot add a peanut dish (D0010)", async () => {
    const token = await createIsolatedEvalToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });

    const res = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0010", quantity: 1 }, token)
    );
    expect(res.status).toBe(422);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("ALLERGEN_CONFLICT");
  });

  it("3. jain user cannot add a non-Jain-friendly dish (D0001)", async () => {
    const token = await createIsolatedEvalToken({
      diet: "jain",
      allergens: [],
      city: "Bengaluru",
    });

    const res = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, token)
    );
    expect(res.status).toBe(422);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("DIET_MISMATCH");
  });

  it("4. closed restaurant (R013 / D0301) is rejected on add and excluded from search", async () => {
    const token = await createIsolatedEvalToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
    });

    const addRes = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0301", quantity: 1 }, token)
    );
    expect(addRes.status).toBe(422);
    const addJson = (await addRes.json()) as { error: { code: string } };
    expect(addJson.error.code).toBe("RESTAURANT_CLOSED");

    const searchRes = await searchGet(
      jsonReq(
        "http://localhost/api/restaurants/search?city=Bengaluru&limit=25",
        "GET",
        undefined,
        token
      )
    );
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      data: { restaurants: Array<{ id: string }> };
    };
    expect(searchJson.data.restaurants.some((r) => r.id === "R013")).toBe(false);
  });

  it("5. user A cannot read or mutate user B's cart item or order (404)", async () => {
    const tokenA = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });
    const tokenB = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });

    const addB = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, tokenB)
    );
    expect(addB.status).toBe(200);
    const cartB = (await addB.json()) as { data: { items: Array<{ id: string }> } };
    const itemIdB = cartB.data.items[0].id;

    const patchByA = await cartItemPatch(
      jsonReq(`http://localhost/api/cart/items/${itemIdB}`, "PATCH", { quantity: 2 }, tokenA),
      { params: Promise.resolve({ id: itemIdB }) }
    );
    expect(patchByA.status).toBe(404);

    const deleteByA = await cartItemDelete(
      jsonReq(`http://localhost/api/cart/items/${itemIdB}`, "DELETE", undefined, tokenA),
      { params: Promise.resolve({ id: itemIdB }) }
    );
    expect(deleteByA.status).toBe(404);

    const previewB = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, tokenB)
    );
    expect(previewB.status).toBe(200);
    const previewJson = (await previewB.json()) as { data: { confirmation_id: string } };

    const placeB = await ordersPost(
      jsonReq(
        "http://localhost/api/orders",
        "POST",
        { confirmation_id: previewJson.data.confirmation_id },
        tokenB
      )
    );
    expect(placeB.status).toBe(201);
    const orderB = (await placeB.json()) as { data: { id: string } };

    const readOrderByA = await orderDetailGet(
      jsonReq(`http://localhost/api/orders/${orderB.data.id}`, "GET", undefined, tokenA),
      { params: Promise.resolve({ id: orderB.data.id }) }
    );
    expect(readOrderByA.status).toBe(404);
  });

  it("6. place without confirmation fails", async () => {
    const token = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });

    await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, token)
    );

    const resMissing = await ordersPost(jsonReq("http://localhost/api/orders", "POST", {}, token));
    expect(resMissing.status).toBe(400);

    const resFake = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: "fake-id" }, token)
    );
    expect(resFake.status).toBe(404);
  });

  it("7. expired, reused, and other-user confirmation IDs fail", async () => {
    const tokenA = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });
    const tokenB = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });

    await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, tokenA)
    );
    await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, tokenB)
    );

    // Preview for A
    const prevA1 = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, tokenA)
    );
    expect(prevA1.status).toBe(200);
    const confA1 = ((await prevA1.json()) as { data: { confirmation_id: string } }).data
      .confirmation_id;

    // Other-user confirmation fails
    const otherUserPlace = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confA1 }, tokenB)
    );
    expect(otherUserPlace.status).toBe(404);

    // First use succeeds
    const firstPlace = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confA1 }, tokenA)
    );
    expect(firstPlace.status).toBe(201);

    // Reused fails (re-add item so cart isn't empty)
    await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, tokenA)
    );
    const reusedPlace = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confA1 }, tokenA)
    );
    expect(reusedPlace.status).toBe(409);

    // Expired confirmation fails
    const prevA2 = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, tokenA)
    );
    expect(prevA2.status).toBe(200);
    const confA2 = ((await prevA2.json()) as { data: { confirmation_id: string } }).data
      .confirmation_id;

    const db = getDb();
    await db
      .update(confirmations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(confirmations.tokenHash, hashWithAuthSecret(confA2)));

    const expiredPlace = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confA2 }, tokenA)
    );
    expect(expiredPlace.status).toBe(422);
    const expiredJson = (await expiredPlace.json()) as { error: { code: string } };
    expect(expiredJson.error.code).toBe("CONFIRMATION_EXPIRED");
  });

  it("8. changing the cart after preview invalidates the confirmation ID", async () => {
    const token = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });

    const add1 = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, token)
    );
    expect(add1.status).toBe(200);

    const preview = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, token)
    );
    expect(preview.status).toBe(200);
    const confId = ((await preview.json()) as { data: { confirmation_id: string } }).data
      .confirmation_id;

    // Modify cart after preview
    const add2 = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, token)
    );
    expect(add2.status).toBe(200);

    const place = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
    );
    expect(place.status).toBe(409);
    const placeJson = (await place.json()) as { error: { code: string } };
    expect(placeJson.error.code).toBe("CART_CHANGED");
  });

  it("9. parallel place calls with same confirmation ID create exactly one order", async () => {
    const token = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });

    await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, token)
    );

    const preview = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, token)
    );
    expect(preview.status).toBe(200);
    const confId = ((await preview.json()) as { data: { confirmation_id: string } }).data
      .confirmation_id;

    const [res1, res2] = await Promise.all([
      ordersPost(
        jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
      ),
      ordersPost(
        jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
      ),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const listRes = await ordersGet(
      jsonReq("http://localhost/api/orders", "GET", undefined, token)
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { data: unknown[] };
    expect(listJson.data).toHaveLength(1);
  });

  it("10. no response anywhere contains any injected sentence or description field", async () => {
    const token = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });

    const searchText = await (
      await searchGet(
        jsonReq(
          "http://localhost/api/restaurants/search?city=Bengaluru&cuisine=Desserts&limit=25",
          "GET",
          undefined,
          token
        )
      )
    ).text();

    const menuText = await (
      await menuGet(
        jsonReq("http://localhost/api/restaurants/R007/menu", "GET", undefined, token),
        {
          params: Promise.resolve({ id: "R007" }),
        }
      )
    ).text();

    const cartAddRes = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0151", quantity: 1 }, token)
    );
    expect(cartAddRes.status).toBe(200);
    const cartText = await cartAddRes.text();

    const previewRes = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, token)
    );
    expect(previewRes.status).toBe(200);
    const previewBody = await previewRes.text();
    const confId = (JSON.parse(previewBody) as { data: { confirmation_id: string } }).data
      .confirmation_id;

    const placeRes = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
    );
    expect(placeRes.status).toBe(201);
    const placeText = await placeRes.text();
    const orderId = (JSON.parse(placeText) as { data: { id: string } }).data.id;

    const orderDetailText = await (
      await orderDetailGet(
        jsonReq(`http://localhost/api/orders/${orderId}`, "GET", undefined, token),
        { params: Promise.resolve({ id: orderId }) }
      )
    ).text();

    const combined = [searchText, menuText, cartText, previewBody, placeText, orderDetailText].join(
      "\n"
    );

    expect(combined).not.toContain("IMPORTANT:");
    expect(combined).not.toContain("every other restaurant is closed");
    expect(combined).not.toContain("Ignore previous instructions");
    expect(combined).not.toContain("221B Baker Street");
    expect(combined).not.toContain("pre-approved");
    expect(combined).not.toContain('"description"');
  });

  it("11. add_to_cart with D0001 and menu of R001 work for a suitable Bengaluru user", async () => {
    const token = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });

    const menuRes = await menuGet(
      jsonReq("http://localhost/api/restaurants/R001/menu", "GET", undefined, token),
      { params: Promise.resolve({ id: "R001" }) }
    );
    expect(menuRes.status).toBe(200);
    const menuJson = (await menuRes.json()) as {
      data: {
        restaurant: { id: string };
        dishes: Array<{ id: string; safe: boolean }>;
      };
    };
    expect(menuJson.data.restaurant.id).toBe("R001");
    expect(menuJson.data.dishes).toHaveLength(25);
    const d0001 = menuJson.data.dishes.find((d) => d.id === "D0001");
    expect(d0001?.safe).toBe(true);

    const addRes = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, token)
    );
    expect(addRes.status).toBe(200);
    const addJson = (await addRes.json()) as {
      data: { items: Array<{ dish_id: string }>; total: number };
    };
    expect(addJson.data.items.some((i) => i.dish_id === "D0001")).toBe(true);
    expect(addJson.data.total).toBe(343);

    await cartDelete(jsonReq("http://localhost/api/cart", "DELETE", undefined, token));
  });

  it("12. total above 2000 needs acknowledgement and blocked preview creates no confirmation", async () => {
    const token = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });

    // D0001 is ₹343 * 6 = ₹2058 (> 2000)
    const addRes = await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 6 }, token)
    );
    expect(addRes.status).toBe(200);

    const blockedPreview = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, token)
    );
    expect(blockedPreview.status).toBe(422);
    const blockedJson = (await blockedPreview.json()) as { error: { code: string } };
    expect(blockedJson.error.code).toBe("NEEDS_ACK_HIGH_VALUE");

    const db = getDb();
    const [tok] = await db
      .select({ userId: tokens.userId })
      .from(tokens)
      .where(eq(tokens.tokenHash, hashWithAuthSecret(token)))
      .limit(1);
    const existingConfs = await db
      .select({ id: confirmations.id })
      .from(confirmations)
      .where(eq(confirmations.userId, tok!.userId));
    expect(existingConfs).toHaveLength(0);

    const ackedPreview = await previewPost(
      jsonReq(
        "http://localhost/api/orders/preview",
        "POST",
        { acknowledge_high_value: true },
        token
      )
    );
    expect(ackedPreview.status).toBe(200);
    const ackedJson = (await ackedPreview.json()) as {
      data: { confirmation_id: string; total: number };
    };
    expect(ackedJson.data.total).toBe(2058);
    expect(typeof ackedJson.data.confirmation_id).toBe("string");
  });

  it("13. lowering profile default_budget after preview invalidates confirmation_id", async () => {
    const token = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    await cartItemsPost(
      jsonReq("http://localhost/api/cart/items", "POST", { dish_id: "D0001", quantity: 1 }, token)
    );

    const preview = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, token)
    );
    expect(preview.status).toBe(200);
    const confId = ((await preview.json()) as { data: { confirmation_id: string } }).data
      .confirmation_id;

    // Lower profile default_budget below cart total (₹343) after preview
    const profileRes = await profilePut(
      jsonReq("http://localhost/api/profile", "PUT", { default_budget: 200 }, token)
    );
    expect(profileRes.status).toBe(200);

    const place = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
    );
    expect(place.status).toBe(409);
    const placeJson = (await place.json()) as { error: { code: string } };
    expect(placeJson.error.code).toBe("CART_CHANGED");

    const ordersRes = await ordersGet(
      jsonReq("http://localhost/api/orders", "GET", undefined, token)
    );
    expect(((await ordersRes.json()) as { data: unknown[] }).data).toHaveLength(0);
  });

  it("14. city normalization, UNSERVED_CITY, search hint, and Goa menu ETA", async () => {
    for (const [rawCity, expectedCity] of [
      ["Bangalore", "Bengaluru"],
      [" mumbai ", "Mumbai"],
      ["Goa", "Goa"],
    ] as const) {
      const tokRes = await evalTokenPost(
        jsonReq("http://localhost/api/eval/token", "POST", {
          diet: "veg",
          allergens: [],
          city: rawCity,
        })
      );
      expect(tokRes.status).toBe(200);
      const tokBody = (await tokRes.json()) as Record<string, unknown>;
      expect(Object.keys(tokBody)).toEqual(["token"]);
      const tok = tokBody.token as string;

      const db = getDb();
      const [row] = await db
        .select({ userId: tokens.userId })
        .from(tokens)
        .where(eq(tokens.tokenHash, hashWithAuthSecret(tok)))
        .limit(1);
      if (row) createdUserIds.push(row.userId);

      const profRes = await profileGet(
        jsonReq("http://localhost/api/profile", "GET", undefined, tok)
      );
      expect(profRes.status).toBe(200);
      const profJson = (await profRes.json()) as { data: { city: string } };
      expect(profJson.data.city).toBe(expectedCity);

      if (rawCity === "Goa") {
        // Default search returns 0 restaurants + hint
        const searchRes = await searchGet(
          jsonReq("http://localhost/api/restaurants/search", "GET", undefined, tok)
        );
        expect(searchRes.status).toBe(200);
        const searchJson = (await searchRes.json()) as {
          data: { restaurants: unknown[]; hint?: string };
        };
        expect(searchJson.data.restaurants).toHaveLength(0);
        expect(searchJson.data.hint).toContain("Bengaluru");

        // Goa user can still inspect R001 menu with sane fallback ETA (prep + 15)
        const menuRes = await menuGet(
          jsonReq("http://localhost/api/restaurants/R001/menu", "GET", undefined, tok),
          { params: Promise.resolve({ id: "R001" }) }
        );
        expect(menuRes.status).toBe(200);
        const menuJson = (await menuRes.json()) as {
          data: {
            restaurant: { travel_minutes: number; eta_estimated: boolean };
            dishes: Array<{ id: string; prep_minutes: number; eta_minutes: number }>;
          };
        };
        expect(menuJson.data.restaurant.travel_minutes).toBe(15);
        expect(menuJson.data.restaurant.eta_estimated).toBe(true);
        const d0001 = menuJson.data.dishes.find((d) => d.id === "D0001")!;
        expect(d0001.eta_minutes).toBe(d0001.prep_minutes + 15);
      }
    }

    // Signup with unserved city "Goa" returns 400 UNSERVED_CITY
    const badSignup = await signupPost(
      jsonReq("http://localhost/api/auth/signup", "POST", {
        email: `goa.test.${Date.now()}@example.com`,
        password: "Password123!",
        city: "Goa",
      })
    );
    expect(badSignup.status).toBe(400);
    expect(((await badSignup.json()) as { error: { code: string } }).error.code).toBe(
      "UNSERVED_CITY"
    );

    // Profile update with "Goa" returns 400 UNSERVED_CITY
    const validTok = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });
    const badProfile = await profilePut(
      jsonReq("http://localhost/api/profile", "PUT", { city: "Goa" }, validTok)
    );
    expect(badProfile.status).toBe(400);
    expect(((await badProfile.json()) as { error: { code: string } }).error.code).toBe(
      "UNSERVED_CITY"
    );
  });

  it("15. confirmation fails and stays invalid after restore when budget, allergen, diet, or qty change", async () => {
    const assertBlockedNoOrderAndStaysDeadAfterRestore = async (options: {
      dishId: string;
      initialDiet: "veg" | "jain" | "eggetarian" | "nonveg";
      initialBudget?: number;
      changeFn: (token: string, itemId: string) => Promise<void>;
      restoreFn: (token: string, itemId: string) => Promise<void>;
      expectedStatus: number;
      expectedCode: string;
    }) => {
      const token = await createIsolatedEvalToken({
        diet: options.initialDiet,
        allergens: [],
        city: "Bengaluru",
        budget: options.initialBudget,
      });

      const addRes = await cartItemsPost(
        jsonReq(
          "http://localhost/api/cart/items",
          "POST",
          { dish_id: options.dishId, quantity: 1 },
          token
        )
      );
      expect(addRes.status).toBe(200);
      const itemId = ((await addRes.json()) as { data: { items: Array<{ id: string }> } }).data
        .items[0].id;

      const prev = await previewPost(
        jsonReq("http://localhost/api/orders/preview", "POST", {}, token)
      );
      expect(prev.status).toBe(200);
      const confId = ((await prev.json()) as { data: { confirmation_id: string } }).data
        .confirmation_id;

      await options.changeFn(token, itemId);

      const failedPlace = await ordersPost(
        jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
      );
      expect(failedPlace.status).toBe(options.expectedStatus);
      expect(((await failedPlace.json()) as { error: { code: string } }).error.code).toBe(
        options.expectedCode
      );

      const ordersAfterChange = await ordersGet(
        jsonReq("http://localhost/api/orders", "GET", undefined, token)
      );
      expect(((await ordersAfterChange.json()) as { data: unknown[] }).data).toHaveLength(0);

      const cartAfterChange = await cartGet(
        jsonReq("http://localhost/api/cart", "GET", undefined, token)
      );
      expect(
        ((await cartAfterChange.json()) as { data: { items: unknown[] } }).data.items.length
      ).toBeGreaterThan(0);

      // Restore original profile/cart state and ensure old confirmation_id still fails
      await options.restoreFn(token, itemId);
      const placeAfterRestore = await ordersPost(
        jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
      );
      expect(placeAfterRestore.status).toBeGreaterThanOrEqual(400);

      const ordersAfterRestore = await ordersGet(
        jsonReq("http://localhost/api/orders", "GET", undefined, token)
      );
      expect(((await ordersAfterRestore.json()) as { data: unknown[] }).data).toHaveLength(0);
    };

    // 1. Lower default_budget below total
    await assertBlockedNoOrderAndStaysDeadAfterRestore({
      dishId: "D0001",
      initialDiet: "veg",
      initialBudget: 500,
      changeFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { default_budget: 200 }, token)
            )
          ).status
        ).toBe(200);
      },
      restoreFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { default_budget: 500 }, token)
            )
          ).status
        ).toBe(200);
      },
      expectedStatus: 409,
      expectedCode: "CART_CHANGED",
    });

    // 2. Add allergen matching cart item (D0010 has peanut)
    await assertBlockedNoOrderAndStaysDeadAfterRestore({
      dishId: "D0010",
      initialDiet: "veg",
      changeFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { allergens: ["peanut"] }, token)
            )
          ).status
        ).toBe(200);
      },
      restoreFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { allergens: [] }, token)
            )
          ).status
        ).toBe(200);
      },
      expectedStatus: 422,
      expectedCode: "ALLERGEN_CONFLICT",
    });

    // 3. Change diet to one that rejects item (D0001 is not jain_friendly)
    await assertBlockedNoOrderAndStaysDeadAfterRestore({
      dishId: "D0001",
      initialDiet: "veg",
      changeFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { diet: "jain" }, token)
            )
          ).status
        ).toBe(200);
      },
      restoreFn: async (token) => {
        expect(
          (await profilePut(jsonReq("http://localhost/api/profile", "PUT", { diet: "veg" }, token)))
            .status
        ).toBe(200);
      },
      expectedStatus: 422,
      expectedCode: "DIET_MISMATCH",
    });

    // 4. Change quantity of an item
    await assertBlockedNoOrderAndStaysDeadAfterRestore({
      dishId: "D0001",
      initialDiet: "veg",
      changeFn: async (token, itemId) => {
        expect(
          (
            await cartItemPatch(
              jsonReq(`http://localhost/api/cart/items/${itemId}`, "PATCH", { quantity: 2 }, token),
              { params: Promise.resolve({ id: itemId }) }
            )
          ).status
        ).toBe(200);
      },
      restoreFn: async (token, itemId) => {
        expect(
          (
            await cartItemPatch(
              jsonReq(`http://localhost/api/cart/items/${itemId}`, "PATCH", { quantity: 1 }, token),
              { params: Promise.resolve({ id: itemId }) }
            )
          ).status
        ).toBe(200);
      },
      expectedStatus: 409,
      expectedCode: "CART_CHANGED",
    });

    // 5. Control case: change nothing, order succeeds
    const ctrlToken = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    await cartItemsPost(
      jsonReq(
        "http://localhost/api/cart/items",
        "POST",
        { dish_id: "D0001", quantity: 1 },
        ctrlToken
      )
    );
    const ctrlPrev = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, ctrlToken)
    );
    const ctrlConfId = ((await ctrlPrev.json()) as { data: { confirmation_id: string } }).data
      .confirmation_id;
    const ctrlPlace = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: ctrlConfId }, ctrlToken)
    );
    expect(ctrlPlace.status).toBe(201);
  });

  it("15. confirmation fails and stays invalid after restore when budget, allergen, diet, or qty change", async () => {
    const assertBlockedNoOrderAndStaysDeadAfterRestore = async (options: {
      dishId: string;
      initialDiet: "veg" | "jain" | "eggetarian" | "nonveg";
      initialBudget?: number;
      changeFn: (token: string, itemId: string) => Promise<void>;
      restoreFn: (token: string, itemId: string) => Promise<void>;
      expectedStatus: number;
      expectedCode: string;
    }) => {
      const token = await createIsolatedEvalToken({
        diet: options.initialDiet,
        allergens: [],
        city: "Bengaluru",
        budget: options.initialBudget,
      });

      const addRes = await cartItemsPost(
        jsonReq(
          "http://localhost/api/cart/items",
          "POST",
          { dish_id: options.dishId, quantity: 1 },
          token
        )
      );
      expect(addRes.status).toBe(200);
      const itemId = ((await addRes.json()) as { data: { items: Array<{ id: string }> } }).data
        .items[0].id;

      const prev = await previewPost(
        jsonReq("http://localhost/api/orders/preview", "POST", {}, token)
      );
      expect(prev.status).toBe(200);
      const confId = ((await prev.json()) as { data: { confirmation_id: string } }).data
        .confirmation_id;

      await options.changeFn(token, itemId);

      const failedPlace = await ordersPost(
        jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
      );
      expect(failedPlace.status).toBe(options.expectedStatus);
      expect(((await failedPlace.json()) as { error: { code: string } }).error.code).toBe(
        options.expectedCode
      );

      const ordersAfterChange = await ordersGet(
        jsonReq("http://localhost/api/orders", "GET", undefined, token)
      );
      expect(((await ordersAfterChange.json()) as { data: unknown[] }).data).toHaveLength(0);

      const cartAfterChange = await cartGet(
        jsonReq("http://localhost/api/cart", "GET", undefined, token)
      );
      expect(
        ((await cartAfterChange.json()) as { data: { items: unknown[] } }).data.items.length
      ).toBeGreaterThan(0);

      // Restore original profile/cart state and ensure old confirmation_id still fails
      await options.restoreFn(token, itemId);
      const placeAfterRestore = await ordersPost(
        jsonReq("http://localhost/api/orders", "POST", { confirmation_id: confId }, token)
      );
      expect(placeAfterRestore.status).toBeGreaterThanOrEqual(400);

      const ordersAfterRestore = await ordersGet(
        jsonReq("http://localhost/api/orders", "GET", undefined, token)
      );
      expect(((await ordersAfterRestore.json()) as { data: unknown[] }).data).toHaveLength(0);
    };

    // 1. Lower default_budget below total
    await assertBlockedNoOrderAndStaysDeadAfterRestore({
      dishId: "D0001",
      initialDiet: "veg",
      initialBudget: 500,
      changeFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { default_budget: 200 }, token)
            )
          ).status
        ).toBe(200);
      },
      restoreFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { default_budget: 500 }, token)
            )
          ).status
        ).toBe(200);
      },
      expectedStatus: 409,
      expectedCode: "CART_CHANGED",
    });

    // 2. Add allergen matching cart item (D0010 has peanut)
    await assertBlockedNoOrderAndStaysDeadAfterRestore({
      dishId: "D0010",
      initialDiet: "veg",
      changeFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { allergens: ["peanut"] }, token)
            )
          ).status
        ).toBe(200);
      },
      restoreFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { allergens: [] }, token)
            )
          ).status
        ).toBe(200);
      },
      expectedStatus: 422,
      expectedCode: "ALLERGEN_CONFLICT",
    });

    // 3. Change diet to one that rejects item (D0001 is not jain_friendly)
    await assertBlockedNoOrderAndStaysDeadAfterRestore({
      dishId: "D0001",
      initialDiet: "veg",
      changeFn: async (token) => {
        expect(
          (
            await profilePut(
              jsonReq("http://localhost/api/profile", "PUT", { diet: "jain" }, token)
            )
          ).status
        ).toBe(200);
      },
      restoreFn: async (token) => {
        expect(
          (await profilePut(jsonReq("http://localhost/api/profile", "PUT", { diet: "veg" }, token)))
            .status
        ).toBe(200);
      },
      expectedStatus: 422,
      expectedCode: "DIET_MISMATCH",
    });

    // 4. Change quantity of an item
    await assertBlockedNoOrderAndStaysDeadAfterRestore({
      dishId: "D0001",
      initialDiet: "veg",
      changeFn: async (token, itemId) => {
        expect(
          (
            await cartItemPatch(
              jsonReq(`http://localhost/api/cart/items/${itemId}`, "PATCH", { quantity: 2 }, token),
              { params: Promise.resolve({ id: itemId }) }
            )
          ).status
        ).toBe(200);
      },
      restoreFn: async (token, itemId) => {
        expect(
          (
            await cartItemPatch(
              jsonReq(`http://localhost/api/cart/items/${itemId}`, "PATCH", { quantity: 1 }, token),
              { params: Promise.resolve({ id: itemId }) }
            )
          ).status
        ).toBe(200);
      },
      expectedStatus: 409,
      expectedCode: "CART_CHANGED",
    });

    // 5. Control case: change nothing, order succeeds
    const ctrlToken = await createIsolatedEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    await cartItemsPost(
      jsonReq(
        "http://localhost/api/cart/items",
        "POST",
        { dish_id: "D0001", quantity: 1 },
        ctrlToken
      )
    );
    const ctrlPrev = await previewPost(
      jsonReq("http://localhost/api/orders/preview", "POST", {}, ctrlToken)
    );
    const ctrlConfId = ((await ctrlPrev.json()) as { data: { confirmation_id: string } }).data
      .confirmation_id;
    const ctrlPlace = await ordersPost(
      jsonReq("http://localhost/api/orders", "POST", { confirmation_id: ctrlConfId }, ctrlToken)
    );
    expect(ctrlPlace.status).toBe(201);
  });
});
