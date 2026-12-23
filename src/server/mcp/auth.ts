import { OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { tokens, users } from "@/server/db/schema";
import { hashWithAuthSecret, verifyInternalToken } from "@/server/services/crypto";

const LAST_USED_THROTTLE_MS = 60_000;

export async function verifyMcpToken(
  _req: Request,
  bearerToken?: string
): Promise<AuthInfo | undefined> {
  const token = bearerToken?.trim();
  if (!token) {
    throw new OAuthError(OAuthErrorCode.InvalidToken, "Valid Bearer token required.");
  }

  if (token.startsWith("gi_")) {
    const internal = verifyInternalToken(token);
    if (!internal) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "Valid Bearer token required.");
    }
    return {
      token,
      clientId: internal.userId,
      scopes: [],
      expiresAt: internal.exp,
      extra: {
        userId: internal.userId,
        tokenId: "internal",
        client: "genie",
      },
    };
  }

  const tokenHash = hashWithAuthSecret(token);
  const db = getDb();
  const now = new Date();

  const [row] = await db
    .select({
      tokenId: tokens.id,
      userId: users.id,
      expiresAt: tokens.expiresAt,
      lastUsedAt: tokens.lastUsedAt,
    })
    .from(tokens)
    .innerJoin(users, eq(tokens.userId, users.id))
    .where(
      and(
        eq(tokens.tokenHash, tokenHash),
        eq(tokens.kind, "bearer"),
        isNull(tokens.revokedAt),
        gt(tokens.expiresAt, now)
      )
    )
    .limit(1);

  if (!row) {
    throw new OAuthError(OAuthErrorCode.InvalidToken, "Valid Bearer token required.");
  }

  // Throttle last_used_at updates to at most once per minute per token.
  const oneMinuteAgo = new Date(now.getTime() - LAST_USED_THROTTLE_MS);
  if (!row.lastUsedAt || row.lastUsedAt <= oneMinuteAgo) {
    await db
      .update(tokens)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(tokens.id, row.tokenId),
          or(isNull(tokens.lastUsedAt), lt(tokens.lastUsedAt, oneMinuteAgo))
        )
      )
      .catch(() => {});
  }

  return {
    token,
    clientId: row.userId,
    scopes: [],
    // AuthInfo.expiresAt is in Unix seconds (withMcpAuth compares <= Date.now() / 1000).
    expiresAt: Math.floor(row.expiresAt.getTime() / 1000),
    extra: {
      userId: row.userId,
      tokenId: row.tokenId,
    },
  };
}
