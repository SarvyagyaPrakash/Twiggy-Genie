import { and, desc, eq, gte, sql } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import { getDb } from "@/server/db/client";
import { conversations, llmDailyUsage, messages, users } from "@/server/db/schema";
import { isMockLlmEnabled } from "@/server/llm/mock";

const GUEST_DAILY_MESSAGE_LIMIT = 25;
const USER_DAILY_MESSAGE_LIMIT = 100;
const DEFAULT_GLOBAL_DAILY_TOKEN_BUDGET = 500_000;

export async function enforceGenieCaps(userId: string): Promise<void> {
  const db = getDb();
  const [userRow] = await db
    .select({ isDemo: users.isDemo })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const userLimit = userRow?.isDemo ? GUEST_DAILY_MESSAGE_LIMIT : USER_DAILY_MESSAGE_LIMIT;
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [msgCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .where(
      and(
        eq(conversations.userId, userId),
        eq(messages.role, "user"),
        gte(messages.createdAt, startOfDay)
      )
    );

  if ((msgCountRow?.count ?? 0) >= userLimit) {
    throw new AppError(
      429,
      "QUOTA_EXHAUSTED",
      `Daily message limit (${userLimit}) reached. Use Quick Order below or try again tomorrow.`
    );
  }

  if (isMockLlmEnabled()) {
    return;
  }

  const day = startOfDay.toISOString().slice(0, 10);
  const globalBudget = Number(
    process.env.GENIE_DAILY_TOKEN_BUDGET ?? DEFAULT_GLOBAL_DAILY_TOKEN_BUDGET
  );
  if (Number.isFinite(globalBudget) && globalBudget > 0) {
    const [usageRow] = await db
      .select({ total: sql<number>`coalesce(sum(${llmDailyUsage.tokens}), 0)::int` })
      .from(llmDailyUsage)
      .where(eq(llmDailyUsage.day, day));

    if ((usageRow?.total ?? 0) >= globalBudget) {
      throw new AppError(
        429,
        "QUOTA_EXHAUSTED",
        "Genie is resting for today because the daily token budget was reached. Use Quick Order below."
      );
    }
  }
}

export async function getOrCreateConversation(
  userId: string,
  conversationId?: string,
  firstMessage?: string
) {
  const db = getDb();
  if (conversationId) {
    const [existing] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .limit(1);
    if (!existing) {
      throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found.");
    }
    return existing;
  }

  const title = (firstMessage ?? "New order").trim().slice(0, 60) || "New order";
  const [created] = await db.insert(conversations).values({ userId, title }).returning();
  return created;
}

export async function listConversations(userId: string) {
  const db = getDb();
  return db
    .select({
      id: conversations.id,
      title: conversations.title,
      created_at: conversations.createdAt,
      updated_at: conversations.updatedAt,
    })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(30);
}

export async function getConversationWithMessages(userId: string, conversationId: string) {
  const db = getDb();
  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
    .limit(1);
  if (!conv) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found.");
  }

  const rows = await db
    .select({
      id: messages.id,
      role: messages.role,
      parts: messages.parts,
      created_at: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(messages.createdAt);

  return { conversation: conv, messages: rows };
}

export async function appendMessage(
  conversationId: string,
  role: "user" | "assistant" | "system",
  parts: Record<string, unknown>
) {
  const db = getDb();
  const [row] = await db.insert(messages).values({ conversationId, role, parts }).returning();
  await db
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(eq(conversations.id, conversationId));
  return row;
}

export async function renameConversation(userId: string, conversationId: string, title: string) {
  const db = getDb();
  const [updated] = await db
    .update(conversations)
    .set({ title: title.trim().slice(0, 80) || "Untitled", updatedAt: new Date() })
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
    .returning();
  if (!updated) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found.");
  }
  return updated;
}

export async function deleteConversation(userId: string, conversationId: string) {
  const db = getDb();
  const deleted = await db
    .delete(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
    .returning({ id: conversations.id });
  if (deleted.length === 0) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found.");
  }
}

export function resolveMcpUrl(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(/:$/, "");
  return `${proto}://${host}/mcp`;
}
