import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import { getDb } from "@/server/db/client";
import { tokens } from "@/server/db/schema";
import { generateRandomToken, hashWithAuthSecret } from "@/server/services/crypto";

export const MAX_ACTIVE_TOKENS = 5;
export const TOKEN_TTL_DAYS = 90;
export const TOKEN_HARD_CAP = new Date("2027-03-31T23:59:59.999Z");

export function computeTokenExpiry(now = new Date()): Date {
  if (now.getTime() >= TOKEN_HARD_CAP.getTime()) {
    throw new AppError(400, "TOKEN_CAP_REACHED", "New tokens cannot expire after 2027-03-31.");
  }
  const ninetyDays = new Date(now.getTime() + TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  return ninetyDays.getTime() <= TOKEN_HARD_CAP.getTime()
    ? ninetyDays
    : new Date(TOKEN_HARD_CAP.getTime());
}

export async function createMcpToken(userId: string, label: string) {
  const db = getDb();
  const now = new Date();
  const expiresAt = computeTokenExpiry(now);
  const rawToken = generateRandomToken();
  const tokenHash = hashWithAuthSecret(rawToken);

  const created = await db.transaction(async (tx) => {
    // Lock the user row so concurrent token creations cannot exceed 5 active tokens.
    await tx.execute(sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`);

    const [countRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(tokens)
      .where(
        and(
          eq(tokens.userId, userId),
          eq(tokens.kind, "bearer"),
          isNull(tokens.revokedAt),
          gt(tokens.expiresAt, now)
        )
      );

    if ((countRow?.count ?? 0) >= MAX_ACTIVE_TOKENS) {
      throw new AppError(
        400,
        "TOKEN_LIMIT_REACHED",
        "You can have at most 5 active tokens. Revoke an unused token first.",
        { max_active: MAX_ACTIVE_TOKENS }
      );
    }

    const [row] = await tx
      .insert(tokens)
      .values({
        userId,
        tokenHash,
        kind: "bearer",
        label,
        expiresAt,
      })
      .returning({
        id: tokens.id,
        label: tokens.label,
        expiresAt: tokens.expiresAt,
        createdAt: tokens.createdAt,
      });

    return row;
  });

  return {
    id: created.id,
    label: created.label ?? label,
    token: rawToken,
    expires_at: created.expiresAt.toISOString(),
    created_at: created.createdAt.toISOString(),
  };
}

export async function listMcpTokens(userId: string) {
  const db = getDb();
  const rows = await db
    .select({
      id: tokens.id,
      label: tokens.label,
      createdAt: tokens.createdAt,
      lastUsedAt: tokens.lastUsedAt,
      expiresAt: tokens.expiresAt,
      revokedAt: tokens.revokedAt,
    })
    .from(tokens)
    .where(and(eq(tokens.userId, userId), eq(tokens.kind, "bearer")))
    .orderBy(desc(tokens.createdAt));

  return {
    tokens: rows.map((row) => ({
      id: row.id,
      label: row.label,
      created_at: row.createdAt.toISOString(),
      last_used_at: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
      expires_at: row.expiresAt.toISOString(),
      revoked_at: row.revokedAt ? row.revokedAt.toISOString() : null,
    })),
  };
}

export async function revokeMcpToken(userId: string, tokenId: string) {
  const db = getDb();
  const [existing] = await db
    .select({
      id: tokens.id,
      revokedAt: tokens.revokedAt,
    })
    .from(tokens)
    .where(and(eq(tokens.id, tokenId), eq(tokens.userId, userId), eq(tokens.kind, "bearer")))
    .limit(1);

  if (!existing) {
    throw new AppError(404, "TOKEN_NOT_FOUND", "Token not found.");
  }

  let revokedAt = existing.revokedAt;
  if (!revokedAt) {
    const [updated] = await db
      .update(tokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(tokens.id, tokenId), eq(tokens.userId, userId)))
      .returning({ revokedAt: tokens.revokedAt });
    revokedAt = updated?.revokedAt ?? new Date();
  }

  return {
    id: existing.id,
    revoked_at: revokedAt.toISOString(),
  };
}
