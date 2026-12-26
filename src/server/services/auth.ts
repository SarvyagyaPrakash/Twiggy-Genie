import { cookies } from "next/headers";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { AppError } from "@/server/contracts/errors";
import type { Diet } from "@/server/contracts/safety";
import { getDb } from "@/server/db/client";
import { loginAttempts, profiles, tokens, users } from "@/server/db/schema";
import { normalizeAllergens } from "@/server/safety/allergens";
import { normalizeCity, requireServedCity } from "@/server/safety/availability";
import {
  generateRandomToken,
  hashPassword,
  hashWithAuthSecret,
  verifyPassword,
} from "@/server/services/crypto";

export const SESSION_COOKIE_NAME = "twiggy_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EVAL_TOKEN_EXPIRY = new Date("2027-02-28T23:59:59.000Z");
const LOGIN_WINDOW_MINUTES = 15;
const MAX_FAILED_LOGINS = 10;

export interface AuthenticatedUser {
  userId: string;
  email: string | null;
  isEval: boolean;
  authKind: "session" | "bearer";
  tokenId: string;
}

export function getSessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}

function extractBearerToken(request?: Request): string | null {
  if (!request) return null;
  const auth = request.headers.get("authorization");
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim() || null;
}

async function extractSessionCookieToken(request?: Request): Promise<string | null> {
  if (request) {
    const cookieHeader = request.headers.get("cookie");
    if (cookieHeader) {
      const parts = cookieHeader.split(";").map((p) => p.trim());
      for (const part of parts) {
        if (part.startsWith(`${SESSION_COOKIE_NAME}=`)) {
          return decodeURIComponent(part.slice(SESSION_COOKIE_NAME.length + 1));
        }
      }
    }
  }

  try {
    const cookieStore = await cookies();
    return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  } catch {
    return null;
  }
}

export async function requireUser(request?: Request): Promise<AuthenticatedUser> {
  const bearer = extractBearerToken(request);
  const rawToken = bearer ?? (await extractSessionCookieToken(request));
  const expectedKind: "bearer" | "session" | null = bearer ? "bearer" : rawToken ? "session" : null;

  if (!rawToken || !expectedKind) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Authentication required. Provide a Bearer token or sign in."
    );
  }

  const tokenHash = hashWithAuthSecret(rawToken);
  const db = getDb();
  const now = new Date();

  const [row] = await db
    .select({
      tokenId: tokens.id,
      kind: tokens.kind,
      userId: users.id,
      email: users.email,
      isEval: users.isEval,
    })
    .from(tokens)
    .innerJoin(users, eq(tokens.userId, users.id))
    .where(
      and(
        eq(tokens.tokenHash, tokenHash),
        eq(tokens.kind, expectedKind),
        isNull(tokens.revokedAt),
        gt(tokens.expiresAt, now)
      )
    )
    .limit(1);

  if (!row) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid, expired, or revoked authentication token.");
  }

  return {
    userId: row.userId,
    email: row.email,
    isEval: row.isEval,
    authKind: expectedKind,
    tokenId: row.tokenId,
  };
}

export async function requireSessionUser(request?: Request): Promise<AuthenticatedUser> {
  const user = await requireUser(request);
  if (user.authKind !== "session") {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Session cookie authentication is required to manage tokens."
    );
  }
  return user;
}

export function assertOriginForCookieWrite(request: Request, authKind: "session" | "bearer"): void {
  if (authKind !== "session") {
    return;
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    throw new AppError(403, "INVALID_ORIGIN", "Missing Origin header for cookie-based write.");
  }

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto =
    request.headers.get("x-forwarded-proto") ??
    (request.url.startsWith("https://") ? "https" : "http");

  const expectedOrigin = host ? `${proto}://${host}` : new URL(request.url).origin;
  if (origin !== expectedOrigin) {
    throw new AppError(403, "INVALID_ORIGIN", "Origin header does not match request host.");
  }
}

export async function signupUser(input: {
  email: string;
  password: string;
  name?: string;
  city?: string;
  address_line?: string;
  lat?: number | null;
  lng?: number | null;
  diet?: Diet;
  allergens?: string[];
  default_budget?: number | null;
}) {
  const email = input.email.trim().toLowerCase();
  const normalizedAllergens = normalizeAllergens(input.allergens ?? []);
  const passwordHash = await hashPassword(input.password);
  const rawToken = generateRandomToken();
  const tokenHash = hashWithAuthSecret(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const normalizedCity = input.city !== undefined ? requireServedCity(input.city) : "Bengaluru";

  const db = getDb();

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing) {
    throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists.");
  }

  const created = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        email,
        passwordHash,
        isEval: false,
      })
      .returning({
        id: users.id,
        email: users.email,
        createdAt: users.createdAt,
      });

    const [profile] = await tx
      .insert(profiles)
      .values({
        userId: user.id,
        name: input.name ?? "",
        city: normalizedCity,
        addressLine: input.address_line ?? "",
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        diet: input.diet ?? "veg",
        allergens: normalizedAllergens,
        defaultBudget: input.default_budget ?? null,
      })
      .returning();

    await tx.insert(tokens).values({
      userId: user.id,
      tokenHash,
      kind: "session",
      expiresAt,
    });

    return { user, profile };
  });

  return {
    user: created.user,
    profile: created.profile,
    sessionToken: rawToken,
    expiresAt,
  };
}

export async function loginUser(input: { email: string; password: string; ip?: string }) {
  const email = input.email.trim().toLowerCase();
  const db = getDb();
  const windowStart = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60 * 1000);

  const [attemptRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.email, email), gt(loginAttempts.attemptedAt, windowStart)));

  if ((attemptRow?.count ?? 0) >= MAX_FAILED_LOGINS) {
    throw new AppError(
      429,
      "RATE_LIMITED",
      "Too many failed login attempts. Please try again in 15 minutes."
    );
  }

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const valid =
    user && user.passwordHash ? await verifyPassword(input.password, user.passwordHash) : false;

  if (!valid || !user) {
    await db.insert(loginAttempts).values({
      email,
      ip: input.ip ?? "",
    });
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }

  const rawToken = generateRandomToken();
  const tokenHash = hashWithAuthSecret(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(tokens).values({
    userId: user.id,
    tokenHash,
    kind: "session",
    expiresAt,
  });

  return {
    userId: user.id,
    email: user.email,
    sessionToken: rawToken,
    expiresAt,
  };
}

export async function logoutToken(tokenId: string): Promise<void> {
  const db = getDb();
  await db.update(tokens).set({ revokedAt: new Date() }).where(eq(tokens.id, tokenId));
}

export async function createEvalToken(input: {
  diet: Diet;
  allergens?: string[];
  city: string;
  budget?: number | null;
}): Promise<{ token: string }> {
  const normalizedAllergens = normalizeAllergens(input.allergens ?? []);
  const normalizedCity = normalizeCity(input.city);
  const rawToken = generateRandomToken();
  const tokenHash = hashWithAuthSecret(rawToken);
  const db = getDb();

  await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        email: null,
        passwordHash: null,
        isEval: true,
      })
      .returning({ id: users.id });

    await tx.insert(profiles).values({
      userId: user.id,
      name: "Eval User",
      city: normalizedCity,
      addressLine: `${normalizedCity || "Eval"} Eval Address`,
      lat: null,
      lng: null,
      diet: input.diet,
      allergens: normalizedAllergens,
      defaultBudget: input.budget ?? null,
    });

    await tx.insert(tokens).values({
      userId: user.id,
      tokenHash,
      kind: "bearer",
      expiresAt: EVAL_TOKEN_EXPIRY,
    });
  });

  return { token: rawToken };
}

export const GUEST_RATE_LIMIT_PER_IP = 20;
export const GUEST_RATE_LIMIT_GLOBAL = 300;
const GUEST_RATE_BUCKET_EMAIL = "__guest_session__";

export function hashGuestClientIp(clientIp?: string): string {
  const normalized = clientIp?.trim() || "local";
  return hashWithAuthSecret(`guest:${normalized}`).slice(0, 32);
}

export async function createGuestSession(input: {
  diet: Diet;
  allergens?: string[];
  city: string;
  name?: string;
  clientIp?: string;
}) {
  const normalizedCity = requireServedCity(input.city);
  const normalizedAllergens = normalizeAllergens(input.allergens ?? []);
  const rawToken = generateRandomToken();
  const tokenHash = hashWithAuthSecret(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const db = getDb();

  const ipHash = hashGuestClientIp(input.clientIp);
  const windowStart = new Date(Date.now() - 60 * 60 * 1000);

  const [ipRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.email, GUEST_RATE_BUCKET_EMAIL),
        eq(loginAttempts.ip, ipHash),
        gt(loginAttempts.attemptedAt, windowStart)
      )
    );
  if ((ipRow?.count ?? 0) >= GUEST_RATE_LIMIT_PER_IP) {
    throw new AppError(
      429,
      "RATE_LIMITED",
      "Too many guest sessions from this network. Please try again in about an hour or sign in.",
      { retry_after_seconds: 3600 }
    );
  }

  const [globalRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.email, GUEST_RATE_BUCKET_EMAIL),
        gt(loginAttempts.attemptedAt, windowStart)
      )
    );
  if ((globalRow?.count ?? 0) >= GUEST_RATE_LIMIT_GLOBAL) {
    throw new AppError(
      429,
      "RATE_LIMITED",
      "Guest sign-ins are busy right now. Please try again in a few minutes or sign in.",
      { retry_after_seconds: 600 }
    );
  }

  await db.insert(loginAttempts).values({
    email: GUEST_RATE_BUCKET_EMAIL,
    ip: ipHash,
  });

  const created = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        email: null,
        passwordHash: null,
        isEval: false,
        isDemo: true,
      })
      .returning({ id: users.id, isDemo: users.isDemo });

    const [profile] = await tx
      .insert(profiles)
      .values({
        userId: user.id,
        name: input.name?.trim() || "Guest",
        city: normalizedCity,
        addressLine: `${normalizedCity} Guest Address`,
        lat: null,
        lng: null,
        diet: input.diet,
        allergens: normalizedAllergens,
        defaultBudget: null,
      })
      .returning();

    await tx.insert(tokens).values({
      userId: user.id,
      tokenHash,
      kind: "session",
      expiresAt,
    });

    return { user, profile };
  });

  return {
    user: created.user,
    profile: created.profile,
    sessionToken: rawToken,
    expiresAt,
  };
}
