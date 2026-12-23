import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { POST as chatRoute } from "@/app/api/genie/chat/route";
import { POST as confirmRoute } from "@/app/api/genie/confirm/route";
import {
  DELETE as deleteConvRoute,
  GET as getConvRoute,
  PATCH as patchConvRoute,
} from "@/app/api/genie/conversations/[id]/route";
import { GET as listConvsRoute } from "@/app/api/genie/conversations/route";
import { POST as mcpPostRoute } from "@/app/mcp/route";
import { POST as tryGuestRoute } from "@/app/api/try/route";
import { getDb, getPool } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { saveConversationState } from "@/server/genie/state";
import { addCartItem } from "@/server/services/cart";
import { createEvalToken } from "@/server/services/auth";
import { previewOrder } from "@/server/services/orders";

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

describe("integration: Genie chat, confirm, conversations, and security headers (dev DB)", () => {
  const createdUserIds: string[] = [];
  const prevMock = process.env.GENIE_MOCK_LLM;
  let mcpServer: http.Server | null = null;
  let mcpBaseUrl = "";

  beforeAll(async () => {
    process.env.GENIE_MOCK_LLM = "1";
    mcpServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") headers.set(k, v);
      }
      const webReq = new Request(`http://${req.headers.host}${req.url}`, {
        method: req.method,
        headers,
        body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
      });
      const webRes = await mcpPostRoute(webReq);
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.end(buf);
    });
    await new Promise<void>((resolve) => {
      mcpServer!.listen(0, "127.0.0.1", () => {
        const addr = mcpServer!.address() as { port: number };
        mcpBaseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    process.env.GENIE_MOCK_LLM = prevMock;
    mcpServer?.close();
    if (createdUserIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  });

  it("handles JSON & SSE chat, >2000 char guard, cookie origin check, and conversation IDOR", async () => {
    const guestA = await tryGuestRoute(
      new Request(`${mcpBaseUrl}/api/try`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: mcpBaseUrl },
        body: JSON.stringify({ diet: "veg", allergens: [], city: "Bengaluru" }),
      })
    );
    const guestAData = (await guestA.json()) as { data?: { user_id: string }; error?: unknown };
    expect(guestA.status, JSON.stringify(guestAData)).toBe(200);
    const userAId = guestAData.data!.user_id;
    createdUserIds.push(userAId);
    const cookieA = (guestA.headers.get("set-cookie") ?? "").split(";")[0];

    const evalB = await createEvalToken({ diet: "veg", allergens: [], city: "Mumbai" });
    const chatBRes = await chatRoute(
      new Request(`${mcpBaseUrl}/api/genie/chat?mode=json`, {
        method: "POST",
        headers: { authorization: `Bearer ${evalB.token}`, "content-type": "application/json" },
        body: JSON.stringify({ message: "hi" }),
      })
    );
    expect(chatBRes.status).toBe(200);
    const chatBJson = (await chatBRes.json()) as { conversationId: string; quickReplies: string[] };
    expect(chatBJson.quickReplies.length).toBe(4);

    const convB = await getConvRoute(
      new Request(`${mcpBaseUrl}/api/genie/conversations/${chatBJson.conversationId}`, {
        headers: { authorization: `Bearer ${evalB.token}` },
      }),
      { params: Promise.resolve({ id: chatBJson.conversationId }) }
    );
    expect(convB.status).toBe(200);
    const convBJson = (await convB.json()) as { data: { conversation: { userId: string } } };
    createdUserIds.push(convBJson.data.conversation.userId);

    // 1. Cookie write without Origin fails (403)
    const noOrigin = await chatRoute(
      new Request(`${mcpBaseUrl}/api/genie/chat?mode=json`, {
        method: "POST",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({ message: "hi" }),
      })
    );
    expect(noOrigin.status).toBe(403);

    // 2. >2000 chars rejected (400)
    const tooLong = await chatRoute(
      new Request(`${mcpBaseUrl}/api/genie/chat?mode=json`, {
        method: "POST",
        headers: { cookie: cookieA, origin: mcpBaseUrl, "content-type": "application/json" },
        body: JSON.stringify({ message: "a".repeat(2001) }),
      })
    );
    expect(tooLong.status).toBe(400);

    // 3. Streaming SSE mode works through real MCP client + mock LLM with XSS input
    const sseRes = await chatRoute(
      new Request(`${mcpBaseUrl}/api/genie/chat`, {
        method: "POST",
        headers: { cookie: cookieA, origin: mcpBaseUrl, "content-type": "application/json" },
        body: JSON.stringify({
          message: "order <img onerror=alert(1)> <script>alert(1)</script> veg biryani under 300",
        }),
      })
    );
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get("content-type")).toContain("text/event-stream");
    const sseText = await sseRes.text();
    expect(sseText).toContain("event: done");

    const listA = await listConvsRoute(
      new Request(`${mcpBaseUrl}/api/genie/conversations`, { headers: { cookie: cookieA } })
    );
    const convAId = ((await listA.json()) as { data: Array<{ id: string }> }).data[0].id;

    // 4. IDOR: User B cannot GET, PATCH, or DELETE User A's conversation
    expect(
      (
        await getConvRoute(
          new Request(`${mcpBaseUrl}/api/genie/conversations/${convAId}`, {
            headers: { authorization: `Bearer ${evalB.token}` },
          }),
          { params: Promise.resolve({ id: convAId }) }
        )
      ).status
    ).toBe(404);
    expect(
      (
        await patchConvRoute(
          new Request(`${mcpBaseUrl}/api/genie/conversations/${convAId}`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${evalB.token}`, "content-type": "application/json" },
            body: JSON.stringify({ title: "hacked" }),
          }),
          { params: Promise.resolve({ id: convAId }) }
        )
      ).status
    ).toBe(404);
    expect(
      (
        await deleteConvRoute(
          new Request(`${mcpBaseUrl}/api/genie/conversations/${convAId}`, {
            method: "DELETE",
            headers: { authorization: `Bearer ${evalB.token}` },
          }),
          { params: Promise.resolve({ id: convAId }) }
        )
      ).status
    ).toBe(404);

    // 5. Confirm endpoint places pending order
    await addCartItem(userAId, { dish_id: "D0001", quantity: 1 });
    const prev = await previewOrder(userAId, {});
    await saveConversationState({
      conversationId: convAId,
      pendingConfirmationId: prev.confirmation_id,
      pendingCartHash: null,
      pendingExpiresAt: new Date(prev.expires_at),
      confirmedConfirmationId: null,
      confirmedAt: null,
      awaitingAck: null,
      lastDishIds: ["D0001"],
    });

    const confRes = await confirmRoute(
      new Request(`${mcpBaseUrl}/api/genie/confirm`, {
        method: "POST",
        headers: { cookie: cookieA, origin: mcpBaseUrl, "content-type": "application/json" },
        body: JSON.stringify({ conversationId: convAId, confirmationId: prev.confirmation_id }),
      })
    );
    expect(confRes.status).toBe(201);
    const confJson = (await confRes.json()) as {
      data: { order: { status: string }; state: { pendingConfirmationId: string | null } };
    };
    expect(confJson.data.order.status).toBe("PLACED");
    expect(confJson.data.state.pendingConfirmationId).toBeNull();
  });

  it("next.config.ts defines required site-wide security headers", async () => {
    const headerRules = await nextConfig.headers?.();
    const keys = (headerRules?.[0]?.headers ?? []).map((h) => h.key);
    expect(keys).toContain("X-Content-Type-Options");
    expect(keys).toContain("Referrer-Policy");
    expect(keys).toContain("X-Frame-Options");
    expect(keys).toContain("Permissions-Policy");
    expect(keys).toContain("Content-Security-Policy");
  });
});
