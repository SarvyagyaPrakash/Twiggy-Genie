import { OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { tokens, users } from "@/server/db/schema";
import { hashWithAuthSecret } from "@/server/services/crypto";

export async function verifyMcpToken(
  _req: Request,
  bearerToken?: string
): Promise<AuthInfo | undefined> {
  const token = bearerToken?.trim();
  if (!token) {
    throw new OAuthError(OAuthErrorCode.InvalidToken, "Valid Bearer token required.");
  }

  const tokenHash = hashWithAuthSecret(token);
  const db = getDb();
  const now = new Date();

  const [row] = await db
    .select({
      tokenId: tokens.id,
      userId: users.id,
      expiresAt: tokens.expiresAt,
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
