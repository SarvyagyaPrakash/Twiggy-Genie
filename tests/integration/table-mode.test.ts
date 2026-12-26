import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { POST as previewRoute } from "@/app/api/orders/preview/route";
import { POST as placeOrderRoute } from "@/app/api/orders/route";
import { GET as getProfileRoute } from "@/app/api/profile/route";
import {
  DELETE as guestDeleteItem,
  PATCH as guestPatchItem,
  POST as guestAddItem,
} from "@/app/api/t/[token]/items/route";
import { POST as guestJoinRoute } from "@/app/api/t/[token]/join/route";
import { GET as guestGetTableRoute } from "@/app/api/t/[token]/route";
import { POST as closeTableRoute } from "@/app/api/tables/[id]/close/route";
import { DELETE as removeMemberRoute } from "@/app/api/tables/[id]/members/[memberId]/route";
import { GET as hostGetTableRoute, POST as startTableRoute } from "@/app/api/tables/route";
import { getDb, getPool } from "@/server/db/client";
import { tables, users } from "@/server/db/schema";
import { createEvalToken } from "@/server/services/auth";
import { addCartItem, deleteCartItem } from "@/server/services/cart";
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

describe("integration: Group Table Mode safety, IDOR, expiry, close, and limits (dev DB)", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  async function makeHost(budget = 2500) {
    const ev = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget,
    });
    const profRes = await getProfileRoute(
      new Request("http://localhost/api/profile", {
        headers: { authorization: `Bearer ${ev.token}` },
      })
    );
    const userId = ((await profRes.json()) as { data: { user_id: string } }).data.user_id;
    createdUserIds.push(userId);
    await updateProfile(userId, { address_line: "Secret Host Manor 99" });
    return { token: ev.token, userId };
  }

  it("checks different guest allergens, shared dish conflicts, host preview/place, and hides private host info", async () => {
    const host = await makeHost();

    // Host adds shared D0010 (Lemon Rice, contains peanut; safe for host alone)
    const hostCart = await addCartItem(host.userId, { dish_id: "D0010", quantity: 1 });
    const sharedItemId = hostCart.items[0].id;

    // Host starts table for R001
    const startRes = await startTableRoute(
      new Request("http://localhost/api/tables", {
        method: "POST",
        headers: {
          authorization: `Bearer ${host.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ restaurant_id: "R001" }),
      })
    );
    expect(startRes.status).toBe(201);
    const startJson = (await startRes.json()) as {
      data: { table_id: string; share_token: string; share_path: string };
    };
    const shareTok = startJson.data.share_token;
    const tableId = startJson.data.table_id;

    // Guest A (peanut-allergic) joins -> flags existing shared D0010 conflict immediately
    const joinARes = await guestJoinRoute(
      new Request(`http://localhost/api/t/${shareTok}/join`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ display_name: "Aarav", diet: "veg", allergens: ["peanut"] }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(joinARes.status).toBe(200);
    const joinAJson = (await joinARes.json()) as {
      data: {
        conflicts: Array<{ dish_id: string; code: string }>;
        menu: Array<{ id: string; safe: boolean }>;
      };
      member_token: string;
    };
    const guestATok = joinAJson.member_token;
    expect(joinAJson.data.conflicts.some((c) => c.dish_id === "D0010")).toBe(true);
    expect(joinAJson.data.menu.find((m) => m.id === "D0010")?.safe).toBe(false);
    expect(joinAJson.data.menu.find((m) => m.id === "D0001")?.safe).toBe(true);

    // Privacy check: guest view never leaks host private address_line or budget
    const guestViewStr = JSON.stringify(joinAJson.data);
    expect(guestViewStr).not.toContain("Secret Host Manor 99");
    expect(guestViewStr).not.toContain("2500");

    // Guest A cannot add peanut dish D0010, can add D0001
    const blockedA = await guestAddItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          "x-table-member": guestATok,
        },
        body: JSON.stringify({ dish_id: "D0010", quantity: 1 }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(blockedA.status).toBe(422);

    const addedA = await guestAddItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          "x-table-member": guestATok,
        },
        body: JSON.stringify({ dish_id: "D0001", quantity: 1 }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(addedA.status).toBe(200);
    const guestAItemId = (
      (await addedA.json()) as { data: { items: Array<{ id: string; dish_id: string }> } }
    ).data.items.find((i) => i.dish_id === "D0001")!.id;

    // Guest B (gluten-allergic) joins -> can order D0010 (peanut, not gluten) while D0003 is unsafe
    const joinBRes = await guestJoinRoute(
      new Request(`http://localhost/api/t/${shareTok}/join`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ display_name: "Diya", diet: "veg", allergens: ["gluten"] }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(joinBRes.status).toBe(200);
    const joinBJson = (await joinBRes.json()) as {
      member_token: string;
      data: { menu: Array<{ id: string; safe: boolean }> };
    };
    const guestBTok = joinBJson.member_token;
    expect(joinBJson.data.menu.find((m) => m.id === "D0003")?.safe).toBe(false);
    expect(joinBJson.data.menu.find((m) => m.id === "D0010")?.safe).toBe(true);

    const addedB = await guestAddItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          "x-table-member": guestBTok,
        },
        body: JSON.stringify({ dish_id: "D0010", quantity: 1 }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(addedB.status).toBe(200);

    // Guest B cannot edit or delete Guest A's item (403 FORBIDDEN)
    const idorPatch = await guestPatchItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          "x-table-member": guestBTok,
        },
        body: JSON.stringify({ item_id: guestAItemId, quantity: 3 }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(idorPatch.status).toBe(403);

    const idorDelete = await guestDeleteItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "DELETE",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          "x-table-member": guestBTok,
        },
        body: JSON.stringify({ item_id: guestAItemId }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(idorDelete.status).toBe(403);

    // Host preview blocks while shared D0010 conflicts with Aarav's peanut allergy
    const blockedPreview = await previewRoute(
      new Request("http://localhost/api/orders/preview", {
        method: "POST",
        headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(blockedPreview.status).toBe(422);

    // Host removes conflicting shared item -> preview succeeds with per-person eater_name
    await deleteCartItem(host.userId, sharedItemId);
    const okPreview = await previewRoute(
      new Request("http://localhost/api/orders/preview", {
        method: "POST",
        headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(okPreview.status).toBe(200);
    const okPrevJson = (await okPreview.json()) as {
      data: {
        confirmation_id: string;
        items: Array<{ dish_id: string; eater_name?: string }>;
      };
    };
    expect(okPrevJson.data.items.some((i) => i.eater_name === "Aarav")).toBe(true);
    expect(okPrevJson.data.items.some((i) => i.eater_name === "Diya")).toBe(true);

    // Host places order -> marks table ordered & guest view now returns 410 TABLE_CLOSED
    const placeRes = await placeOrderRoute(
      new Request("http://localhost/api/orders", {
        method: "POST",
        headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" },
        body: JSON.stringify({ confirmation_id: okPrevJson.data.confirmation_id }),
      })
    );
    expect(placeRes.status).toBe(201);

    const afterOrderView = await guestGetTableRoute(
      new Request(`http://localhost/api/t/${shareTok}`),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(afterOrderView.status).toBe(410);
    expect(tableId).toBeTruthy();
  });

  it("enforces member cap (8), item cap (20), guest removal, token guessing, close, and expiry", async () => {
    const host = await makeHost();
    const otherHost = await makeHost();

    // Random token guessing -> 404
    const randomTok = crypto.randomBytes(24).toString("hex");
    const badRes = await guestGetTableRoute(new Request(`http://localhost/api/t/${randomTok}`), {
      params: Promise.resolve({ token: randomTok }),
    });
    expect(badRes.status).toBe(404);

    // Host starts table at R001
    const startRes = await startTableRoute(
      new Request("http://localhost/api/tables", {
        method: "POST",
        headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" },
        body: JSON.stringify({ restaurant_id: "R001" }),
      })
    );
    const { table_id: tableId, share_token: shareTok } = (
      (await startRes.json()) as { data: { table_id: string; share_token: string } }
    ).data;

    // Host counts as member 1; add 7 guests to hit max 8
    const guestTokens: string[] = [];
    for (let i = 2; i <= 8; i += 1) {
      const jr = await guestJoinRoute(
        new Request(`http://localhost/api/t/${shareTok}/join`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost" },
          body: JSON.stringify({ display_name: `Guest ${i}`, diet: "veg", allergens: [] }),
        }),
        { params: Promise.resolve({ token: shareTok }) }
      );
      expect(jr.status).toBe(200);
      guestTokens.push(((await jr.json()) as { member_token: string }).member_token);
    }

    // 9th member -> 409 TABLE_FULL
    const fullRes = await guestJoinRoute(
      new Request(`http://localhost/api/t/${shareTok}/join`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ display_name: "Guest 9", diet: "veg", allergens: [] }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(fullRes.status).toBe(409);

    // Guest 2 hits >20 item limit
    const add20 = await guestAddItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          "x-table-member": guestTokens[0],
        },
        body: JSON.stringify({ dish_id: "D0001", quantity: 20 }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(add20.status).toBe(200);

    const over20 = await guestAddItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          "x-table-member": guestTokens[0],
        },
        body: JSON.stringify({ dish_id: "D0002", quantity: 1 }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(over20.status).toBe(422);

    // Host checks status & removes Guest 2 -> Guest 2 loses access immediately
    const hostStatusRes = await hostGetTableRoute(
      new Request("http://localhost/api/tables", {
        headers: { authorization: `Bearer ${host.token}` },
      })
    );
    const hostStatus = (await hostStatusRes.json()) as {
      data: { members: Array<{ id: string; kind: string }>; waiting_members: string[] };
    };
    expect(hostStatus.data.waiting_members.length).toBeGreaterThan(0);
    const guest2Id = hostStatus.data.members.find((m) => m.kind === "guest")!.id;

    // Another user cannot remove a member from host's table (IDOR -> 404)
    const idorRemove = await removeMemberRoute(
      new Request(`http://localhost/api/tables/${tableId}/members/${guest2Id}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${otherHost.token}` },
      }),
      { params: Promise.resolve({ id: tableId, memberId: guest2Id }) }
    );
    expect(idorRemove.status).toBe(404);

    const realRemove = await removeMemberRoute(
      new Request(`http://localhost/api/tables/${tableId}/members/${guest2Id}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${host.token}` },
      }),
      { params: Promise.resolve({ id: tableId, memberId: guest2Id }) }
    );
    expect(realRemove.status).toBe(200);

    const removedAccess = await guestGetTableRoute(
      new Request(`http://localhost/api/t/${shareTok}`, {
        headers: { "x-table-member": guestTokens[0] },
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(removedAccess.status).toBe(403);

    // Expiry check -> 410 TABLE_EXPIRED
    await getDb()
      .update(tables)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(tables.id, tableId));
    const expiredRes = await guestGetTableRoute(new Request(`http://localhost/api/t/${shareTok}`), {
      params: Promise.resolve({ token: shareTok }),
    });
    expect(expiredRes.status).toBe(410);

    // Close check -> 410 TABLE_CLOSED
    const closeRes = await closeTableRoute(
      new Request(`http://localhost/api/tables/${tableId}/close`, {
        method: "POST",
        headers: { authorization: `Bearer ${host.token}` },
      }),
      { params: Promise.resolve({ id: tableId }) }
    );
    expect(closeRes.status).toBe(200);
    const closedView = await guestGetTableRoute(new Request(`http://localhost/api/t/${shareTok}`), {
      params: Promise.resolve({ token: shareTok }),
    });
    expect(closedView.status).toBe(410);
  });

  it("refuses foreign or missing Origin on guest table writes (403) while own Origin works", async () => {
    const host = await makeHost();
    const startRes = await startTableRoute(
      new Request("http://localhost/api/tables", {
        method: "POST",
        headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" },
        body: JSON.stringify({ restaurant_id: "R001" }),
      })
    );
    expect(startRes.status).toBe(201);
    const { share_token: shareTok } = (
      (await startRes.json()) as {
        data: { share_token: string };
      }
    ).data;

    // Foreign Origin on /join -> 403
    const foreignJoin = await guestJoinRoute(
      new Request(`http://localhost/api/t/${shareTok}/join`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://evil.example" },
        body: JSON.stringify({ display_name: "Mallory", diet: "veg", allergens: [] }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(foreignJoin.status).toBe(403);

    // Missing Origin on /join -> 403
    const missingJoin = await guestJoinRoute(
      new Request(`http://localhost/api/t/${shareTok}/join`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ display_name: "Mallory", diet: "veg", allergens: [] }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(missingJoin.status).toBe(403);

    // Own Origin on /join -> 200
    const ownJoin = await guestJoinRoute(
      new Request(`http://localhost/api/t/${shareTok}/join`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ display_name: "Priya", diet: "veg", allergens: [] }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(ownJoin.status).toBe(200);
    const memberTok = ((await ownJoin.json()) as { member_token: string }).member_token;

    // Foreign Origin on POST/PATCH/DELETE /items -> 403
    const foreignPost = await guestAddItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          "x-table-member": memberTok,
        },
        body: JSON.stringify({ dish_id: "D0001", quantity: 1 }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(foreignPost.status).toBe(403);

    const foreignPatch = await guestPatchItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          "x-table-member": memberTok,
        },
        body: JSON.stringify({ item_id: "00000000-0000-0000-0000-000000000001", quantity: 2 }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(foreignPatch.status).toBe(403);

    const foreignDelete = await guestDeleteItem(
      new Request(`http://localhost/api/t/${shareTok}/items`, {
        method: "DELETE",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          "x-table-member": memberTok,
        },
        body: JSON.stringify({ item_id: "00000000-0000-0000-0000-000000000001" }),
      }),
      { params: Promise.resolve({ token: shareTok }) }
    );
    expect(foreignDelete.status).toBe(403);
  });
});
