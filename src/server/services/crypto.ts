import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { AppError } from "@/server/contracts/errors";

export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new AppError(500, "SERVER_MISCONFIGURED", "AUTH_SECRET is not configured on the server.");
  }
  return secret;
}

export function generateRandomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("hex");
}

export function hashWithAuthSecret(value: string): string {
  return crypto.createHmac("sha256", getAuthSecret()).update(value).digest("hex");
}

const INTERNAL_TOKEN_PREFIX = "gi_";

export function signInternalToken(userId: string, ttlSeconds = 300): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
      typ: "genie_mcp",
    }),
    "utf8"
  ).toString("base64url");
  const sig = hashWithAuthSecret(payload);
  return `${INTERNAL_TOKEN_PREFIX}${payload}.${sig}`;
}

export function verifyInternalToken(
  token: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): { userId: string; exp: number } | null {
  if (!token.startsWith(INTERNAL_TOKEN_PREFIX)) return null;
  const body = token.slice(INTERNAL_TOKEN_PREFIX.length);
  const dotIdx = body.indexOf(".");
  if (dotIdx <= 0) return null;
  const payloadB64 = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  const expectedSig = hashWithAuthSecret(payloadB64);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      sub?: unknown;
      exp?: unknown;
      typ?: unknown;
    };
    if (
      parsed.typ !== "genie_mcp" ||
      typeof parsed.sub !== "string" ||
      parsed.sub.length === 0 ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= nowSeconds
    ) {
      return null;
    }
    return { userId: parsed.sub, exp: parsed.exp };
  } catch {
    return null;
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}
