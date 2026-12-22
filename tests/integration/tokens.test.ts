import fs from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { DELETE as tokenDelete } from "@/app/api/tokens/[id]/route";
import { GET as tokensGet, POST as tokensPost } from "@/app/api/tokens/route";
import { POST as mcpPost } from "@/app/mcp/route";
import { getDb, getPool } from "@/server/db/client";
import { tokens, users } from "@/server/db/schema";
import { hashWithAuthSecret } from "@/server/services/crypto";

if ((!process.env.DATABASE_URL || !process.env.AUTH_SECRET) && fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const BASE = "http://localhost:3000";
const createdUserIds: string[] = [];

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("Missing Set-Cookie header");
  return setCookie.split(";")[0]!;
}

async function createSessionUser(tag: string) {
  const email = `toktest-${tag}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  const res = await signupPost(
    new Request(`${BASE}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({
        email,
        password: "Password123!",
        name: `Token Tester ${tag}`,
        city: "Bengaluru",
        diet: "veg",
      }),
    })
  );
  const body = await res.json();
  if (res.status !== 201) {
    throw new Error(`Signup failed: ${res.status} ${JSON.stringify(body)}`);
  }
  createdUserIds.push(body.data.user.id);
  return {
    userId: body.data.user.id as string,
    cookie: extractSessionCookie(res),
  };
}

describe("integration: MCP token management and /mcp auth (dev DB)", () => {
  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  it("requires session cookie and Origin header, rejecting Bearer and missing Origin", async () => {
    const evalRes = await evalTokenPost(
      new Request(`${BASE}/api/eval/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ city: "Bengaluru", diet: "veg", allergens: [] }),
      })
    );
    const { token: evalToken } = await evalRes.json();
    const [evalRow] = await getDb()
      .select({ userId: tokens.userId })
      .from(tokens)
      .where(eq(tokens.tokenHash, hashWithAuthSecret(evalToken)))
      .limit(1);
    if (evalRow) createdUserIds.push(evalRow.userId);

    const noAuth = await tokensGet(new Request(`${BASE}/api/tokens`, { method: "GET" }));
    expect(noAuth.status).toBe(401);

    const bearerGet = await tokensGet(
      new Request(`${BASE}/api/tokens`, {
        method: "GET",
        headers: { authorization: `Bearer ${evalToken}` },
      })
    );
    expect(bearerGet.status).toBe(401);

    const bearerPost = await tokensPost(
      new Request(`${BASE}/api/tokens`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${evalToken}`,
        },
        body: JSON.stringify({ label: "Should fail" }),
      })
    );
    expect(bearerPost.status).toBe(401);

    const { cookie } = await createSessionUser("origin");
    const noOrigin = await tokensPost(
      new Request(`${BASE}/api/tokens`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ label: "No origin" }),
      })
    );
    expect(noOrigin.status).toBe(403);
    expect((await noOrigin.json()).error.code).toBe("INVALID_ORIGIN");
  });

  it("enforces max 5 active tokens, hides secret on list, tracks throttled last_used_at, and stops working on revoke", async () => {
    const { cookie } = await createSessionUser("a");
    const userB = await createSessionUser("b");

    const createdIds: string[] = [];
    let firstPlaintext = "";
    for (let i = 1; i <= 5; i++) {
      const res = await tokensPost(
        new Request(`${BASE}/api/tokens`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie, origin: BASE },
          body: JSON.stringify({ label: `Client ${i}` }),
        })
      );
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.data.token).toEqual(expect.any(String));
      expect(body.data.label).toBe(`Client ${i}`);
      expect(new Date(body.data.expires_at).getTime()).toBeLessThanOrEqual(
        new Date("2027-03-31T23:59:59.999Z").getTime()
      );
      createdIds.push(body.data.id);
      if (i === 1) firstPlaintext = body.data.token;
    }

    // 6th active token is blocked
    const sixth = await tokensPost(
      new Request(`${BASE}/api/tokens`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie, origin: BASE },
        body: JSON.stringify({ label: "Client 6" }),
      })
    );
    expect(sixth.status).toBe(400);
    expect((await sixth.json()).error.code).toBe("TOKEN_LIMIT_REACHED");

    // GET /api/tokens never exposes plaintext or hash
    const listBefore = await tokensGet(
      new Request(`${BASE}/api/tokens`, { method: "GET", headers: { cookie } })
    );
    expect(listBefore.status).toBe(200);
    const listJson = await listBefore.json();
    expect(listJson.data.tokens).toHaveLength(5);
    expect(JSON.stringify(listJson)).not.toContain(firstPlaintext);
    for (const item of listJson.data.tokens) {
      expect(item).not.toHaveProperty("token");
      expect(item).not.toHaveProperty("tokenHash");
      expect(item.last_used_at).toBeNull();
    }

    // Use Client 1 token on /mcp twice within 1 minute; last_used_at updates once
    const mcpCall = () =>
      mcpPost(
        new Request(`${BASE}/mcp`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            authorization: `Bearer ${firstPlaintext}`,
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        })
      );

    const mcpRes1 = await mcpCall();
    expect(mcpRes1.status).toBe(200);

    const afterCall1 = await (
      await tokensGet(new Request(`${BASE}/api/tokens`, { method: "GET", headers: { cookie } }))
    ).json();
    const firstUsed1 = afterCall1.data.tokens.find(
      (t: { id: string }) => t.id === createdIds[0]
    ).last_used_at;
    expect(firstUsed1).toEqual(expect.any(String));

    const mcpRes2 = await mcpCall();
    expect(mcpRes2.status).toBe(200);

    const afterCall2 = await (
      await tokensGet(new Request(`${BASE}/api/tokens`, { method: "GET", headers: { cookie } }))
    ).json();
    const firstUsed2 = afterCall2.data.tokens.find(
      (t: { id: string }) => t.id === createdIds[0]
    ).last_used_at;
    expect(firstUsed2).toBe(firstUsed1);

    // User B cannot revoke User A's token
    const crossRevoke = await tokenDelete(
      new Request(`${BASE}/api/tokens/${createdIds[0]}`, {
        method: "DELETE",
        headers: { cookie: userB.cookie, origin: BASE },
      }),
      { params: Promise.resolve({ id: createdIds[0]! }) }
    );
    expect(crossRevoke.status).toBe(404);

    // User A revokes token -> /mcp immediately answers 401 -> 6th slot opens
    const delRes = await tokenDelete(
      new Request(`${BASE}/api/tokens/${createdIds[0]}`, {
        method: "DELETE",
        headers: { cookie, origin: BASE },
      }),
      { params: Promise.resolve({ id: createdIds[0]! }) }
    );
    expect(delRes.status).toBe(200);

    const revokedMcp = await mcpCall();
    expect(revokedMcp.status).toBe(401);
    expect(revokedMcp.headers.get("www-authenticate")).toContain("Bearer");

    const replacement = await tokensPost(
      new Request(`${BASE}/api/tokens`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie, origin: BASE },
        body: JSON.stringify({ label: "Replacement" }),
      })
    );
    expect(replacement.status).toBe(201);
  });
});
